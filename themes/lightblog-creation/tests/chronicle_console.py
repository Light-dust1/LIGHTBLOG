"""Exercise the chronicle with articles authored in an isolated Halo instance."""
import re
from time import monotonic, sleep

from playwright.sync_api import expect


def open_english_directory(visitor):
    lookup = "**/api.content.halo.run/v1alpha1/posts?*"
    active = visitor.get_by_role("link", name="Articles", exact=True)
    pending = []
    def hold(route):
        pending.append(route)

    visitor.route(lookup, hold)
    try:
        with visitor.expect_request(lookup):
            visitor.locator(".post-back").click()
        expect(visitor.locator(".archive-route-placeholder")).to_have_attribute("aria-busy", "true")
        expect(visitor.locator(".article-card")).to_have_count(0)
        expect(active).to_have_attribute("aria-current", "page")
        assert len(pending) == 1
        pending.pop().continue_()
        expect(visitor.locator(".article-card h2")).to_have_text("Chronicle translation")
    finally:
        for route in pending:
            route.abort()
        visitor.unroute(lookup, hold)


def verify_timeline_language_during_lookup(visitor, url):
    lookup = "**/api.content.halo.run/v1alpha1/posts?*"
    pending = []
    def hold(route):
        pending.append(route)

    visitor.route(lookup, hold)
    try:
        with visitor.expect_request(lookup):
            assert visitor.goto(url, wait_until="domcontentloaded").ok
        visitor.locator(".chronicle-filters button").filter(has_text="设计手记").click()
        visitor.get_by_role("searchbox").fill("旧版手记")
        visitor.get_by_role("button", name="Switch to English").click()
        expect(visitor.locator(".archive-route-placeholder")).to_have_attribute("aria-busy", "true")
        expect(visitor.locator(".chronicle")).to_be_hidden()
        assert len(pending) == 1
        pending.pop().continue_()
        expect(visitor.get_by_role("searchbox")).to_have_value("旧版手记")
        expect(visitor.locator(".chronicle-filters button[aria-pressed='true']")).to_have_text("Design1")
        expect(visitor.locator(".chronicle-record--design h2")).to_have_text("Studio memories")
        visitor.get_by_role("button", name="切换到中文").click()
    finally:
        for route in pending:
            route.abort()
        visitor.unroute(lookup, hold)


def verify_chronicle(console, visitor, base, publish, category):
    slug = "chronicle-story"
    folder = "chronicle-qa"
    translation = "chronicle-english"
    category(folder, "纪事验收分类", template="category_growth.html")
    api = console.context.request
    route = base + "/apis/content.halo.run/v1alpha1/"
    json_patch = {"Content-Type": "application/json-patch+json"}
    body = ('<a href="#story-section">跳到章节</a><h2 id="story-section">文章章节</h2><p>当天的简报</p>'
            '<pre><code class="language-javascript">const example = "&lt;Halo&gt;";</code></pre>'
            '<a href="https://example.org/notes" target="_blank">外部记录</a>')
    publish("post", "Post", "posts", slug, "这一天的记录", body=body, categories=[folder], tags=[],
            publishTime="2025-12-31T16:30:00Z")
    publish("post", "Post", "posts", translation, "Chronicle translation", body='<p>The diary in English.</p>', categories=[], tags=[])
    console.goto(base + "/console/posts/editor?name=" + slug)
    console.get_by_role("button", name="设置", exact=True).click()
    row = console.locator(".formkit-outer").filter(has=console.get_by_text("创造纪事 · 英文译文", exact=True))
    row.locator("input").fill("Chronicle translation")
    console.locator(".select-container-dropdown:visible").get_by_text("Chronicle translation", exact=True).click()
    console.get_by_label("纪事 · 时间轴短标题", exact=True).fill("旧版手记")
    console.get_by_label("纪事 · 时间轴导语", exact=True).fill("独立于文章摘要的导语")
    console.get_by_role("dialog").get_by_role("button", name="保存", exact=True).click()
    console.wait_for_function("""async path=>(await (await fetch(path)).json()).metadata.annotations?.['lightblog.run/chronicle-translation']==='chronicle-english'""",
                              arg=route + "posts/" + slug)
    def media_annotations(article, fields):
        url = route + "posts/" + article
        deadline = monotonic() + 8
        while True:
            post = api.get(url)
            assert post.ok, (post.status, post.text())
            annotations = post.json()["metadata"].get("annotations") or {}
            annotations.update({"lightblog.run/chronicle-" + k: v for k, v in fields.items()})
            patched = api.patch(url, headers=json_patch,
                                data=[{"op": "add", "path": "/metadata/annotations", "value": annotations}])
            if patched.status != 409 or monotonic() >= deadline:
                assert patched.ok, (patched.status, patched.text())
                return
            # Re-read the annotations when the publication controller has written a newer revision.
            sleep(0.15)

    media_annotations(slug, {"kind": "design", "layout": "portrait", "alt": "移动端旧版",
                             "snapshot": "/themes/theme-lightblog-creation/assets/immersive/hero-1.webp",
                             "quote": "保留旧时模样", "credit": "页边", "caption": "旧版存档"})
    media_annotations(translation, {"short": "Studio memories", "note": "A timeline note", "caption": "Mobile snapshot"})
    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="展厅与信封").click()
    row = console.locator(".formkit-outer").filter(has=console.get_by_text("控制台更新日志分类", exact=True))
    row.locator("input").fill("纪事验收分类")
    console.locator(".post-category-dropdown:visible").get_by_text("纪事验收分类", exact=True).click()
    with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
        console.get_by_role("button", name="保存", exact=True).click()
    assert saved.value.ok
    console.wait_for_function("""async ({base, translation}) => {
        const url = new URL('/apis/api.content.halo.run/v1alpha1/posts', base);
        url.searchParams.set('fieldSelector', `metadata.name=(${translation})`);
        url.searchParams.set('size', '1');
        const response = await fetch(url, {cache: 'no-store', credentials: 'omit'});
        if (!response.ok) return false;
        return (await response.json()).items.some(post => post.metadata.name === translation &&
            post.metadata.annotations?.['lightblog.run/chronicle-short'] === 'Studio memories');
    }""", arg={"base": base, "translation": translation}, polling=250, timeout=12000)
    verify_timeline_language_during_lookup(visitor, base + "/?channel=growth")
    visitor.goto(base + "/?channel=growth")
    expect(visitor.get_by_role("link", name="时光轴", exact=True)).to_have_attribute("aria-current", "page")
    filters = visitor.locator(".chronicle-filters button")
    expect(filters).to_have_text(["全部记录1", "设计手记1", "功能生长0", "幕后工程0"])
    filters.nth(3).click()
    expect(visitor.locator(".chronicle-empty")).to_be_visible()
    visitor.locator(".chronicle-empty button").click()
    visitor.get_by_role("searchbox").fill("studio memories")
    card = visitor.locator(".chronicle-record--design")
    expect(card.locator("h2")).to_have_text("旧版手记")
    expect(card.locator(".record-summary")).to_have_text("独立于文章摘要的导语")
    card.locator("summary").click()
    expect(card.locator("details p")).to_contain_text("当天的简报")
    expect(card.locator("blockquote p")).to_have_text("保留旧时模样")
    card.locator(".record-image-button").click()
    expect(visitor.get_by_role("dialog")).to_have_accessible_name("移动端旧版")
    visitor.keyboard.press("Escape")
    expect(visitor.get_by_role("dialog")).to_have_count(0)
    expect(card.locator(".record-image-button")).to_be_focused()
    expect(card.locator(".record-bottom")).to_contain_text("1 分钟阅读")
    expect(card.locator("time")).to_have_attribute("datetime", "2026-01-01")
    visitor.get_by_role("button", name="Switch to English").click()
    visitor.get_by_role("searchbox").fill("旧版手记")
    expect(card.locator("h2")).to_have_text("Studio memories")
    expect(card.locator("figcaption")).to_have_text("Mobile snapshot")
    card.locator(".record-image-button").click()
    visitor.get_by_role("button", name="Close image").click()
    visitor.get_by_role("button", name="切换到中文").click()
    for start in ["/?channel=growth", "/categories/" + folder]:
        visitor.goto(base + start)
        visitor.locator(".record-bottom a").scroll_into_view_if_needed()
        visitor.evaluate("window.chronicleHeader = document.querySelector('.archive-site header')")
        visitor.locator(".record-bottom a").click()
        expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
        assert visitor.evaluate("window.chronicleHeader === document.querySelector('.archive-site header') && scrollY === 0")
        expect(visitor.locator(".post-body h2")).to_have_text("文章章节")
        expect(visitor.locator(".post-body code .hljs-keyword")).to_have_text("const")
        expect(visitor.get_by_role("link", name="外部记录")).to_have_attribute("target", "_blank")
        visitor.get_by_role("button", name="Switch to English").click()
        expect(visitor.locator(".post-title")).to_have_text("Chronicle translation")
        expect(visitor.locator(".prose p")).to_have_text("The diary in English.")
        visitor.reload()
        expect(visitor.locator(".post-title")).to_have_text("Chronicle translation")
        visitor.evaluate("window.chronicleHeader = document.querySelector('.archive-site header')")
        meta = visitor.locator(".post-meta span")
        expect(meta.first).to_contain_text("2026-01-01")
        visible_words = meta.nth(1).text_content()
        assert re.fullmatch(r"[1-9]\d* words", visible_words), visible_words
        expected_time = meta.nth(3).text_content()
        open_english_directory(visitor)
        card_meta = visitor.locator(".article-card .article-meta span")
        expect(card_meta).to_have_count(4)
        expect(card_meta.first).to_have_text("2026-01-01")
        expect(card_meta.nth(1)).to_have_text(visible_words)
        expect(card_meta.nth(2)).to_have_text(re.compile(r"^\d+ reads$"))
        expect(card_meta.nth(3)).to_have_text(expected_time)
        directory_url = visitor.url
        visitor.locator(".article-card").click()
        article_url = visitor.url
        expect(visitor.locator(".post-title")).to_have_text("Chronicle translation")
        visitor.go_back()
        expect(visitor).to_have_url(directory_url)
        expect(visitor.locator(".article-card h2")).to_have_text("Chronicle translation")
        visitor.go_forward()
        expect(visitor).to_have_url(article_url)
        expect(visitor.locator(".post-title")).to_have_text("Chronicle translation")
        assert visitor.evaluate("window.chronicleHeader === document.querySelector('.archive-site header') && scrollY === 0")
        visitor.get_by_role("button", name="切换到中文").click()
        expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    article_url = visitor.url
    visitor.goto(article_url.replace("view=post", "view=archives"))
    expect(visitor.locator(".timeline-year")).to_have_text("2026")
    expect(visitor.locator(".timeline-date")).to_have_text("01-01")
    visitor.evaluate("window.chronicleHeader = document.querySelector('.archive-site header')")
    visitor.locator(".timeline-card").click()
    expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    assert visitor.evaluate("window.chronicleHeader === document.querySelector('.archive-site header')")
    visitor.get_by_role("link", name="跳到章节").click()
    expect(visitor).to_have_url(article_url + "#chronicle-prose-story-section")
    visitor.goto(article_url + "#story-section")
    expect(visitor.locator(".post-body [id=chronicle-prose-story-section]")).to_be_in_viewport()
    visitor.goto(article_url.replace("entry=" + slug, "entry=" + translation))
    expect(visitor.locator(".page-lead")).to_have_text("未找到文章。")
    endpoint = "**/api.content.halo.run/v1alpha1/posts/" + slug + "*"
    visitor.route(endpoint, lambda r: r.fulfill(status=503))
    visitor.goto(article_url.replace("view=post&entry=" + slug, "view=articles"))
    expect(visitor.locator(".article-card h2")).to_have_text("这一天的记录")
    expect(visitor.locator(".article-card .article-meta span").nth(1)).to_have_text("— 字")
    visitor.goto(article_url)
    expect(visitor.locator(".page-lead")).to_have_text("文章暂时无法读取。")
    visitor.unroute(endpoint)
    visitor.get_by_role("button", name="重试").click()
    expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    publish_url = base + "/apis/api.console.halo.run/v1alpha1/posts/"
    public_url = base + "/apis/api.content.halo.run/v1alpha1/posts/"

    def withdraw(name):
        unpublished = api.put(publish_url + name + "/unpublish")
        assert unpublished.ok, (unpublished.status, unpublished.text())
        deadline = monotonic() + 10
        while True:
            response = visitor.context.request.get(public_url + name, headers={"Accept": "application/json"})
            if response.status == 404:
                return
            assert response.ok and monotonic() < deadline, (name, response.status, response.text())
            sleep(0.2)

    withdraw(translation)
    with visitor.expect_response(lambda res: res.url == public_url + translation) as translation_lookup:
        visitor.get_by_role("button", name="Switch to English").click()
    assert translation_lookup.value.status == 404, translation_lookup.value.status
    expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    expect(visitor.locator(".prose p")).to_contain_text("当天的简报")
    visitor.locator(".post-back").click()
    expect(visitor.locator(".article-card h2")).to_have_text("这一天的记录")
    visitor.locator(".article-card").click()
    expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    withdraw(slug)
    visitor.reload()
    expect(visitor.locator(".page-lead")).to_have_text("Post not found.")
    print("Chronicle: editor translation, three entry points, same-document navigation, back/forward, fragments, reload and withdrawal passed.", flush=True)
