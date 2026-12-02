"""Verify Hexo-rendered drafts in an isolated Halo Console and blog."""
import re
from datetime import datetime

from playwright.sync_api import expect

from blog_widgets_console import verify_carousel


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
    viewport = visitor.viewport_size
    try:
        for width in (390, 1440):
            visitor.set_viewport_size({"width": width, "height": 900})
            assert visitor.goto(base + carousel, wait_until="domcontentloaded").ok
            article = visitor.locator("#article-container")
            expect(article.locator("span.p.red").first).to_be_visible()
            wheel = article.locator(".carousel#TZYY")
            expect(wheel.locator(".spin-container img")).to_have_count(10)
            verify_carousel(visitor, wheel)

            assert visitor.goto(base + report, wait_until="domcontentloaded").ok
            expect(article.locator('input[type="checkbox"]:checked').first).to_be_checked()
            expect(article.locator("figure.highlight.c").first).to_be_visible()
            image = article.get_by_alt_text("成绩管理系统流程图")
            assert "https://bistutzyy.github.io/img/grade-flowchart.png" in (
                image.get_attribute("src"), image.get_attribute("data-lazy-src"),
            )

            assert visitor.goto(base + timeline, wait_until="domcontentloaded").ok
            expect(article.locator(".timeline .timeline-item-content").first).to_be_visible()
    finally:
        visitor.set_viewport_size(viewport)
    print("Hexo export: original shortcode posts published through Halo and browser verified at 390 and 1440 px.", flush=True)
