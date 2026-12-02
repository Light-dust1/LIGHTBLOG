"""Publish an actual project in a disposable Halo and exercise its reader."""
from playwright.sync_api import expect


def verify_gallery_reader(console, visitor, base, publish, category):
    slug = "gallery-reader-qa"
    category(slug, "奇想馆验收分类")
    code = 'print("<Halo> & reader")'
    body = ('<h2>项目介绍</h2><p>正文第一段</p><h2>安装</h2><pre><code>print(&quot;&lt;Halo&gt; &amp; reader&quot;)</code></pre>'
            '<h3>运行步骤</h3><ol><li>第一步</li><li>第二步</li></ol>')
    publish("post", "Post", "posts", slug, "奇想馆测试作品", body=body, categories=[slug], tags=[])
    api = console.context.request
    annotation = api.get(base + "/api/v1alpha1/annotationsettings/theme-lightblog-creation-project")
    assert annotation.ok and annotation.json()["spec"]["targetRef"]["kind"] == "Post", annotation.text()
    resource = base + "/apis/api.content.halo.run/v1alpha1/posts/" + slug
    fields = {"source": "https://example.org/repo", "docs": "https://example.org/docs",
              "demo": "https://example.org/try", "demo-label": "体验项目", "license": "项目许可说明",
              "license-url": "https://example.org/license", "author": "项目作者",
              "cover-caption": "作者演示录像截帧", "reviewed-at": "2026-10-02",
              "review-scope": "核对范围为公开说明与演示页面。"}
    console.goto(base + "/console/posts/editor?name=" + slug)
    console.get_by_role("button", name="设置", exact=True).click()
    for key, value in fields.items():
        console.locator('[name="lightblog.run/project-' + key + '"]').fill(value)
    console.get_by_role("dialog").get_by_role("button", name="保存", exact=True).click()
    visitor.wait_for_function("""async ([path, fields]) => {
      const response = await fetch(path, {cache: 'no-store'});
      if (!response.ok) return false;
      const post = await response.json();
      return Object.entries(fields).every(([key, value]) =>
        post.metadata.annotations?.['lightblog.run/project-' + key] === value);
    }""", arg=[resource, fields], polling=250, timeout=12000)
    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="个人栏目设置").click()
    row = console.locator(".formkit-outer").filter(has=console.get_by_text("项目分类", exact=True))
    row.locator("input").fill("奇想馆验收分类")
    console.locator(".post-category-dropdown:visible").get_by_text("奇想馆验收分类", exact=True).click()
    with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
        console.get_by_role("button", name="保存", exact=True).click()
    assert saved.value.ok
    for number in range(1, 13):
        publish("post", "Post", "posts", f"gallery-sample-{number}", f"星空作品 {number:02}",
                body="<p>展览作品</p>", categories=[slug], tags=[])
    visitor.goto(base + "/?channel=projects", wait_until="domcontentloaded")
    visitor.wait_for_function("document.documentElement.dataset.sceneReady === 'true'")
    canvas = visitor.locator("#gallery-canvas")
    canvas.focus()
    initial = visitor.locator("#selected-info").get_attribute("data-selection")
    canvas.press("End")
    expect(visitor.locator("#selected-info")).not_to_have_attribute("data-selection", initial)
    orbit = visitor.locator("#orbit-toggle")
    expect(orbit).to_have_attribute("aria-pressed", "true")
    orbit.click()
    expect(orbit).to_have_attribute("aria-pressed", "false")
    for control in ["zoom-in", "zoom-out", "reset-camera"]:
        visitor.locator("#" + control).click()
    visitor.locator("#list-view").click()
    expect(visitor.locator(".project-card")).to_have_count(12)
    visitor.locator("#list-next").click()
    expect(visitor.locator(".project-card")).to_have_count(2)
    visitor.locator("#list-prev").click()
    visitor.locator("#project-search").fill("没有这件作品")
    expect(visitor.locator("#empty-state")).to_be_visible()
    visitor.locator("#clear-search").click()
    visitor.locator("#project-search").fill("奇想馆测试作品")
    card = visitor.locator('[data-detail="post-' + slug + '"]')
    card.click()
    dialog = visitor.locator("#project-dialog")
    expect(dialog.locator("#detail-title")).to_have_text("奇想馆测试作品")
    expect(dialog.locator(".detail-section h3")).to_have_text(["项目介绍", "安装", "运行步骤", "试用与演示", "来源与许可"])
    expect(dialog.locator(".reader-facts")).to_contain_text("项目作者")
    expect(dialog.get_by_role("link", name="官方文档")).to_have_attribute("href", fields["docs"])
    expect(dialog.get_by_role("link", name="体验项目")).to_have_attribute("href", fields["demo"])
    expect(dialog.locator("#detail-source")).to_contain_text(fields["license"])
    expect(dialog.locator(".detail-caption")).to_have_text(fields["cover-caption"])
    expect(dialog.locator('dt').filter(has_text="核对日期")).to_have_count(2)
    expect(dialog.locator('.reader-facts dd').filter(has_text=fields["reviewed-at"])).to_have_count(1)
    expect(dialog.locator("#detail-source dd").filter(has_text=fields["reviewed-at"])).to_have_count(1)
    expect(dialog.locator("#detail-source .review-scope")).to_have_text(fields["review-scope"])
    expect(dialog.locator("li")).to_have_text(["第一步", "第二步"])
    visitor.context.grant_permissions(["clipboard-read", "clipboard-write"], origin=base)
    dialog.locator("[data-copy-section]").click()
    assert visitor.evaluate("navigator.clipboard.readText()") == code
    expect(dialog.locator("[data-copy-section]")).to_have_attribute("aria-label", "已复制")
    dialog.locator("#reader-back").click()
    expect(card).to_be_focused()
    route = "**/api.content.halo.run/v1alpha1/posts/" + slug + "*"
    visitor.route(route, lambda r: r.fulfill(status=503))
    card.click()
    expect(dialog.get_by_role("button", name="重试")).to_be_visible()
    visitor.unroute(route)
    dialog.get_by_role("button", name="重试").click()
    expect(dialog.locator("#detail-title")).to_have_text("奇想馆测试作品")
    dialog.locator("#close-dialog").click()
    visitor.reload()
    visitor.locator("#search-launch").click()
    expect(visitor.locator("#project-search")).to_be_focused()
    print("Gallery: star navigation, orbit, catalogue pagination and filtering, editor metadata, reader, clipboard, retry and focus passed.", flush=True)
