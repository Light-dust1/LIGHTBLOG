"""Exercise the chronicle with articles authored in an isolated Halo instance."""
from playwright.sync_api import expect


def verify_chronicle(console, visitor, base, publish, category):
    slug = "chronicle-story"
    folder = "chronicle-qa"
    translation = "chronicle-english"
    category(folder, "纪事验收分类")
    api = console.context.request
    route = base + "/apis/content.halo.run/v1alpha1/"
    json_patch = {"Content-Type": "application/json-patch+json"}
    assert api.patch(route + "categories/" + folder, headers=json_patch,
                     data=[{"op": "add", "path": "/spec/template", "value": "category_growth.html"}]).ok
    body = ('<h2>文章章节</h2><p>当天的简报</p><pre><code class="language-javascript">const example = "&lt;Halo&gt;";</code></pre>'
            '<a href="https://example.org/notes" target="_blank">外部记录</a>')
    publish("post", "Post", "posts", slug, "这一天的记录", body=body, categories=[folder], tags=[])
    publish("post", "Post", "posts", translation, "Chronicle translation", body='<p>The diary in English.</p>', categories=[], tags=[])
    console.goto(base + "/console/posts/editor?name=" + slug)
    console.get_by_role("button", name="设置", exact=True).click()
    row = console.locator(".formkit-outer").filter(has=console.get_by_text("创造纪事 · 英文译文", exact=True))
    row.locator("input").fill("Chronicle translation")
    console.locator(".select-container-dropdown:visible").get_by_text("Chronicle translation", exact=True).click()
    console.get_by_role("dialog").get_by_role("button", name="保存", exact=True).click()
    console.wait_for_function("""async path=>(await (await fetch(path)).json()).metadata.annotations?.['lightblog.run/chronicle-translation']==='chronicle-english'""",
                              arg=route + "posts/" + slug)
    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="展厅与信封").click()
    row = console.locator(".formkit-outer").filter(has=console.get_by_text("控制台更新日志分类", exact=True))
    row.locator("input").fill("纪事验收分类")
    console.locator(".post-category-dropdown:visible").get_by_text("纪事验收分类", exact=True).click()
    with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
        console.get_by_role("button", name="保存", exact=True).click()
    assert saved.value.ok
    for start in ["/?channel=growth", "/categories/" + folder]:
        visitor.goto(base + start)
        visitor.locator(".record-bottom a").click()
        expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
        expect(visitor.locator(".post-body h2")).to_have_text("文章章节")
        expect(visitor.locator(".post-body code .hljs-keyword")).to_have_text("const")
        expect(visitor.get_by_role("link", name="外部记录")).to_have_attribute("target", "_blank")
        visitor.get_by_role("button", name="Switch to English").click()
        expect(visitor.locator(".post-title")).to_have_text("Chronicle translation")
        expect(visitor.locator(".prose p")).to_have_text("The diary in English.")
        visitor.reload()
        expect(visitor.locator(".post-title")).to_have_text("Chronicle translation")
        visitor.locator(".post-back").click()
        expect(visitor.locator(".article-card h2")).to_have_text("Chronicle translation")
        visitor.locator(".article-card").click()
        visitor.get_by_role("button", name="切换到中文").click()
        expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    article_url = visitor.url
    visitor.goto(article_url.replace("view=post", "view=archives"))
    visitor.locator(".timeline-card").click()
    expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    visitor.goto(article_url.replace("entry=" + slug, "entry=" + translation))
    expect(visitor.locator(".page-lead")).to_have_text("未找到文章。")
    endpoint = "**/api.content.halo.run/v1alpha1/posts/" + slug + "*"
    visitor.route(endpoint, lambda r: r.fulfill(status=503))
    visitor.goto(article_url)
    expect(visitor.locator(".page-lead")).to_have_text("文章暂时无法读取。")
    visitor.unroute(endpoint)
    visitor.get_by_role("button", name="重试").click()
    expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    publish_url = base + "/apis/api.console.halo.run/v1alpha1/posts/"
    assert api.put(publish_url + translation + "/unpublish").ok
    visitor.get_by_role("button", name="Switch to English").click()
    expect(visitor.locator(".post-title")).to_have_text("这一天的记录")
    expect(visitor.locator(".prose p")).to_contain_text("当天的简报")
    assert api.put(publish_url + slug + "/unpublish").ok
    visitor.reload()
    expect(visitor.locator(".page-lead")).to_have_text("Post not found.")
    print("Chronicle: editor translation, collection binding, three entry points, both languages, reload and withdrawal passed.", flush=True)
