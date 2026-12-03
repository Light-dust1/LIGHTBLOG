"""Compare the actual Waline composer and interactive preview with Butterfly's live Link page."""
import argparse
from contextlib import ExitStack
from html import escape
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from blog_comments_console import (
    COMMENT_BARE_HISTORICAL, COMMENT_BARE_HISTORICAL_LABEL, COMMENT_EMOJI, COMMENT_EMOJI_PUBLISHED,
    COMMENT_CONTINUED_FENCES, COMMENT_FENCE_BOUNDARY, COMMENT_INDENTED_CODE, COMMENT_INDENTED_LIST,
    COMMENT_NBSP_TAIL, COMMENT_NESTED_FENCE,
    COMMENT_OUTDENT_FENCE, COMMENT_QUOTED_TAB,
    COMMENT_SUB_URL, COMMENT_SUP_URL, COMMENT_TABLE,
    COMMENT_TASK_LIST, COUNT_REPLIES,
    LINK_PUNCTUATION_LABEL, LINK_PUNCTUATION_URL, comment_image,
)


def measure(browser, url, width, reference):
    page = browser.new_page(viewport={"width": width, "height": 860}, locale="zh-CN")
    try:
        if reference:
            page.route("**/api/comment?**", lambda route: route.fulfill(
                headers={"access-control-allow-origin": "*"},
                json={"errno": 0, "data": {"count": 0, "totalPages": 0, "data": []}},
            ))
        else:
            def allow_guest_composer(route):
                response = route.fetch()
                html = response.text().replace('data-account-only="true"', 'data-account-only="false"', 1)
                route.fulfill(response=response, body=html)

            page.route(url, allow_guest_composer)
        wrap = page.locator("#waline-wrap")
        preview = not reference and "preview-theme" in parse_qs(urlsplit(url).query)
        with ExitStack() as waiting:
            if preview:
                response = waiting.enter_context(page.expect_response(lambda reply:
                    urlsplit(reply.url).path.endswith("/apis/api.halo.run/v1alpha1/comments") and
                    reply.request.method == "GET"))
            assert page.goto(url, wait_until="domcontentloaded", timeout=30000).ok
            wrap.scroll_into_view_if_needed()
        if preview:
            result = response.value
            query = parse_qs(urlsplit(result.url).query)
            assert result.ok and "items" in result.json(), (result.status, result.url)
            assert query.get("group") == ["content.halo.run"] and "preview-theme" not in query, query
            assert query.get("kind") == [wrap.get_attribute("data-comment-kind")], query
            assert query.get("name") == [wrap.get_attribute("data-comment-name")], query
        panel = wrap.locator(".wl-panel").first
        expect(panel).to_be_visible()
        expect(panel.locator(".wl-header label")).to_have_text(["昵称", "邮箱", "网址"])
        editor = panel.locator(".wl-editor")
        expect(editor).to_have_attribute("placeholder", "欢迎评论")
        page.evaluate("document.fonts.ready")
        layout = panel.evaluate("""panel => {
          const origin = panel.getBoundingClientRect();
          const selectors = '.wl-header,.wl-input,.wl-editor,.wl-footer,.wl-actions,.wl-info,.wl-btn';
          return [[origin.width, origin.height, getComputedStyle(panel).borderRadius].map(v => typeof v === 'number' ? Math.round(v) : v),
            ...[...panel.querySelectorAll(selectors)].map(node => {
              const r = node.getBoundingClientRect(), style = getComputedStyle(node);
              return [node.className, style.fontSize, style.color, style.backgroundColor,
                ...[r.x-origin.x, r.y-origin.y, r.width, r.height].map(Math.round)];
            })];
        }""")
        draft = ('试试 **加粗** 和 H<sub>2</sub>O、x<sup>2</sup>、$x^2$\n\n$$\\frac{1}{2}$$\n\n'
                 '```js\nconst answer = 42;\n// sample\n```\n\n'
                 '[站外](https://example.org/ "链接说明") [站内](/link/) [章节](#part "页内")\n\n'
                 + COMMENT_EMOJI)
        editor.fill(draft)
        panel.get_by_title("预览").click()
        expect(panel.locator(".wl-preview strong")).to_have_text("加粗")
        expect(panel.locator(".wl-preview sub")).to_have_text("2")
        expect(panel.locator(".wl-preview sup")).to_have_text("2")
        math = panel.locator(".wl-preview math")
        expect(math).to_have_count(2)
        layout.append(math.evaluate_all("""nodes => nodes.map(node => [
          node.getAttribute('display'), node.querySelector('semantics > :first-child').outerHTML,
          ...[node.clientWidth, node.clientHeight]
        ])"""))
        code = panel.locator(".wl-preview pre code")
        expect(code).to_have_class("language-js")
        expect(code.locator("span")).to_have_count(4)
        layout.append(code.evaluate("""code => [code.className, code.textContent,
          ...[...code.querySelectorAll('span')].map(token => [token.textContent, getComputedStyle(token).color])]"""))
        layout.append(panel.locator(".wl-preview a").evaluate_all("""links => links.map(link =>
          [link.textContent, link.getAttribute('href'), link.title, link.target, link.rel])"""))
        layout.append(panel.locator(".wl-preview p").filter(has_text="表情").text_content())
        panel.get_by_title("预览").click()
        expect(editor).to_have_value(draft)
        editor.fill(COMMENT_TASK_LIST)
        panel.get_by_title("预览").click()
        task_list = panel.locator(".wl-preview ol")
        expect(task_list).to_have_attribute("start", "3")
        boxes = task_list.get_by_role("checkbox")
        expect(boxes).to_have_count(3)
        layout.append(boxes.evaluate_all("""boxes => boxes.map(box => [box.checked, box.disabled,
          ...[box.getBoundingClientRect().width, box.getBoundingClientRect().height].map(Math.round)])"""))
        panel.get_by_title("预览").click()
        expect(editor).to_have_value(COMMENT_TASK_LIST)
        heading = wrap.locator(".wl-sort")
        expect(heading.get_by_role("button")).to_have_text(["按正序", "按倒序", "按热度"])
        heading.get_by_role("button", name="按热度").click()
        expect(heading.locator(".active")).to_have_text("按热度")
        return layout
    finally:
        page.close()


def reference_thread(route):
    query = parse_qs(urlsplit(route.request.url).query)
    page = int(query.get("page", ["1"])[0])
    size = int(query.get("pageSize", ["10"])[0])
    ascending = query.get("sortBy") == ["insertedAt_asc"]
    order = sorted(range(11), reverse=not ascending)
    displayed = order[(page - 1) * size:page * size]
    replies = [item for item in COUNT_REPLIES if item[4] and not item[5]]
    names = {name: nick for name, _, nick, *_ in replies}

    def comment(name, nick, minute):
        return {"objectId": name, "nick": nick, "comment": f"<p>{nick}</p>",
                "time": f"2026-01-01T00:{minute:02d}:00Z", "like": 0, "status": "approved"}

    data = []
    for index in displayed:
        name = f"count-root-{index:02d}"
        nick = f"分页留言 {index:02d}"
        root = comment(name, nick, index)
        if index == 1:
            root["comment"] = (f'<p>旧裸网址 <a href="{COMMENT_BARE_HISTORICAL}" target="_blank" '
                               f'rel="ugc nofollow noreferrer noopener">{COMMENT_BARE_HISTORICAL_LABEL}</a>。</p>')
        if index == 2:
            root["comment"] = f"<p>{COMMENT_EMOJI_PUBLISHED}</p>"
        if index == 4:
            root["comment"] = '<ol start="4"><li>开始<br>8. 正文继续<br>9. <strong>同一条目</strong></li></ol>'
        if index == 6:
            root["comment"] = '<ol start="5"><li>[x] 历史 H<sub>2</sub>O</li><li>[ ] 待处理</li></ol>'
        if index == 7:
            root["comment"] = (f'<p>旧网址 <a href="{LINK_PUNCTUATION_URL}" target="_blank" '
                               f'rel="ugc nofollow noreferrer noopener">{LINK_PUNCTUATION_LABEL}</a> 和 <code>… – ‘box’</code></p>')
        if index == 8:
            root["comment"] = "<p>“旧评论” – test… ™ and it’s done!!!</p>"
        if index == 9:
            root["comment"] = ("<p>旧公式 <math><semantics><mrow><msup><mi>x</mi><mn>3</mn></msup></mrow>"
                               '<annotation encoding="application/x-tex">x^3</annotation></semantics></math>'
                               ' 和 H<sub>2</sub>O 19<sup>th</sup> <span class="spoiler" tabindex="-1">'
                               '外层 <span class="spoiler" tabindex="-1">内层</span> 尾</span> 和 a~<s>历史</s>~b</p>')
        root["children"] = [{
            **comment(child, label, 20 + minute), "rid": name, "pid": quoted or name,
            "reply_user": {"nick": names[quoted] if quoted else nick},
        } for minute, (child, parent, label, quoted, _, _) in enumerate(replies) if parent == index]
        data.append(root)
    route.fulfill(headers={"access-control-allow-origin": "*"}, json={"errno": 0, "data": {
        "count": len(order) + len(replies), "totalPages": (len(order) + size - 1) // size, "data": data,
    }})


def pagination(browser, url, width, reference):
    touch = width == 390
    page = browser.new_page(viewport={"width": width, "height": 860}, locale="zh-CN", has_touch=touch)
    try:
        if reference:
            page.route("**/api/comment?**", reference_thread)
        assert page.goto(url, wait_until="domcontentloaded", timeout=30000).ok
        panel = page.locator("#waline-wrap")
        panel.scroll_into_view_if_needed()
        cards = panel.locator(".wl-cards > .wl-card-item")
        count = panel.locator(".wl-count .wl-num")
        load_more = panel.locator(".wl-operation .wl-btn")
        expect(cards).to_have_count(10)
        expect(count).to_have_text("15")
        expect(load_more).to_be_visible()
        previous_link = panel.locator("#count-root-01 .wl-content a")
        expect(previous_link).to_have_attribute("href", COMMENT_BARE_HISTORICAL)
        expect(previous_link).to_have_text(COMMENT_BARE_HISTORICAL_LABEL)
        expect(panel.locator("#count-root-02 .wl-content p")).to_have_text(COMMENT_EMOJI_PUBLISHED)
        numbered = panel.locator('#count-root-04 .wl-content ol[start="4"]')
        expect(numbered.locator("li")).to_have_text("开始 8. 正文继续 9. 同一条目", use_inner_text=True)
        expect(numbered.locator("ol")).to_have_count(0)
        task_list = panel.locator("#count-root-06 .wl-content ol")
        expect(task_list).to_have_attribute("start", "5")
        expect(task_list.locator("li")).to_have_text(["[x] 历史 H2O", "[ ] 待处理"])
        expect(task_list.get_by_role("checkbox")).to_have_count(0)
        typography = panel.locator("#count-root-08 .wl-content p")
        expect(typography).to_have_text("“旧评论” – test… ™ and it’s done!!!")
        code_typography = panel.locator("#count-root-07 .wl-content")
        automatic_link = code_typography.get_by_role("link", name=LINK_PUNCTUATION_LABEL)
        expect(automatic_link).to_have_attribute("href", LINK_PUNCTUATION_URL)
        expect(automatic_link).to_have_attribute("rel", "ugc nofollow noreferrer noopener")
        expect(code_typography.locator("code")).to_have_text("… – ‘box’")
        published = panel.locator("#count-root-09 .wl-content")
        formula = published.locator("math")
        expect(formula.locator("msup mn")).to_have_text("3")
        expect(published.locator("sub")).to_have_text("2")
        expect(published.locator("sup")).to_have_text("th")
        expect(published.locator("s")).to_have_text("历史")
        expect(published.locator("s")).to_have_css("text-decoration-line", "line-through")
        expect(published.locator("p")).to_contain_text("a~历史~b")
        page.evaluate("document.fonts.ready")
        formatting = published.locator("math, sub, sup, s").evaluate_all("""nodes => nodes.map(node => {
          const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
          return [node.localName, Math.round(rect.width), Math.round(rect.height),
            style.fontSize, style.verticalAlign, style.textDecorationLine];
        })""")
        spoiler = published.locator("p > .spoiler")
        nested = spoiler.locator(":scope > .spoiler")
        expect(spoiler).to_have_attribute("tabindex", "-1")
        expect(nested).to_have_text("内层")
        expect(nested).to_have_attribute("tabindex", "-1")
        mask = spoiler.evaluate("node => getComputedStyle(node).color")
        expect(spoiler).to_have_css("background-color", mask)
        if touch:
            spoiler.tap(position={"x": 3, "y": 4})
        else:
            spoiler.hover(position={"x": 3, "y": 4})
            expect(spoiler).to_have_css("background-color", mask)
            spoiler.click(position={"x": 3, "y": 4})
        expect(spoiler).to_be_focused()
        expect(spoiler).to_have_css("background-color", "rgba(0, 0, 0, 0)")
        expect(nested).to_have_css("background-color", mask)
        panel.locator(".wl-count").click()
        expect(spoiler).not_to_be_focused()
        expect(spoiler).to_have_css("background-color", mask)
        formatting.append(spoiler.evaluate("""node => {
          const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
          return [Math.round(rect.width), Math.round(rect.height), style.borderRadius, style.backgroundColor];
        }"""))
        formatting.append(typography.evaluate("""node => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return [...range.getClientRects()].map(({width, height}) => [Math.round(width), Math.round(height)]);
        }"""))
        first_page = cards.evaluate_all("cards => cards.map(card => card.id)")
        load_more.click()
        expect(cards).to_have_count(11)
        expect(count).to_have_text("15")
        expect(load_more).to_have_count(0)
        full = cards.evaluate_all("cards => cards.map(card => card.id)")
        replies = panel.locator(".wl-reply-to a").evaluate_all(
            "links => links.map(link => [link.textContent, link.getAttribute('href')])"
        )
        panel.get_by_role("button", name="按倒序").click()
        expect(cards.first).to_have_attribute("id", "count-root-00")
        expect(count).to_have_text("15")
        expect(load_more).to_be_visible()
        sorted_page = cards.evaluate_all("cards => cards.map(card => card.id)")
        return first_page, full, replies, sorted_page, formatting
    finally:
        page.close()


def published_formatting(browser, url, width, reference):
    page = browser.new_page(viewport={"width": width, "height": 860}, locale="zh-CN")
    try:
        raw = (f"网址上下标 H~({COMMENT_SUB_URL})~O，X^<{COMMENT_SUP_URL}>^\n\n"
               f"{COMMENT_TABLE}\n\n{COMMENT_INDENTED_LIST}\n\n{COMMENT_INDENTED_CODE}\n\n{COMMENT_QUOTED_TAB}\n\n"
               f"{COMMENT_NESTED_FENCE}\n\n{COMMENT_CONTINUED_FENCES}\n\n```\n> \t原始制表符\n```\n\n{COMMENT_NBSP_TAIL}\n\n"
               f"{COMMENT_OUTDENT_FENCE}\n\n{COMMENT_FENCE_BOUNDARY}")
        sub_url, sup_url = map(escape, (COMMENT_SUB_URL, COMMENT_SUP_URL))
        avatar = "https://example.org/qa-comment-avatar.png"
        page.route(avatar, lambda route: route.fulfill(content_type="image/png", body=comment_image()["buffer"]))
        if reference:
            rel = "ugc nofollow noreferrer noopener"
            sub = f'<a href="{sub_url}" target="_blank" rel="{rel}">{sub_url}</a>'
            sup = f'<a href="{sup_url}" target="_blank" rel="{rel}">{sup_url}</a>'
            item = {"objectId": "script-link-qa", "nick": "上下标样本", "time": "2026-01-01T00:00:00Z", "avatar": avatar,
                    "comment": (f"<p>网址上下标 H<sub>({sub})</sub>O，X<sup>&lt;{sup}&gt;</sup></p>"
                                "<p>表格前言</p><table><thead><tr><th>单列表</th></tr></thead>"
                                "<tbody><tr><td>首行</td></tr><tr><td>次行</td></tr></tbody></table>"
                                "<ul><li>列表正文<br>缩进续行<br>列表尾</li></ul>"
                                "<ol><li><p>代码条目<br>缩进文字</p><pre><code>代码甲  \n代码乙  \n</code></pre></li></ol>"
                                "<p>续接正文</p><blockquote><ul><li><pre><code>引文代码\n</code></pre></li></ul></blockquote>"
                                '<blockquote><ul><li><pre><code class="language-text">\t嵌套代码\n</code></pre></li></ul></blockquote>'
                                '<ul><li><p>段落开始<br>第一续行<br>第二续行</p>'
                                '<pre><code class="language-text">\t续行之后\n</code></pre>'
                                '<pre><code class="language-text">    续行之后\n</code></pre></li>'
                                '<li><blockquote><ul><li><pre><code class="language-text"> 列宽校验\n</code></pre>'
                                '<pre><code class="language-text">   列宽校验\n</code></pre></li></ul></blockquote></li></ul>'
                                "<pre><code>&gt; \t原始制表符\n</code></pre>"
                                "<ul><li>尾部空格\u00a0</li></ul><p>空格之后</p>"
                                "<ul><li><pre><code> 围栏内\n</code></pre></li></ul><p>围栏外</p>"
                                "<pre><code>围栏正文\t \n</code></pre><p>围栏后续</p>"),
                    "like": 0, "status": "approved", "children": []}
            page.route("**/api/comment?**", lambda route: route.fulfill(
                headers={"access-control-allow-origin": "*"},
                json={"errno": 0, "data": {"count": 1, "totalPages": 1, "data": [item]}},
            ))
        else:
            stored = (f"<p>网址上下标 H<sub>({sub_url})</sub>O，X<sup>&lt;{sup_url}&gt;</sup></p>\n"
                      "<h2>表格前言<br>| 单列表 |</h2>\n<p>首行<br>| 次行 |</p>\n"
                      "<ul>\n<li>列表正文<br>缩进续行<br><br>列表尾</li>\n</ul>\n"
                      "<ol>\n<li>代码条目<br>缩进文字<br><br>代码甲<br>代码乙</li>\n</ol>\n<p>续接正文</p>\n"
                      "<blockquote>\n<ul>\n<li>引文代码</li>\n</ul>\n</blockquote>\n"
                      '<blockquote>\n<ul>\n<li><pre><code class="language-text">    嵌套代码\n</code></pre>\n</li>\n</ul>\n</blockquote>\n'
                      '<ul>\n<li><p>段落开始<br>第一续行<br><br>第二续行</p>\n'
                      '<pre><code class="language-text">  续行之后\n</code></pre>\n'
                      '<pre><code class="language-text">    续行之后\n</code></pre>\n</li>\n'
                      '<li><blockquote>\n<ul>\n<li><pre><code class="language-text">   列宽校验\n</code></pre>\n'
                      '<pre><code class="language-text">   列宽校验\n</code></pre>\n</li>\n</ul>\n</blockquote>\n</li>\n</ul>\n'
                      "<pre><code>&gt; \t原始制表符\n</code></pre>\n"
                      "<ul>\n<li>尾部空格</li>\n</ul>\n<p>&nbsp;</p>\n<p>空格之后</p>\n"
                      "<ul>\n<li><pre><code> 围栏内\n  围栏外\n</code></pre>\n</li>\n</ul>\n"
                      "<pre><code>围栏正文\t \n~~~\t\n\n围栏后续\n</code></pre>\n")
            item = {"metadata": {"name": "script-link-qa", "creationTimestamp": "2026-01-01T00:00:00Z"},
                    "spec": {"raw": raw, "content": stored, "approved": True,
                             "owner": {"kind": "Email", "displayName": "上下标样本", "avatar": avatar}},
                    "replies": {"items": [], "total": 0, "hasNext": False}}
            page.route("**/apis/api.halo.run/v1alpha1/comments?**", lambda route: route.fulfill(
                json={"items": [item], "total": 1, "page": 1, "hasNext": False},
            ))

        assert page.goto(url, wait_until="domcontentloaded", timeout=30000).ok
        panel = page.locator("#waline-wrap")
        panel.scroll_into_view_if_needed()
        body = panel.locator("#script-link-qa .wl-content")
        expect(panel.locator("#script-link-qa .wl-user img")).to_have_attribute("src", avatar)
        sub_link, sup_link = (body.locator(tag + " a") for tag in ("sub", "sup"))
        expect(sub_link).to_have_attribute("href", COMMENT_SUB_URL)
        expect(sup_link).to_have_attribute("href", COMMENT_SUP_URL)
        table = body.locator("table")
        expect(body.locator("p").filter(has_text="表格前言")).to_have_text("表格前言")
        expect(table.locator("thead th")).to_have_text("单列表")
        expect(table.locator("tbody td")).to_have_text(["首行", "次行"])
        continued = body.locator("ul li").filter(has_text="缩进续行")
        expect(continued).to_have_text("列表正文 缩进续行 列表尾", use_inner_text=True)
        expect(continued.locator("br")).to_have_count(2)
        code_item = body.locator("ol li")
        expect(code_item.locator("p")).to_have_text("代码条目 缩进文字", use_inner_text=True)
        code = code_item.locator("pre code")
        assert code.text_content() == "代码甲  \n代码乙  \n"
        code_whitespace = code.evaluate("node => getComputedStyle(node).whiteSpace")
        quoted_code = body.locator("blockquote ul pre code")
        assert quoted_code.filter(has_text="引文代码").text_content() == "引文代码\n"
        assert quoted_code.filter(has_text="嵌套代码").text_content() == "\t嵌套代码\n"
        assert body.locator("li pre code").filter(has_text="续行之后").all_text_contents() == ["\t续行之后\n", "    续行之后\n"]
        assert quoted_code.filter(has_text="列宽校验").all_text_contents() == [" 列宽校验\n", "   列宽校验\n"]
        assert body.locator("pre code").filter(has_text="围栏内").text_content() == " 围栏内\n"
        expect(body.locator("p").filter(has_text="围栏外")).to_have_text("围栏外")
        assert body.locator("pre code").filter(has_text="原始制表符").text_content() == "> \t原始制表符\n"
        assert body.locator("pre code").filter(has_text="围栏正文").text_content() == "围栏正文\t \n"
        assert body.locator("ul li").filter(has_text="尾部空格").text_content() == "尾部空格\u00a0"
        expect(body.get_by_text("围栏后续", exact=True)).to_have_count(1)
        page.evaluate("document.fonts.ready")
        formatting = body.locator("sub a, sup a").evaluate_all("""links => links.map(link => {
          const style = getComputedStyle(link), rect = link.getBoundingClientRect();
          return [link.parentElement.localName, link.textContent, link.target, link.rel, style.fontSize,
            getComputedStyle(link.parentElement).verticalAlign, Math.round(rect.width), Math.round(rect.height)];
        })""")
        table_formatting = table.locator("th, td").evaluate_all("""cells => cells.map(cell => {
          const style = getComputedStyle(cell), rect = cell.getBoundingClientRect();
          return [cell.localName, cell.textContent, style.fontSize, style.textAlign,
            Math.round(rect.width), Math.round(rect.height)];
        })""")
        page.context.route(COMMENT_SUP_URL, lambda route: route.fulfill(body="OK"))
        with page.expect_popup() as opened:
            sup_link.click()
        popup = opened.value
        popup.wait_for_url(COMMENT_SUP_URL)
        assert popup.evaluate("window.opener === null")
        popup.close()
        continuation_height = round(continued.bounding_box()["height"])
        return formatting, table_formatting, continuation_height, code_whitespace
    finally:
        page.context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--pagination-url")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        for width in (1440, 800, 390):
            reference = measure(browser, args.reference, width, True)
            local = measure(browser, args.local, width, False)
            assert reference == local, (width, [(a, b) for a, b in zip(reference, local) if a != b])
            print(width, "Waline composer layout, Markdown, formula, code and link preview, and sorting matched", flush=True)
            if args.pagination_url:
                reference = pagination(browser, args.reference, width, True)
                local = pagination(browser, args.pagination_url, width, False)
                assert reference == local, (width, reference, local)
                print(width, "Waline comment totals, replies, typography, formula, scripts, strike and spoilers matched", flush=True)
                reference = published_formatting(browser, args.reference, width, True)
                local = published_formatting(browser, args.local, width, False)
                assert reference == local, (width, reference, local)
                print(width, "Published links, tables, nested and continued fences, and nonbreaking spaces matched", flush=True)
