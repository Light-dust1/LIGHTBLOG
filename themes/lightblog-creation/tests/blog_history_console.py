"""Verify that browser history restores the reading position of a published article."""

from playwright.sync_api import expect


def settled(page):
    page.locator("#content-inner").wait_for()
    page.evaluate("""async () => {
      const entrance = document.querySelector('#content-inner').getAnimations()
        .find(animation => animation.animationName === 'bottom-top');
      await Promise.allSettled([document.fonts.ready, entrance?.finished]);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }""")


def position(target):
    return target.evaluate("node => [Math.round(scrollY), Math.round(node.getBoundingClientRect().top)]")


def verify_history_roundtrip(page, listing, selector):
    assert page.goto(listing, wait_until="domcontentloaded").ok
    settled(page)
    link = page.locator(selector)
    expect(link).to_have_count(1)
    link.evaluate("""node => window.scrollTo({
      top: scrollY + node.getBoundingClientRect().top - 180, behavior: 'instant'
    })""")
    box = link.bounding_box()
    assert box and 100 <= box["y"] < page.viewport_size["height"] - box["height"], box
    x = box["x"] + min(box["width"] / 2, 110)
    y = box["y"] + box["height"] / 2
    if page.viewport_size["width"] == 390:
        page.touchscreen.tap(x, y)
    else:
        page.mouse.click(x, y)
    article = page.locator("#article-container")
    expect(article).to_be_visible()
    settled(page)
    address = page.url

    for offset in (210, 430):
        article.evaluate("""(node, offset) => window.scrollTo({
          top: scrollY + node.getBoundingClientRect().top + offset, behavior: 'instant'
        })""", offset)
        before = position(article)
        assert abs(before[1] + offset) <= 1, before
        page.go_back(wait_until="domcontentloaded")
        settled(page)
        assert page.url == listing, (page.url, listing)
        page.go_forward(wait_until="domcontentloaded")
        settled(page)
        assert page.url == address, (page.url, address)
        after = position(article)
        assert all(abs(first - second) <= 1 for first, second in zip(before, after)), (listing, address, before, after)


def verify_blog_history(browser, base):
    article = '[href$="/archives/blog-toc-qa"]'
    for width in (390, 800, 1440):
        page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width == 390)
        try:
            verify_history_roundtrip(page, base + "/archives", "#archive .article-sort-item-title" + article)
            verify_history_roundtrip(page, base + "/?channel=blog", "#recent-posts .article-title" + article)
            verify_history_roundtrip(page, base + "/tags/index-all",
                                     '#tag .article-sort-item-title[href$="/archives/index-test-6"]')
        finally:
            page.close()
    print("Blog article history: two successive reading positions restored from archives, the blog index and tag pages at three widths.", flush=True)
