"""Check published nested aliases through Halo's real single-page and public post routes."""
from playwright.sync_api import expect


def verify_legacy_routes(visitor, base, publish):
    fixtures = {
        "build": "qa-old-build",
        "build/articles": "qa-old-articles",
        "build/archives": "qa-old-archives",
        "build/post/published-note": "qa-old-post",
        "gallery/published-album": "qa-old-album",
        "about/projects/opencheck": "qa-old-opencheck",
        "showcase/opencheck.html": "qa-old-showcase",
        "projects": "qa-old-projects",
        "gallery/retired-album": "qa-old-gone",
        "link": "qa-old-links",
        "shuoshuo": "qa-old-notes",
    }
    for slug, name in fixtures.items():
        publish("page", "SinglePage", "singlepages", name, "旧入口", slug=slug, template="page_legacy_alias.html")

    publish("post", "Post", "posts", "legacy-note-key", "旧纪事链接验收", slug="published-note",
            categories=["chronicle-qa"], tags=[],
            body="<p>旧纪事段落</p>" * 40 + '<h2 id="section-1">旧章节</h2><p>纪事正文验收</p>')
    publish("post", "Post", "posts", "legacy-album-key", "旧相册链接验收", slug="published-album",
            categories=["glimmer-qa-albums"], tags=[],
            body='<p><img src="/themes/theme-lightblog-creation/assets/covers/01.webp" alt="旧照片"></p>')

    for width in (390, 1440):
        visitor.set_viewport_size({"width": width, "height": 860})
        for path, expected, selector in [
            ("build", "/?channel=growth", ".chronicle"),
            ("build/", "/?channel=growth", ".chronicle"),
            ("build/articles", "/?channel=growth&view=articles", ".article-list"),
            ("build/archives", "/?channel=growth&view=archives", ".archive-timeline"),
            ("about/projects/opencheck", "/?channel=profile&project=opencheck", ".topbar"),
            ("showcase/opencheck.html", "/?channel=profile&project=opencheck", ".topbar"),
            ("projects", "/?channel=projects", "canvas"),
            ("projects/", "/?channel=projects", "canvas"),
            ("gallery/retired-album", "/?channel=glimmer", ".glimmer-albums"),
            ("link/", "/?channel=blog&view=links", ".flink"),
            ("shuoshuo/", "/?channel=blog&view=notes", "[data-blog-notes]"),
        ]:
            response = visitor.goto(f"{base}/{path}")
            assert response.ok, (path, response.status)
            visitor.wait_for_url(base + expected)
            expect(visitor.locator(selector).first).to_be_visible()

        options = "?preview-theme=theme-lightblog-creation"
        visitor.goto(base + "/build/post/published-note" + options + "#section-1")
        expect(visitor.locator(".post-title")).to_have_text("旧纪事链接验收")
        expect(visitor.locator(".post-body p").last).to_have_text("纪事正文验收")
        expect(visitor.get_by_role("heading", name="旧章节")).to_be_in_viewport()
        assert "entry=legacy-note-key" in visitor.url and "#section-1" in visitor.url and "preview-theme=" in visitor.url
        visitor.locator(".post-back").click()
        expect(visitor.locator(".article-list")).to_be_visible()

        visitor.goto(base + "/gallery/published-album" + options)
        expect(visitor.locator("main[data-album-view] header:visible h1")).to_have_text("旧相册链接验收")
        expect(visitor.locator("main[data-album-view] figure img")).to_have_attribute("alt", "旧照片")
        visitor.locator("main[data-album-view] header:visible a").click()
        expect(visitor.locator(".glimmer-albums")).to_be_visible()
        visitor.route("**/apis/api.content.halo.run/v1alpha1/posts?*", lambda route: route.fulfill(status=503))
        visitor.goto(base + "/build/post/published-note")
        expect(visitor.get_by_role("status")).to_contain_text("暂时无法打开旧链接")
        expect(visitor.get_by_role("link", name="打开所属栏目")).to_have_attribute("href", base + "/?channel=growth&view=articles")
        visitor.unroute("**/apis/api.content.halo.run/v1alpha1/posts?*")
        visitor.reload()
        expect(visitor.locator(".post-title")).to_have_text("旧纪事链接验收")
    print("Legacy routes: native nested URLs, published slugs, preview options, fallback and retry passed.", flush=True)
