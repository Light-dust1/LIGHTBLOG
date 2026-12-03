"""Verify Waline's blog controls use the genuine Halo theme comment endpoints."""
from base64 import b64decode
import re
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect


COUNT_SUBJECT = "blog-comment-count-qa"
LINK_PUNCTUATION_URL = "https://example.org/a--b/it's"
LINK_PUNCTUATION_LABEL = "https://example.org/a--b/it’s"
COMMENT_TASK_LIST = "3. [ ] 待核对\n4. [X] **已核对**\n   - [x] 子任务"
COMMENT_ORDERED_CONTINUATION = "4) 开始\n   8. 正文继续\n   9. **同一条目**"
COMMENT_EMOJI = "表情 :smile: :heart: :) :unknown:"
COMMENT_EMOJI_PUBLISHED = "表情 😄 ❤️ 😃 :unknown:"
COMMENT_BARE_URL = "https://example.org/qa-bare/%E8%B7%AF%E5%BE%84%27s:%3F?term=a_b~#part:"
COMMENT_BARE_LABEL = "https://example.org/qa-bare/路径's:%3F?term=a_b~#part:"
COMMENT_BARE_HISTORICAL = "https://xn--fsq092h.xn--0zwm56d/%E8%B7%AF%E5%BE%84%27s:"
COMMENT_BARE_HISTORICAL_LABEL = "https://示例.测试/路径's:"
COMMENT_EMPHASIZED_URL = "https://example.org/said?"
COMMENT_EMAIL_AFTER_URL = "https://x:y@example.org/a"
COMMENT_EMAIL = "!reader@例子.中国"
COMMENT_TICK_LINK = "笔记`原文"
COMMENT_SUB_URL = "https://example.org/qa-sub?item=1&sort=2"
COMMENT_SUP_URL = "https://example.org/qa-sup"
COMMENT_TABLE = "表格前言\n| 单列表 |\n---\n首行\n| 次行 |"
COMMENT_INDENTED_LIST = "- 列表正文\n      缩进续行\n  列表尾"
COMMENT_INDENTED_CODE = "1. 代码条目\n       缩进文字  \n\n       代码甲  \n       代码乙  \n\n续接正文"
COMMENT_QUOTED_TAB = "> - \t引文代码"
COMMENT_NBSP_TAIL = "- 尾部空格\u00a0\n\n空格之后"
COMMENT_FENCE_BOUNDARY = "~~~\n围栏正文\t \n~~~\t\n\n围栏后续"
COMMENT_NESTED_FENCE = "> - ```text\n>   \t嵌套代码\n>   ```"
COMMENT_OUTDENT_FENCE = "-  ```\n    围栏内\n  围栏外"
COMMENT_CONTINUED_FENCES = ("- 段落开始\n      第一续行\n    第二续行\n  \n  ```text\n  \t续行之后\n  ```\n"
                            "  \n  ```text\n      续行之后\n  ```\n\n- > -  ```text\n  >   \t列宽校验\n  >    ```\n"
                            "  >   \n  >    ```text\n  >       列宽校验\n  >    ```")
COUNT_REPLIES = (
    ("count-direct", 0, "直接回复", None, True, False),
    ("count-nested", 0, "嵌套回复", "count-direct", True, False),
    ("count-newest", 10, "最新楼回复", None, True, False),
    ("count-middle", 5, "中间楼回复", None, True, False),
    ("count-waiting", 0, "待审核的楼中楼", None, False, False),
    ("count-hidden", 5, "隐藏的楼中楼", None, True, True),
)


def comment_image():
    return {"name": "comment-fixture.png", "mimeType": "image/png", "buffer": b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")}


def verify_blog_comments(console, visitor, base, publish):
    admin = console.context.request
    preferences = base + "/apis/console.api.halo.run/v1alpha1/systemconfigs/comment"
    public = base + "/apis/api.halo.run/v1alpha1/comments"
    before = admin.get(preferences).json()
    assert admin.put(preferences, data={**before, "enable": True, "systemUserOnly": False, "requireReviewForNew": True}).ok
    try:
        links = base + "/?channel=blog&view=links"
        assert visitor.goto(links).ok
        wrap = visitor.locator("[data-blog-comment]")
        expect(wrap).to_have_attribute("data-comment-name", "friends-qa")
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").filter(has_text="测试友邻").first).to_be_visible()

        name = "blog-comment-qa"
        publish("post", "Post", "posts", name, "博客评论验收")
        article = base + "/archives/" + name
        module_requests = []

        def capture_module(request):
            if "/butterfly/waline/" in request.url and urlsplit(request.url).path.endswith(".mjs"):
                module_requests.append(request.url)

        visitor.on("request", capture_module)
        assert visitor.goto(article).ok
        wrap = visitor.locator("[data-blog-comment]")
        expect(wrap).to_have_attribute("data-comment-kind", "Post")
        expect(wrap).to_have_attribute("data-comment-name", name)
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-editor")).to_be_visible()
        visitor.remove_listener("request", capture_module)
        versioned = {urlsplit(url).path.rsplit("/", 1)[-1]: parse_qs(urlsplit(url).query) for url in module_requests}
        assert set(versioned) == {"mount.mjs", "transport.mjs", "attachment.mjs", "waline-halo.mjs",
                                  "comment-markdown.mjs", "comment-emoji.mjs", "comment-links.mjs"}, versioned
        assert versioned["mount.mjs"].get("v") and all(query == versioned["mount.mjs"] for query in versioned.values())
        login = wrap.get_by_role("button", name="登录", exact=True)
        login.click()
        visitor.wait_for_url("**/login?**")
        assert "redirect_uri=" in visitor.url and "blog-comment-qa" in visitor.url and "%23post-comment" in visitor.url
        assert visitor.goto(article).ok
        wrap.scroll_into_view_if_needed()
        wrap.locator(".wl-nick").fill("博客访客")
        wrap.locator(".wl-mail").fill("blog-comment@example.invalid")
        wrap.locator(".wl-link").fill("https://example.org/")
        wrap.locator(".wl-editor").fill("**重点** 和 $x^2$\n\n```js\nconst answer = 42;\n```\n\n"
                                        '<form><input name="preview-fixture"></form>')
        wrap.get_by_title("预览").click()
        preview = wrap.locator(".wl-preview")
        expect(preview.locator("strong")).to_have_text("重点")
        expect(preview.locator("math")).to_be_attached()
        expect(preview.locator("form, input")).to_have_count(0)
        code = preview.locator("pre code.language-js")
        expect(code.locator("span[style]")).to_have_count(3)
        cleaned = visitor.evaluate("""async () => {
          const loader = document.querySelector('script[src*="/waline/mount.mjs"]').src;
          const transport = new URL('transport.mjs', loader);
          transport.search = new URL(loader).search;
          const {sanitizeCommentPreview} = await import(transport.href);
          return sanitizeCommentPreview(`<span style="color: #23AC69">outside</span><pre><code class="language-js"><span
          style="color: #23AC69; position: fixed" onmouseover="void 0">bad</span><span style="color: #91C132">good</span></code></pre>
          <a href="javascript:void(0)" onclick="void 0" target="_blank">unsafe</a>`);
        }""")
        assert cleaned == ('outside<pre><code class="language-js">bad<span style="color: #91C132">good</span></code></pre>\n'
                           '          <a>unsafe</a>')
        safe_math = visitor.evaluate("""async () => {
          const loader = new URL(document.querySelector('script[src*="/waline/mount.mjs"]').src);
          const transport = new URL('transport.mjs' + loader.search, loader);
          const {sanitizeCommentPreview} = await import(transport.href);
          return sanitizeCommentPreview('<math display="block" class="sample"><semantics>' +
            '<mi title="discarded">x</mi><annotation encoding="text/plain">discarded</annotation>' +
            '<annotation encoding="application/x-tex" id="discarded">x</annotation>' +
            '<annotation-xml><mtext>discarded</mtext></annotation-xml></semantics></math>');
        }""")
        assert safe_math == ('<math display="block"><semantics><mi>x</mi>'
                             '<annotation encoding="application/x-tex">x</annotation></semantics></math>')
        task_controls = visitor.evaluate("""async () => {
          const loader = new URL(document.querySelector('script[src*="/waline/mount.mjs"]').src);
          const {sanitizeCommentPreview} = await import(new URL('transport.mjs' + loader.search, loader));
          return sanitizeCommentPreview('<ol start="3"><li><input type="checkbox" disabled checked name="custom">done</li>' +
            '<li><input type="checkbox">pending</li></ol><input type="text" disabled>');
        }""")
        assert task_controls == ('<ol start="3"><li><input type="checkbox" disabled="" checked="">done</li>'
                                 '<li>pending</li></ol>')
        wrap.get_by_title("预览").click()
        external_url = "https://example.org/qa-comment-link"
        raw = ('论证 **重点** 和 H~2~O、x^2^、~~划掉~~，行内公式 $x^2$，代码 `$x^2$`\n\n'
               '$$\\frac{1}{2}$$\n\n```js\nconst answer = 42;\n```\n\n'
               f'[站外]({external_url} "引用资料") [站内](/archives) [正文](#article-container)\n\n'
               f'剧透 !!试验结果!! 与 a~~~删除~~~b\n\n"新留言" -- 测试... (tm)\n\n{COMMENT_EMOJI}\n\n'
               f"裸网址 {COMMENT_BARE_URL}。紧接正文，另有 www.example.org\n\n"
               f"强调 *{COMMENT_EMPHASIZED_URL}*\n\n"
               f"网址边界 {COMMENT_EMAIL_AFTER_URL}\n\n"
               f"邮箱格式 **{COMMENT_EMAIL}**，中文reader@example.org\n\n"
               f'注释链接 [{COMMENT_TICK_LINK}](/archives "链接标题")，略过 <!note@例子.中国> 后续\n\n'
               f"网址上下标 H~({COMMENT_SUB_URL})~O，X^<{COMMENT_SUP_URL}>^\n\n"
               f"{COMMENT_TABLE}\n\n"
               f"{COMMENT_INDENTED_LIST}\n\n{COMMENT_INDENTED_CODE}\n\n{COMMENT_QUOTED_TAB}\n\n{COMMENT_NESTED_FENCE}\n\n"
               f"{COMMENT_CONTINUED_FENCES}\n\n"
               f"新网址 <{LINK_PUNCTUATION_URL}> 和 <code>... -- 'box'</code>\n\n"
               f"{COMMENT_TASK_LIST}\n\n{COMMENT_ORDERED_CONTINUATION}\n\n"
               f"{COMMENT_NBSP_TAIL}\n\n{COMMENT_OUTDENT_FENCE}\n\n{COMMENT_FENCE_BOUNDARY}")
        wrap.locator(".wl-editor").fill(raw)
        with visitor.expect_response(lambda r: r.url == public and r.request.method == "POST") as posted:
            wrap.get_by_role("button", name="提交", exact=True).click()
        assert posted.value.ok, posted.value.text()
        created = posted.value.json()
        root_id = created["metadata"]["name"]
        assert created["spec"]["subjectRef"] == {"group":"content.halo.run", "version":"v1alpha1", "kind":"Post", "name":name}
        assert not created["spec"]["approved"]
        assert "<strong>重点</strong>" in created["spec"]["content"]
        assert '<code class="language-js">' in created["spec"]["content"]
        assert '<sub>2</sub>' in created["spec"]["content"] and '<sup>2</sup>' in created["spec"]["content"]
        assert '<s>划掉</s>' in created["spec"]["content"]
        assert 'a~~~删除~~~b' in created["spec"]["content"]
        assert "<math" not in created["spec"]["content"] and "<code>$x^2$</code>" in created["spec"]["content"]
        assert "$x^2$" in created["spec"]["raw"] and "$$\\frac{1}{2}$$" in created["spec"]["raw"]
        assert "!!试验结果!!" in created["spec"]["content"] and 'class="spoiler"' not in created["spec"]["content"]
        assert '"新留言" -- 测试... (tm)' in created["spec"]["raw"]
        assert ' -- 测试... (tm)' in created["spec"]["content"]
        assert COMMENT_EMOJI in created["spec"]["raw"] and COMMENT_EMOJI in created["spec"]["content"]
        assert f"裸网址 {COMMENT_BARE_URL}。紧接正文" in created["spec"]["raw"]
        assert "<code>... -- 'box'</code>" in created["spec"]["content"]
        assert '<ol start="3">' in created["spec"]["content"] and '[ ] 待核对' in created["spec"]["content"]
        assert '开始<br>8. 正文继续<br>9. <strong>同一条目</strong>' in created["spec"]["content"]
        assert '<input' not in created["spec"]["content"]
        assert '<a href="#article-container">正文</a>' in created["spec"]["content"]
        assert '<a href="/archives">站内</a>' in created["spec"]["content"]
        pending = wrap.locator(".wl-card-item").filter(has_text="博客访客")
        expect(pending).to_contain_text("审核")
        expect(pending.locator(".wl-content math")).to_have_count(2)
        expect(pending.locator(".wl-content .spoiler")).to_have_text("试验结果")
        query = f"?group=content.halo.run&version=v1alpha1&kind=Post&name={name}"
        listed = visitor.request.get(public + query)
        assert not listed.json()["items"]

        resource = base + "/apis/content.halo.run/v1alpha1/comments/" + root_id
        assert console.goto(article + "#post-comment").ok
        editor = console.locator("[data-blog-comment]")
        entry = editor.locator(".wl-card-item").filter(has_text="博客访客").first
        expect(entry.locator(".wl-waiting").first).to_be_disabled()
        expect(editor.locator(".wl-card-item").filter(has_text="测试友邻")).to_have_count(0)
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as approved:
            entry.locator(".wl-approved").first.click()
        assert approved.value.ok, approved.value.status
        visitor.wait_for_function("async url => (await (await fetch(url, {cache: 'no-store'})).json()).total === 1", arg=public + query)
        reloaded = visitor.reload()
        status = reloaded.status if reloaded else None
        assert reloaded and reloaded.ok and visitor.url == article, (status, visitor.url, visitor.title())
        expect(wrap).to_be_attached()
        wrap.scroll_into_view_if_needed()
        card = wrap.locator(".wl-card-item").filter(has_text="博客访客")
        expect(card.locator("strong")).to_have_text(["重点", COMMENT_EMAIL, "已核对", "同一条目"])
        expect(card.locator("pre code.language-js")).to_have_text("const answer = 42;")
        expect(card.locator(".wl-head a.wl-nick")).to_have_attribute("href", "https://example.org/")
        comment = card.locator(".wl-content").first
        expect(comment.locator("sub")).to_have_text(["2", f"({COMMENT_SUB_URL})"])
        expect(comment.locator("sup")).to_have_text(["2", f"<{COMMENT_SUP_URL}>"])
        sub_link = comment.locator("sub a")
        expect(sub_link).to_have_attribute("href", COMMENT_SUB_URL)
        expect(sub_link).to_have_attribute("target", "_blank")
        expect(comment.locator("sup a")).to_have_attribute("href", COMMENT_SUP_URL)
        table = comment.locator("table")
        expect(comment.locator("p").filter(has_text="表格前言")).to_have_text("表格前言")
        expect(table.locator("thead th")).to_have_text("单列表")
        expect(table.locator("tbody td")).to_have_text(["首行", "次行"])
        continued = comment.locator("ul li").filter(has_text="缩进续行")
        expect(continued).to_have_text("列表正文 缩进续行 列表尾", use_inner_text=True)
        expect(continued.locator("br")).to_have_count(2)
        expect(continued.locator("pre")).to_have_count(0)
        code_item = comment.locator("ol li").filter(has_text="代码条目")
        expect(code_item.locator("p")).to_have_text("代码条目 缩进文字", use_inner_text=True)
        assert code_item.locator("pre code").text_content() == "代码甲  \n代码乙  \n"
        quoted_code = comment.locator("blockquote ul pre code")
        assert quoted_code.filter(has_text="引文代码").text_content() == "引文代码\n"
        assert quoted_code.filter(has_text="嵌套代码").text_content() == "\t嵌套代码\n"
        assert comment.locator("li pre code").filter(has_text="续行之后").all_text_contents() == ["\t续行之后\n", "    续行之后\n"]
        assert quoted_code.filter(has_text="列宽校验").all_text_contents() == [" 列宽校验\n", "   列宽校验\n"]
        assert comment.locator("pre code").filter(has_text="围栏内").text_content() == " 围栏内\n"
        expect(comment.locator("p").filter(has_text="围栏外")).to_have_text("围栏外")
        assert comment.locator("ul li").filter(has_text="尾部空格").text_content() == "尾部空格\u00a0"
        assert comment.locator("pre code").filter(has_text="围栏正文").text_content() == "围栏正文\t \n"
        expect(comment.get_by_text("围栏后续", exact=True)).to_have_count(1)
        expect(comment.get_by_role("heading", name="| 单列表 |")).to_have_count(0)
        expect(comment.locator("s")).to_have_text(["划掉", "删除"])
        expect(comment.locator("p").filter(has_text="剧透")).to_contain_text("a~删除~b")
        expect(comment.locator("p").filter(has_text="新留言")).to_have_text("“新留言” – 测试… ™")
        expect(comment.locator("p").filter(has_text="表情")).to_have_text(COMMENT_EMOJI_PUBLISHED)
        bare_paragraph = comment.locator("p").filter(has_text="裸网址")
        expect(bare_paragraph.locator("a")).to_have_count(1)
        bare_link = bare_paragraph.get_by_role("link", name=COMMENT_BARE_LABEL)
        expect(bare_link).to_have_attribute("href", COMMENT_BARE_URL)
        expect(bare_paragraph).to_have_text(f"裸网址 {COMMENT_BARE_LABEL}。紧接正文，另有 www.example.org")
        emphasized_link = comment.locator("em").get_by_role("link", name=COMMENT_EMPHASIZED_URL)
        expect(emphasized_link).to_have_attribute("href", COMMENT_EMPHASIZED_URL)
        email_boundary = comment.locator("p").filter(has_text="网址边界")
        expect(email_boundary).to_have_text(f"网址边界 {COMMENT_EMAIL_AFTER_URL}")
        expect(email_boundary.locator("a")).to_have_count(1)
        expect(email_boundary.locator("a")).to_have_attribute("href", "https://x")
        emailable = comment.locator("p").filter(has_text="邮箱格式")
        expect(emailable.locator("a")).to_have_count(1)
        expect(emailable.locator("strong a")).to_have_text(COMMENT_EMAIL)
        expect(emailable.locator("a[href]")).to_have_count(0)
        tick_paragraph = comment.locator("p").filter(has_text="注释链接")
        tick_link = tick_paragraph.get_by_role("link", name=COMMENT_TICK_LINK)
        expect(tick_link).to_have_attribute("href", "/archives")
        expect(tick_link).to_have_attribute("title", "链接标题")
        expect(tick_paragraph.locator("a")).to_have_count(1)
        expect(tick_paragraph).to_have_text(f"注释链接 {COMMENT_TICK_LINK}，略过 后续")
        expect(comment.get_by_role("link", name=LINK_PUNCTUATION_LABEL)).to_have_attribute("href", LINK_PUNCTUATION_URL)
        expect(comment.locator("p").filter(has_text="新网址").locator("code")).to_have_text("… – ‘box’")
        expect(comment.locator("math")).to_have_count(2)
        expect(comment.locator("math msup mi")).to_have_text("x")
        expect(comment.locator('math[display="block"] mfrac mn')).to_have_text(["1", "2"])
        expect(comment.locator("p code")).to_have_text(["$x^2$", "… – ‘box’"])
        task_list = comment.locator('ol[start="3"]')
        expect(task_list).to_have_attribute("start", "3")
        expect(task_list.locator(":scope > li").first).to_have_text("[ ] 待核对")
        expect(task_list.locator(":scope > li").last).to_contain_text("[X] 已核对")
        expect(task_list.locator("ul li")).to_have_text("[x] 子任务")
        expect(task_list.locator("input")).to_have_count(0)
        continuation = comment.locator('ol[start="4"]')
        expect(continuation.locator("li")).to_have_text("开始 8. 正文继续 9. 同一条目", use_inner_text=True)
        expect(continuation.locator("li br")).to_have_count(2)
        spoiler = comment.locator(".spoiler")
        expect(spoiler).to_have_attribute("tabindex", "-1")
        expect(spoiler).to_have_css("background-color", spoiler.evaluate("node => getComputedStyle(node).color"))
        spoiler.click()
        expect(spoiler).to_be_focused()
        expect(spoiler).to_have_css("background-color", "rgba(0, 0, 0, 0)")
        visitor.locator(".comment-headline").click()
        expect(spoiler).not_to_be_focused()
        expect(spoiler).to_have_css("background-color", spoiler.evaluate("node => getComputedStyle(node).color"))
        external = comment.get_by_role("link", name="站外")
        expect(external).to_have_attribute("title", "引用资料")
        expect(external).to_have_attribute("target", "_blank")
        expect(external).to_have_attribute("rel", "ugc nofollow noreferrer noopener")
        expect(comment.get_by_role("link", name="站内")).to_have_attribute("target", "_blank")
        visitor.context.route(external_url, lambda route: route.fulfill(
            content_type="text/html; charset=utf-8", body="<p>评论引用测试</p>"))
        try:
            with visitor.expect_popup() as opened:
                external.click()
            popup = opened.value
            expect(popup.locator("p")).to_have_text("评论引用测试")
            assert popup.evaluate("window.opener === null") and visitor.url == article
            popup.close()
        finally:
            visitor.context.unroute(external_url)
        network_url = COMMENT_BARE_URL.split("#", 1)[0]
        visitor.context.route(network_url, lambda route: route.fulfill(
            content_type="text/html; charset=utf-8", body="<p>裸网址跳转验收</p>"))
        try:
            with visitor.expect_popup() as opened:
                bare_link.click()
            popup = opened.value
            popup.wait_for_url(COMMENT_BARE_URL)
            expect(popup.locator("p")).to_have_text("裸网址跳转验收")
            popup.close()
        finally:
            visitor.context.unroute(network_url)
        comment.get_by_role("link", name="正文").click()
        visitor.wait_for_url(article + "#article-container")
        assert "blog-comment@example.invalid" not in visitor.request.get(public + query).text()
        with visitor.expect_response("**/trackers/upvote") as liked:
            card.locator(".wl-like").click()
        assert liked.value.ok, liked.value.text()
        expect(card.locator(".wl-like")).to_have_text("1")
        with visitor.expect_response("**/trackers/downvote") as unliked:
            card.locator(".wl-like").click()
        assert unliked.value.ok, unliked.value.text()
        expect(card.locator(".wl-like")).to_have_text("0")
        card.locator(".wl-reply").click()
        wrap.locator(".wl-editor").fill("这里是楼中楼 $y^2$ 和 H~2~O !!回复剧透!! x~~~回复删除~~~y")
        with visitor.expect_response(lambda r: r.url == public + "/" + root_id + "/reply" and r.request.method == "POST") as responded:
            wrap.get_by_role("button", name="提交", exact=True).click()
        assert responded.value.ok, responded.value.text()
        assert responded.value.json()["spec"]["approved"] is False
        assert "$y^2$" in responded.value.json()["spec"]["raw"]
        assert not visitor.request.get(public + "/" + root_id + "/reply").json()["items"]
        expect(card.locator(".wl-quote")).to_contain_text("这里是楼中楼")
        expect(card.locator(".wl-quote math msup mi")).to_have_text("y")
        expect(card.locator(".wl-quote sub")).to_have_text("2")
        expect(card.locator(".wl-quote .spoiler")).to_have_text("回复剧透")
        expect(card.locator(".wl-quote s")).to_have_text("回复删除")
        wrap.get_by_role("button", name="按正序").click()
        expect(wrap.locator(".wl-sort .active")).to_have_text("按正序")
        expect(wrap.locator(".wl-edit")).to_have_count(0)

        console.add_init_script("""(() => {
          if (!new URL(location.href).searchParams.has('qa-late-public-comment')) return;
          const original = window.fetch.bind(window);
          window.fetch = async (input, options) => {
            const url = new URL(input, location.href);
            if (url.pathname !== '/apis/api.halo.run/v1alpha1/comments' ||
                url.searchParams.get('name') !== 'blog-comment-qa') return original(input, options);
            const response = await original(input, {...options, signal: undefined});
            const snapshot = await response.json();
            const buffered = Response.json(snapshot, {status: response.status});
            buffered.json = () => {
              window.qaPublicBodyRead = true;
              return Promise.resolve(snapshot);
            };
            return new Promise(resolve => { window.qaReleasePublic = () => resolve(buffered); });
          };
        })()""")
        assert console.goto(article + "?qa-late-public-comment=1#post-comment").ok
        editor.scroll_into_view_if_needed()
        console.wait_for_function("typeof window.qaReleasePublic === 'function'")
        pending_reply = entry.locator(".wl-quote .wl-card-item").filter(has_text="这里是楼中楼")
        expect(pending_reply.locator(".wl-waiting")).to_be_disabled()
        console.evaluate("window.qaReleasePublic()")
        console.wait_for_function("window.qaPublicBodyRead === true")
        console.evaluate("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        expect(editor.locator(f'[id="{root_id}"]')).to_have_count(1)
        expect(pending_reply.locator(".wl-waiting")).to_be_disabled()
        expect(pending_reply.locator("math msup mi")).to_have_text("y")
        entry.get_by_role("button", name="Edit comment").first.click()
        draft = editor.locator(".wl-editor")
        expect(draft).to_have_value(raw)
        expect(editor.get_by_title("预览")).to_have_count(0)
        draft.fill("管理员已修改 $z^3$ 和 19^th^ !!更新剧透!! a~~~更新删除~~~b\n\n")
        draft.press("End")
        with console.expect_response("**/console.api.storage.halo.run/v1alpha1/attachments/-/upload") as attached:
            editor.locator('input[type="file"]').set_input_files(comment_image())
        assert attached.value.ok, attached.value.text()
        image_path = attached.value.json()["status"]["permalink"]
        assert image_path
        expect(draft).to_have_value(re.compile(re.escape(image_path)))
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as edited:
            editor.get_by_role("button", name="提交", exact=True).click()
        assert edited.value.ok, edited.value.text()
        expect(entry.locator(".wl-content").first).to_contain_text("管理员已修改")
        expect(entry.locator(".wl-content").first.locator("math msup mi")).to_have_text("z")
        expect(entry.locator(".wl-content").first.locator("sup")).to_have_text("th")
        expect(entry.locator(".wl-content").first.locator(".spoiler")).to_have_text("更新剧透")
        expect(entry.locator(".wl-content").first.locator("s")).to_have_text("更新删除")
        picture = entry.locator(".wl-content img").first
        expect(picture).to_be_visible()
        assert picture.evaluate("image => image.decode().then(() => image.naturalWidth === 1)")

        newer = visitor.request.post(public, data={
            "subjectRef": created["spec"]["subjectRef"],
            "raw": "较新的评论",
            "content": f'<p>较新的评论 <a href="{article}?preview-theme=old#article-container">历史页内链接</a></p>',
            "allowNotification": True,
            "owner": {"displayName": "另一位访客", "email": "another-comment@example.invalid"},
        })
        assert newer.ok, newer.text()
        console.reload()
        other = editor.locator(".wl-card-item").filter(has_text="另一位访客").first
        other_resource = base + "/apis/content.halo.run/v1alpha1/comments/" + newer.json()["metadata"]["name"]
        with console.expect_response(lambda r: r.url == other_resource and r.request.method == "PATCH") as approved:
            other.locator(".wl-approved").first.click()
        assert approved.value.ok, approved.value.status
        visitor.reload()
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").first).to_contain_text("另一位访客")
        legacy_link = wrap.get_by_role("link", name="历史页内链接")
        expect(legacy_link).to_have_attribute("href", "#article-container")
        assert legacy_link.get_attribute("target") is None

        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as pinned:
            entry.locator(".wl-sticky").first.click()
        assert pinned.value.ok, pinned.value.status
        assert admin.get(resource).json()["spec"]["top"] is True
        visitor.reload()
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").first).to_contain_text("博客访客")
        wrap.get_by_role("button", name="按热度").click()
        expect(wrap.locator(".wl-sort .active")).to_have_text("按热度")
        expect(wrap.locator(".wl-card-item").first).to_contain_text("博客访客")
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as hidden:
            entry.locator(".wl-spam").first.click()
        assert hidden.value.ok, hidden.value.status
        assert admin.get(resource).json()["spec"]["hidden"] is True
        visitor.reload()
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").first).to_contain_text("另一位访客")
        expect(wrap.locator(".wl-card-item").filter(has_text="博客访客")).to_have_count(0)
        console.reload()
        expect(entry.locator(".wl-spam").first).to_be_disabled()
        expect(pending_reply.locator(".wl-waiting")).to_be_disabled()
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as restored:
            entry.locator(".wl-approved").first.click()
        assert restored.value.ok, restored.value.status
        approved = admin.get(resource).json()["spec"]
        assert approved["approved"] is True and approved["hidden"] is False

        attempts = []

        def first_delete_conflicts(route):
            if route.request.method == "DELETE":
                attempts.append(route.request.url)
                if len(attempts) == 1:
                    route.fulfill(status=409, json={"detail": "检测到冲突，请检查数据后重试。"})
                    return
            route.continue_()

        console.route(resource, first_delete_conflicts)
        try:
            console.once("dialog", lambda dialog: dialog.accept())
            with console.expect_response(lambda r: r.url == resource and r.request.method == "DELETE" and r.ok):
                entry.get_by_role("button", name="Delete comment").first.click()
        finally:
            console.unroute(resource, first_delete_conflicts)
        assert 2 <= len(attempts) <= 4, attempts
        visitor.wait_for_function("""async ({url, root}) => {
            const response = await (await fetch(url, {cache: 'no-store'})).json();
            return response.total === 1 && response.items.every(item => item.metadata.name !== root);
        }""", arg={"url": public + query, "root": root_id})
        print("Blog comments: pending roots and replies, preview filtering, upload, edit, pin, hidden reload, restore and delete after conflict verified.", flush=True)
        verify_blog_comment_counts(console, visitor, base, publish)
    finally:
        assert admin.put(preferences, data=before, timeout=10000).ok


def verify_blog_comment_counts(console, visitor, base, publish):
    version = "content.halo.run/v1alpha1"
    core = base + "/apis/" + version
    public = base + "/apis/api.halo.run/v1alpha1/comments"
    article = base + "/archives/" + COUNT_SUBJECT + "#post-comment"
    publish("post", "Post", "posts", COUNT_SUBJECT, "博客评论分页验收")

    def create(kind, name, nick, minute, approved=True, hidden=False, **fields):
        spec = {"raw": nick, "content": f"<p>{nick}</p>", "priority": 0, "top": False,
                "owner": {"kind": "Email", "name": name + "@example.invalid", "displayName": nick},
                "creationTime": f"2026-01-01T00:{minute:02d}:00Z",
                "approved": approved, "hidden": hidden, "allowNotification": False, **fields}
        response = console.request.post(core + ("/comments" if kind == "Comment" else "/replies"), data={
            "kind": kind, "apiVersion": version, "metadata": {"name": name}, "spec": spec, "status": {},
        })
        assert response.ok, response.text()

    subject = {"group": "content.halo.run", "version": "v1alpha1", "kind": "Post", "name": COUNT_SUBJECT}
    for index in range(13):
        extra = {}
        if index == 1:
            extra = {"raw": f"旧裸网址 {COMMENT_BARE_HISTORICAL}。",
                     "content": (f'<p>旧裸网址 <a href="{COMMENT_BARE_HISTORICAL}%E3%80%82">'
                                 f"{COMMENT_BARE_HISTORICAL}。</a></p>\n")}
        if index == 2:
            extra = {"raw": COMMENT_EMOJI, "content": f"<p>{COMMENT_EMOJI}</p>\n"}
        if index == 3:
            extra = {"raw": "7. 自定义起始\n8. 普通条目",
                     "content": "<ol>\n<li>自定义起始</li>\n<li>普通条目</li>\n</ol>\n"}
        if index == 4:
            extra = {"raw": COMMENT_ORDERED_CONTINUATION,
                     "content": ('<ol start="4">\n<li>开始<ol start="8">\n<li>正文继续</li>\n'
                                 '<li><strong>同一条目</strong></li>\n</ol>\n</li>\n</ol>\n')}
        if index == 6:
            extra = {"raw": "5. [x] 历史 H~2~O\n6. [ ] 待处理",
                     "content": "<ol>\n<li> 历史 H<sub>2</sub>O</li>\n<li> 待处理</li>\n</ol>\n"}
        if index == 7:
            extra = {"raw": f"旧网址 <{LINK_PUNCTUATION_URL}> 和 <code>... -- 'box'</code>",
                     "content": (f'<p>旧网址 <a href="{LINK_PUNCTUATION_URL}">{LINK_PUNCTUATION_URL}</a>'
                                 " 和 <code>... -- 'box'</code></p>\n")}
        if index == 8:
            extra = {"raw": '"旧评论" -- test... (tm) and it\'s done!!!!',
                     "content": '<p>"旧评论" -- test... (tm) and it\'s done!!!!</p>\n'}
        if index == 9:
            extra = {"raw": "旧公式 $x^3$ 和 H~2~O 19^th^ !!外层 !!内层!! 尾!! 和 a~~~历史~~~b",
                     "content": "<p>旧公式 $x^3$ 和 H<s>2</s>O 19^th^ !!外层 !!内层!! 尾!! 和 a~~~历史~~~b</p>\n"}
        if index == 10:
            extra = {"raw": "旧公式 $x^4$", "content": "<p>外部发布的正文 $10$</p>"}
        create("Comment", f"count-root-{index:02d}", f"分页留言 {index:02d}", index,
               approved=index != 11, hidden=index == 12, subjectRef=subject, **extra)
    for minute, (name, parent, nick, quoted, approved, hidden) in enumerate(COUNT_REPLIES, start=20):
        quote_fields = {"quoteReply": quoted} if quoted else {}
        create("Reply", name, nick, minute, approved, hidden, commentName=f"count-root-{parent:02d}", **quote_fields)

    # The oldest root starts off-screen. Wait for Halo's observed counters before checking its contribution.
    visitor.goto(article)
    visitor.wait_for_function("""async url => {
        const response = await fetch(url, {cache: 'no-store'});
        if (!response.ok) return false;
        const {items} = await response.json();
        const root = items.find(item => item.metadata.name === 'count-root-00');
        return root?.status?.visibleReplyCount === 2;
    }""", arg=public + f"?group=content.halo.run&version=v1alpha1&kind=Post&name={COUNT_SUBJECT}&size=50")
    visitor.reload()
    wrap = visitor.locator("[data-blog-comment]")
    wrap.scroll_into_view_if_needed()
    roots = wrap.locator(".wl-cards > .wl-card-item")
    total = wrap.locator(".wl-count .wl-num")
    more = wrap.locator(".wl-operation .wl-btn")
    expect(total).to_have_text("15")
    expect(roots).to_have_count(10)
    expect(roots.first).to_have_attribute("id", "count-root-10")
    previous_link = wrap.locator("#count-root-01 > .wl-card .wl-content a")
    expect(previous_link).to_have_attribute("href", COMMENT_BARE_HISTORICAL)
    expect(previous_link).to_have_text(COMMENT_BARE_HISTORICAL_LABEL)
    expect(wrap.locator("#count-root-02 > .wl-card .wl-content")).to_have_text(COMMENT_EMOJI_PUBLISHED)
    expect(wrap.locator("#count-root-03 > .wl-card .wl-content ol")).to_have_attribute("start", "7")
    numbered = wrap.locator('#count-root-04 > .wl-card .wl-content ol[start="4"]')
    expect(numbered.locator("li")).to_have_text("开始 8. 正文继续 9. 同一条目", use_inner_text=True)
    expect(numbered.locator("ol")).to_have_count(0)
    old_list = wrap.locator("#count-root-06 > .wl-card .wl-content ol")
    expect(old_list).to_have_attribute("start", "5")
    expect(old_list.locator("li")).to_have_text(["[x] 历史 H2O", "[ ] 待处理"])
    expect(old_list.locator("sub")).to_have_text("2")
    old_code = wrap.locator("#count-root-07 > .wl-card .wl-content")
    expect(old_code.get_by_role("link", name=LINK_PUNCTUATION_LABEL)).to_have_attribute("href", LINK_PUNCTUATION_URL)
    expect(old_code.locator("code")).to_have_text("… – ‘box’")
    expect(wrap.locator("#count-root-08 > .wl-card .wl-content")).to_have_text("“旧评论” – test… ™ and it’s done!!!")
    expect(wrap.locator("#count-root-09 > .wl-card .wl-content math msup mn")).to_have_text("3")
    expect(wrap.locator("#count-root-09 > .wl-card .wl-content sub")).to_have_text("2")
    expect(wrap.locator("#count-root-09 > .wl-card .wl-content sup")).to_have_text("th")
    expect(wrap.locator("#count-root-09 > .wl-card .wl-content .spoiler > .spoiler")).to_have_text("内层")
    expect(wrap.locator("#count-root-09 > .wl-card .wl-content s")).to_have_text("历史")
    expect(wrap.locator("#count-root-10 > .wl-card .wl-content").first).to_have_text("外部发布的正文 $10$")
    expect(wrap.locator("#count-root-00")).to_have_count(0)
    more.click()
    expect(roots).to_have_count(11)
    expect(total).to_have_text("15")
    expect(more).to_have_count(0)
    direct = wrap.locator("#count-direct .wl-reply-to a")
    nested = wrap.locator("#count-nested .wl-reply-to a")
    expect(direct).to_have_text("@分页留言 00")
    expect(direct).to_have_attribute("href", "#count-root-00")
    expect(nested).to_have_text("@直接回复")
    expect(nested).to_have_attribute("href", "#count-direct")
    expect(wrap.locator("#count-waiting, #count-hidden, #count-root-11, #count-root-12")).to_have_count(0)
    for sort, first in (("按倒序", "count-root-00"), ("按热度", "count-root-10"), ("按正序", "count-root-10")):
        wrap.get_by_role("button", name=sort).click()
        expect(wrap.locator(".wl-sort .active")).to_have_text(sort)
        expect(total).to_have_text("15")
        expect(roots).to_have_count(10)
        expect(roots.first).to_have_attribute("id", first)
        expect(more).to_be_visible()

    editor = console.locator("[data-blog-comment]")
    permissions = []
    endpoint = "**/apis/api.console.halo.run/v1alpha1/users/-/permissions"

    def hold(route):
        permissions.append(route)

    console.route(endpoint, hold)
    try:
        assert console.goto(article, wait_until="domcontentloaded").ok
        editor.scroll_into_view_if_needed()
        expect(editor.locator(".wl-count .wl-num")).to_have_text("15")
        expect(editor.locator("#count-root-11, #count-root-12, .wl-edit")).to_have_count(0)
        draft = "权限确认前正在输入的草稿"
        editor.locator(".wl-editor").fill(draft)
        editor.locator(".wl-operation .wl-btn").click()
        expect(editor.locator(".wl-cards > .wl-card-item")).to_have_count(11)
        assert len(permissions) == 1
        permissions[0].continue_()
        expect(editor.locator(".wl-count .wl-num")).to_have_text("19")
        expect(editor.locator(".wl-editor")).to_have_value(draft)
        editor.locator(".wl-editor").fill("")
    finally:
        console.unroute(endpoint, hold)

    expect(editor.locator(".wl-count .wl-num")).to_have_text("19")
    expect(editor.locator(".wl-cards > .wl-card-item")).to_have_count(10)
    editor.locator(".wl-operation .wl-btn").click()
    expect(editor.locator(".wl-cards > .wl-card-item")).to_have_count(13)
    expect(editor.locator(".wl-count .wl-num")).to_have_text("19")
    expect(editor.locator("#count-waiting .wl-waiting")).to_be_disabled()
    expect(editor.locator("#count-hidden .wl-spam")).to_be_disabled()
    print("Blog comments: public loading before identity, draft preservation, moderation totals, paging and links verified.", flush=True)
