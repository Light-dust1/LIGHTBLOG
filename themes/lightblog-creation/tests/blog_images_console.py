"""Verify browser image requests against published Butterfly content."""
from urllib.parse import urlsplit

from playwright.sync_api import expect


def verify_blog_images(visitor, base, publish):
    browser = visitor.context.browser
    assets = "/themes/theme-lightblog-creation/assets"
    near = assets + "/covers/01.webp?image-case=near"
    far = assets + "/covers/02.webp?image-case=far"
    cover = assets + "/covers/03.webp?image-case=cover"
    fallback = assets + "/butterfly/404.jpg"
    slug = "blog-image-qa"
    publish("post", "Post", "posts", slug, "博客图片加载验收", cover=cover,
            body=f'<h2>上方图片</h2><img alt="首屏照片" width="160" height="120" src="{near}">'
                 f'<p style="min-height:3400px">图片之间的正文</p>'
                 f'<img alt="远处照片" width="160" height="120" src="{far}"><p>文章结尾</p>')
    url = base + "/archives/" + slug
    for width in (390, 800, 1440):
        page = browser.new_page(viewport={"width": width, "height": 860})
        try:
            requested = set()
            page.on("request", lambda request: requested.add(request.url))
            response = page.goto(url, wait_until="load")
            assert response and response.ok
            assert f'data-lazy-src="{far}"' in response.text()
            low = page.get_by_role("img", name="远处照片", exact=True)
            expect(low).not_to_be_in_viewport()
            expect(low).to_have_attribute("src", "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
            assert base + far not in requested, requested
            high = page.get_by_role("img", name="首屏照片", exact=True)
            high.scroll_into_view_if_needed()
            expect(high).to_have_attribute("data-ll-status", "loaded")
            assert base + near in requested and base + far not in requested
            cdp = page.context.new_cdp_session(page)
            network = {"offline": False, "downloadThroughput": -1, "uploadThroughput": -1}
            try:
                cdp.send("Network.emulateNetworkConditions", {**network, "latency": 5000})
                with page.expect_request(base + far):
                    low.scroll_into_view_if_needed()
                expect(low).to_have_attribute("data-ll-status", "loading")
                with page.expect_event("requestfailed", predicate=lambda req: req.url == base + far) as aborted:
                    page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
                assert aborted.value.failure == "net::ERR_ABORTED"
                expect(low).not_to_have_attribute("data-ll-status", "loading")
                assert low.get_attribute("src").startswith("data:image/gif;")
            finally:
                cdp.send("Network.emulateNetworkConditions", {**network, "latency": 0})
                cdp.detach()
            with page.expect_request(base + far):
                low.scroll_into_view_if_needed()
            expect(low).to_have_attribute("data-ll-status", "loaded")
            assert low.evaluate("image => image.naturalWidth > 1")
            low.click()
            expect(page.locator(".medium-zoom-image--opened")).to_be_visible()
            page.keyboard.press("Escape")

            page.route(base + cover, lambda route: route.fulfill(status=404))
            assert page.goto(base + "/?channel=blog").ok
            thumb = page.locator(f'#recent-posts img[data-lazy-src="{cover}"]')
            expect(thumb).to_have_attribute("data-lazy-src", cover)
            thumb.scroll_into_view_if_needed()
            expected = thumb.get_attribute("data-error-cover")
            assert urlsplit(expected).path == fallback
            expect(thumb).to_have_attribute("src", expected)
        finally:
            page.close()

    context = browser.new_context(java_script_enabled=False)
    try:
        page = context.new_page()
        assert page.goto(url).ok
        deferred = page.locator('#article-container img[data-blog-deferred]').last
        expect(deferred).to_be_hidden()
        original = page.locator('#article-container noscript img').last
        expect(original).to_have_attribute("src", far)
        expect(original).to_be_visible()
    finally:
        context.close()
    print("Blog images: offscreen requests, viewport loading and retry, zoom, cover fallback and no-script rendering passed.",
          flush=True)
