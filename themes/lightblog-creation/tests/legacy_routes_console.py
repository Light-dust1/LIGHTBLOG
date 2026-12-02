"""Check published nested aliases through Halo's real single-page and public post routes."""
from urllib.parse import parse_qs, quote, urlsplit

from playwright.sync_api import expect


def verify_legacy_routes(visitor, base, publish):
    dated_slug = "旧链接验收——中文"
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
        f"blog/2025/08/28/{dated_slug}": "qa-dated-post",
        f"2025/08/28/{dated_slug}": "qa-dated-unprefixed",
        f"blog/2025/08/28/{dated_slug}/index.html": "qa-dated-index",
        f"blog/2025/08/27/{dated_slug}": "qa-dated-wrong-day",
        "blog/archives/2025/08": "qa-prefixed-archive",
        "blog/categories/index-child": "qa-prefixed-category",
        "blog/tags/index-all": "qa-prefixed-tag",
        "blog/page/2": "qa-prefixed-page-two",
    }
    for slug, name in fixtures.items():
        publish("page", "SinglePage", "singlepages", name, "旧入口", slug=slug, template="page_legacy_alias.html")

    publish("post", "Post", "posts", "legacy-note-key", "旧纪事链接验收", slug="published-note",
            categories=["chronicle-qa"], tags=[],
            body="<p>旧纪事段落</p>" * 40 + '<h2 id="section-1">旧章节</h2><p>纪事正文验收</p>')
    publish("post", "Post", "posts", "legacy-album-key", "旧相册链接验收", slug="published-album",
            categories=["glimmer-qa-albums"], tags=[],
            body='<p><img src="/themes/theme-lightblog-creation/assets/covers/01.webp" alt="旧照片"></p>')
    publish("post", "Post", "posts", "legacy-dated-key", "旧日期文章", slug=dated_slug,
            publishTime="2025-08-28T14:00:00Z", body="<p>旧片段</p>" * 55 + '<h2 id="section-1">旧文章章节</h2>')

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
            ("blog/archives/2025/08/", "/archives/2025/08", "#archive"),
            ("blog/categories/index-child/", "/categories/index-child", "#category"),
            ("blog/tags/index-all/", "/tags/index-all", "#tag"),
            ("blog/page/2/", "/page/2?channel=blog", "#recent-posts .article-title"),
            ("blog/2025/08/27/" + quote(dated_slug), "/?channel=blog", "#recent-posts"),
        ]:
            response = visitor.goto(f"{base}/{path}")
            assert response.ok, (path, response.status)
            visitor.wait_for_url(base + expected)
            expect(visitor.locator(selector).first).to_be_visible()

        options = "?preview-theme=theme-lightblog-creation"
        for path in (f"blog/2025/08/28/{dated_slug}/", f"2025/08/28/{dated_slug}/", f"blog/2025/08/28/{dated_slug}/index.html"):
            assert visitor.goto(base + "/" + quote(path) + options + "&source=old#section-1").ok
            visitor.wait_for_url(base + "/archives/" + quote(dated_slug) + options + "&source=old#section-1")
            expect(visitor.locator(".post-title")).to_have_text("旧日期文章")
            expect(visitor.locator("#section-1")).to_be_in_viewport()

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

        # These addresses have no SinglePage aliases. The HTML 404 can recover public legacy routes.
        for path, target, selector in [
            ("/gallery/unpublished-0887?source=old&channel=unrelated", "/?source=old&channel=glimmer", ".glimmer-albums"),
            ("/about/projects/retired-0887", "/?channel=profile", ".motto"),
            ("/blog/archives/2025/08/index.html", "/archives/2025/08", "#archive"),
        ]:
            recovered = visitor.goto(base + path, wait_until="commit")
            assert recovered and recovered.status == 404, (path, recovered.status if recovered else None)
            visitor.wait_for_url(base + target)
            expect(visitor.locator(selector).first).to_be_visible()
        dated = base + "/" + quote(f"2025/08/28/{dated_slug}/index.html") + options + "&source=old#section-1"
        posts_request = "**/apis/api.content.halo.run/v1alpha1/posts?*"
        visitor.route(posts_request, lambda route: route.fulfill(status=503))
        try:
            response = visitor.goto(dated, wait_until="commit")
            assert response and response.status == 404
            expect(visitor.get_by_role("status")).to_contain_text("暂时无法打开旧链接")
            expect(visitor.get_by_role("link", name="打开所属栏目")).to_have_attribute(
                "href", base + "/" + options + "&source=old&channel=blog#section-1")
        finally:
            visitor.unroute(posts_request)
        response = visitor.reload(wait_until="commit")
        assert response and response.status == 404
        visitor.wait_for_url(base + "/archives/" + quote(dated_slug) + options + "&source=old#section-1")
        expect(visitor.locator("#section-1")).to_be_in_viewport()
        for path in ("/archives/unknown-0887", "/app"):
            response = visitor.goto(base + path, wait_until="load")
            assert response and response.status == 404
            assert visitor.url == base + path
            expect(visitor.get_by_role("heading", name="404")).to_be_visible()
            expect(visitor.get_by_role("link", name="返回首页")).to_have_attribute("href", "/")
            expect(visitor.get_by_role("status")).to_be_hidden()
            script = visitor.locator('script[src*="/legacy-entry.js"]').get_attribute("src")
            versions = parse_qs(urlsplit(script).query).get("v", [])
            assert len(versions) == 1 and "?" not in versions[0], script
        api = visitor.request.get(base + "/apis/api.content.halo.run/v1alpha1/posts/unknown-0887",
                                  headers={"Accept": "application/problem+json"})
        assert api.status == 404 and "application/problem+json" in api.headers["content-type"]
    print("Legacy routes: published aliases, direct 404 recovery, fragments, preview options and retry passed.", flush=True)
