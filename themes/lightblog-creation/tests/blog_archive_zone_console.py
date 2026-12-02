"""Publish calendar-boundary fixtures and check the blog while Halo runs in UTC."""
from playwright.sync_api import expect


def verify_blog_archive_zone(console, visitor, base):
    api = console.context.request
    content = base + "/apis/content.halo.run/v1alpha1/"
    posts = base + "/apis/api.console.halo.run/v1alpha1/posts"
    settings = base + "/apis/console.api.halo.run/v1alpha1/systemconfigs/post"
    original = api.get(settings).json()
    assert api.put(settings, data={**original, "archivePageSize": 2}).ok
    key = "calendar-zone-qa"
    for kind in ("Tag", "Category"):
        spec = {"displayName": "日期核验", "slug": key, **({"priority": 0} if kind == "Category" else {})}
        term = {"apiVersion": "content.halo.run/v1alpha1", "kind": kind,
                "metadata": {"name": key}, "spec": spec}
        response = api.post(content + ("tags" if kind == "Tag" else "categories"), data=term)
        assert response.ok, response.text()

    entries = {
        "previous": "2024-12-31T15:59:59Z",
        "midnight": "2024-12-31T16:00:00Z",
        "middle": "2024-12-31T20:00:00Z",
        "latest": "2024-12-31T23:59:59Z",
        "february": "2025-01-31T16:00:00Z",
    }
    for slug, instant in entries.items():
        name = f"{key}-{slug}"
        spec = {"title": name, "slug": name, "deleted": False, "publish": False, "publishTime": instant,
                "allowComment": False, "visible": "PUBLIC", "pinned": True, "priority": 1,
                "categories": [key], "tags": [key], "htmlMetas": [], "excerpt": {"autoGenerate": True, "raw": ""}}
        record = {"apiVersion": "content.halo.run/v1alpha1", "kind": "Post", "metadata": {"name": name}, "spec": spec}
        response = api.post(posts, data={"post": record, "content": {"raw": "<p>日期核验</p>",
                                                                     "content": "<p>日期核验</p>", "rawType": "HTML"}})
        assert response.ok, response.text()
        response = api.put(f"{posts}/{name}/publish")
        assert response.ok, response.text()

    def check_time(time):
        expect(time).to_have_text("2025-01-01")
        expect(time).to_have_attribute("title", "发表于 2025-01-01 00:00:00")
        expect(time).to_have_attribute("datetime", "2024-12-31T16:00:00.000Z")

    def title(name):
        return f"{key}-{name}"

    viewport = visitor.viewport_size
    try:
        for width in (390, 1440):
            visitor.set_viewport_size({"width": width, "height": 900})
            assert visitor.goto(base + "/?channel=blog", wait_until="domcontentloaded").ok
            midnight_link = visitor.locator(f'a[href="/archives/{title("midnight")}"]')
            home = visitor.locator(".recent-post-item").filter(has=midnight_link)
            check_time(home.locator("time"))
            recent = visitor.locator(".aside-list-item").filter(has=midnight_link)
            check_time(recent.locator("time"))
            sidebar = visitor.locator(".card-archive-list-item").filter(has_text="一月 2025")
            expect(sidebar.locator(".card-archive-list-count")).to_have_text("3")
            sidebar.get_by_role("link").click()
            visitor.wait_for_url(base + "/archives/2025/01")
            timeline = visitor.locator("#archive")
            expect(timeline.locator(".article-sort-title")).to_have_text("全部文章 - 3")
            expect(timeline.locator(".article-sort-item-title")).to_have_text([title("latest"), title("middle")])
            expect(timeline.locator(".article-sort-item.year")).to_have_text("2025")
            visitor.get_by_role("link", name="下一页").click()
            visitor.wait_for_url(base + "/archives/2025/01/page/2")
            expect(timeline.locator(".article-sort-item-title")).to_have_text(title("midnight"))
            check_time(timeline.locator("time"))
            visitor.get_by_role("link", name="上一页").click()
            visitor.wait_for_url(base + "/archives/2025/01")

            for path, marker in (("/archives/2025", "#archive"), ("/categories/" + key, "#category"),
                                 ("/tags/" + key, "#tag")):
                assert visitor.goto(base + path, wait_until="domcontentloaded").ok
                first = visitor.locator(f"{marker} .article-sort-item.year").first
                expect(first).to_have_text("2025")

            assert visitor.goto(f"{base}/archives/{title('february')}", wait_until="domcontentloaded").ok
            related = visitor.locator(".relatedPosts-list a").filter(has=visitor.get_by_text(title("midnight"), exact=True))
            expect(related.locator("time")).to_have_text("2025-01-01")
            expect(related.locator("time")).to_have_attribute("datetime", "2024-12-31T16:00:00.000Z")
    finally:
        visitor.set_viewport_size(viewport)
        assert api.put(settings, data=original).ok
    print("Blog calendar: UTC runtime, Shanghai dates, January boundaries, archive pagination and related cards verified.",
          flush=True)
