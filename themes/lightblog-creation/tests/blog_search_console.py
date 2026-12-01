"""Verify the public blog search against a disposable Halo publication index."""
from time import monotonic, sleep
from urllib.parse import urlsplit

from playwright.sync_api import expect


def verify_blog_search(console, visitor, base, publish):
    title = "星河 QuartzLattice & 光"
    slug = "public-search-qa"
    publish("post", "Post", "posts", slug, title,
            body="<p>读者可以在这个段落找到 VioletCompass 的记录。</p>")
    endpoint = base + "/apis/api.halo.run/v1alpha1/indices/-/search"

    def wait_for_index(visible):
        until = monotonic() + 30
        while monotonic() < until:
            response = visitor.request.post(endpoint, data={"keyword": "QuartzLattice",
                                            "includeTypes": ["post.content.halo.run"]})
            assert response.ok, response.status
            if any(hit["metadataName"] == slug for hit in response.json()["hits"]) == visible:
                return
            sleep(0.25)
        raise AssertionError(f"Public index did not reflect publication state {visible}")

    wait_for_index(True)
    visitor.goto(base + "/?channel=blog")
    visitor.locator("#search-button > .search").click()
    field = visitor.locator(".DocSearch-Input")
    expect(field).to_be_focused()
    visitor.route("**/indices/-/search*", lambda route: route.fulfill(status=503))
    field.fill("unavailable")
    expect(visitor.locator(".DocSearch-ErrorScreen")).to_be_visible()
    expect(visitor.locator(".DocSearch-NoResults")).not_to_be_visible()
    visitor.unroute("**/indices/-/search*")
    field.fill("QuartzLattice")
    hit = visitor.locator(".DocSearch-Hit a").filter(has_text="QuartzLattice").first
    expect(hit.locator("mark").first).to_have_text("QuartzLattice")
    expect(visitor.locator(".DocSearch-ErrorScreen")).to_have_count(0)
    expect(hit).to_contain_text(title)
    field.fill("VioletCompass")
    expect(hit.locator("mark").first).to_have_text("VioletCompass")
    expect(hit).to_contain_text("光")
    assert urlsplit(hit.get_attribute("href")).netloc == urlsplit(base).netloc
    field.press("ArrowDown")
    field.press("Enter")
    expect(visitor.locator("h1.post-title")).to_have_text(title)
    visitor.locator("#docsearch .DocSearch-Button").wait_for(state="attached")
    visitor.locator("#search-button > .search").press("Enter")
    expect(field).to_be_focused()
    expect(visitor.locator(".DocSearch-Hit").first).to_contain_text("QuartzLattice")
    visitor.keyboard.press("Escape")
    r = console.context.request.put(base + "/apis/api.console.halo.run/v1alpha1/posts/" + slug + "/unpublish")
    assert r.ok, r.text()
    wait_for_index(False)
    visitor.goto(base + "/?channel=blog")
    visitor.locator("#search-button > .search").click()
    field.fill("QuartzLattice")
    expect(visitor.locator(".DocSearch-NoResults")).to_be_visible()
    expect(visitor.locator(".DocSearch-Hit")).to_have_count(0)
    print("Blog search: public title, body snippet, highlighting, keyboard navigation, history and withdrawal verified.", flush=True)
