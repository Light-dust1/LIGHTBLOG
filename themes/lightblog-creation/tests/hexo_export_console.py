"""Verify Hexo-rendered drafts in an isolated Halo Console and blog."""
import re
from datetime import datetime

from playwright.sync_api import expect

from blog_widgets_console import verify_carousel


def verify_source_editor(console, base, posts, draft, markers):
    name = draft["post"]["metadata"]["name"]
    body = draft["content"]["raw"]
    api = console.context.request
    head = f"{posts}/{name}/head-content"
    console.goto(f"{base}/console/posts/editor?name={name}")
    source = console.get_by_role("textbox", name="HTML", exact=True)
    expect(source).to_have_value(body)

    console.get_by_role("button", name="设置", exact=True).click()
    dialog = console.get_by_role("dialog")
    dialog.locator('input[name="lightblog.run/blog-updated-date"]').fill("2026-05-18")
    with console.expect_response(lambda result: result.ok and result.request.method == "PUT"
                                 and result.url == f"{base}/apis/content.halo.run/v1alpha1/posts/{name}"):
        dialog.get_by_role("button", name="保存", exact=True).click()
    expect(dialog).to_be_hidden()
    assert api.get(head).json()["raw"] == body

    note = '<p id="migration-edit" onclick="void 0">源码编辑验收</p>'
    edited = body + note + '<script type="application/json">{}</script>'
    source.fill(edited)
    with console.expect_response(lambda result: result.ok and result.request.method == "PUT"
                                 and result.url == f"{posts}/{name}/content"):
        console.get_by_role("button", name="保存", exact=True).click()
    saved = api.get(head).json()
    assert saved["rawType"] == "HTML_SOURCE"
    assert saved["raw"] == edited
    assert '<p id="migration-edit">源码编辑验收</p>' in saved["content"]
    assert "<script" not in saved["content"]
    for marker in markers:
        assert marker in saved["content"]

    release = f"{posts}/{name}/release-content"
    assert api.get(release).json()["content"] == body
    console.get_by_role("button", name="预览", exact=True).click()
    preview = console.frame_locator(f'iframe[src="/preview/posts/{name}"]')
    expect(preview.locator("#migration-edit")).to_have_text("源码编辑验收")

    console.reload()
    expect(source).to_have_value(edited)
    with console.expect_response(lambda result: result.ok and result.request.method == "PUT"
                                 and result.url.split("?", 1)[0] == f"{posts}/{name}/publish"):
        console.get_by_role("button", name="发布", exact=True).click()
    assert api.get(release).json()["content"] == saved["content"]


def verify_hexo_export(console, visitor, base, exports):
    api = console.context.request
    posts = base + "/apis/api.console.halo.run/v1alpha1/posts"
    by_source = {entry["source"]: entry for entry in exports}
    assert len(by_source) == len(exports)

    def publish(file):
        entry = by_source[f"_posts/{file}.md"]
        draft = entry["draft"]
        body = draft["content"]["content"]
        spec = draft["post"]["spec"]
        name = draft["post"]["metadata"]["name"]
        assert entry["referenceUrl"].startswith("https://bistutzyy.github.io/")
        assert not re.search(r"<script\b", body, re.IGNORECASE)
        response = api.post(posts, data=draft)
        assert response.ok, response.text()
        saved = response.json()["spec"]
        for key in ("title", "slug", "cover", "priority", "excerpt"):
            assert saved[key] == spec[key], (key, saved[key], spec[key])
        assert datetime.fromisoformat(saved["publishTime"]) == datetime.fromisoformat(spec["publishTime"])
        assert saved["publish"] is False
        response = api.get(f"{posts}/{name}/head-content")
        assert response.ok, response.text()
        assert response.json()["raw"] == body
        response = api.put(f"{posts}/{name}/publish")
        assert response.ok, response.text()
        response = api.get(f"{posts}/{name}/release-content")
        assert response.ok, response.text()
        assert response.json()["content"] == body
        return "/archives/" + spec["slug"]

    carousel = publish("御坂美琴")
    report = publish("数据结构综合设计实验报告")
    timeline = publish("reimu博客搭建笔记")
    verify_source_editor(console, base, posts, by_source["_posts/御坂美琴.md"]["draft"],
                         ('id="TZYY-spin-container"', 'class="p red"'))
    verify_source_editor(console, base, posts, by_source["_posts/数据结构综合设计实验报告.md"]["draft"],
                         ('class="folding-tag" blue=""', 'class="highlight c"'))
    viewport = visitor.viewport_size
    try:
        for width in (390, 1440):
            visitor.set_viewport_size({"width": width, "height": 900})
            assert visitor.goto(base + carousel, wait_until="domcontentloaded").ok
            article = visitor.locator("#article-container")
            expect(article.locator("#migration-edit")).to_have_text("源码编辑验收")
            expect(article.locator("span.p.red").first).to_be_visible()
            wheel = article.locator(".carousel#TZYY")
            expect(wheel.locator(".spin-container img")).to_have_count(10)
            verify_carousel(visitor, wheel)

            assert visitor.goto(base + report, wait_until="domcontentloaded").ok
            expect(article.locator('input[type="checkbox"]:checked').first).to_be_checked()
            expect(article.locator("figure.highlight.c").first).to_be_visible()
            folding = article.locator("details.folding-tag[blue]").first
            summary = folding.locator("summary")
            summary.press("Enter")
            expect(folding).to_have_attribute("open", "")
            image = article.get_by_alt_text("成绩管理系统流程图")
            assert "https://bistutzyy.github.io/img/grade-flowchart.png" in (
                image.get_attribute("src"), image.get_attribute("data-lazy-src"),
            )

            assert visitor.goto(base + timeline, wait_until="domcontentloaded").ok
            expect(article.locator(".timeline .timeline-item-content").first).to_be_visible()
    finally:
        visitor.set_viewport_size(viewport)
    print("Hexo export: original shortcode posts published through Halo and browser verified at 390 and 1440 px.", flush=True)
