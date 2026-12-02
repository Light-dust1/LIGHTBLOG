"""Compare the Butterfly Moments layout using the same dated posts in both sites."""
import argparse
import json
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from playwright.sync_api import expect, sync_playwright


def use_fixture(page, url, posts):
    def same_posts(route):
        response = route.fetch()
        html, count = re.subn(r'(<script[^>]*id="shuoshuo-data"[^>]*>).*?(</script>)',
                              lambda match: match[1] + json.dumps(posts) + match[2], response.text(),
                              flags=re.S, count=1)
        assert count == 1, url
        route.fulfill(response=response, body=html)

    page.route(url, same_posts)


def measure(browser, url, width, reference):
    page = browser.new_page(viewport={"width": width, "height": 860}, timezone_id="UTC")
    try:
        if reference:
            use_fixture(page, url, [{"date": f"2022-03-{i:02}T08:00:00Z", "content": f"<p>说说验收 {i}</p>"}
                                    for i in range(1, 10)])
        assert page.goto(url, wait_until="load", timeout=35000).ok, url
        if reference:
            page.locator(".shuoshuo-navigation button").last.click()
        expect(page.locator(".shuoshuo-content")).to_have_text(["说说验收 1"])
        expect(page.locator(".shuoshuo-date")).to_have_text("2022-03-01")
        expect(page.locator(".shuoshuo-page-info")).to_have_text("第 2 页 / 共 2 页")
        page.evaluate("document.fonts.ready")
        return page.locator("#page").evaluate("""root => {
          root.querySelector('.shuoshuo-author').textContent = '访客作者';
          const origin = root.getBoundingClientRect();
          const selectors = '.page-title,.shuoshuo-item,.shuoshuo-item-header,.shuoshuo-avatar,.shuoshuo-info,' +
            '.shuoshuo-content,.shuoshuo-navigation,.shuoshuo-page-info,.shuoshuo-page-input';
          return [...root.querySelectorAll(selectors)].map(node => {
            const r = node.getBoundingClientRect(), css = getComputedStyle(node);
            return [node.classList[0], css.padding, css.fontSize, css.color, css.backgroundColor,
              ...[r.x-origin.x, r.y-origin.y, r.width, r.height].map(Math.round)];
          });
        }""")
    finally:
        page.close()


def measure_comment_control(browser, url, width, reference):
    page = browser.new_page(viewport={"width": width, "height": 860})
    try:
        if reference:
            posts = [{"date": f"2026-01-0{i}T00:00:00Z", "content": f"<p>说说 {i}</p>", "key": f"qa-note-{i}"}
                     for i in (1, 2)]
            posts.append({"date": "2026-01-03T00:00:00Z", "content": "<p>关闭评论</p>"})
            use_fixture(page, url, posts)
        else:
            address = urlsplit(url)
            query = [(name, value) for name, value in parse_qsl(address.query) if name not in ("notePage", "noteStep")]
            url = urlunsplit(address._replace(query=urlencode(query), fragment=""))
        assert page.goto(url, wait_until="domcontentloaded", timeout=25000).ok
        page.evaluate("document.fonts.ready")
        expect(page.locator("#post-comment")).to_have_count(0)
        button = page.locator(".shuoshuo-comment-btn").first if reference else page.locator('[data-note-name="blog-note-8"]')
        style = button.evaluate("""el => {
          const css = getComputedStyle(el), rect = el.getBoundingClientRect();
          return [Math.round(rect.width), Math.round(rect.height), css.padding, css.color];
        }""")
        button.click()
        thread = page.locator(".shuoshuo-comment:not(.no-comment)")
        expect(thread).to_have_count(1)
        expect(thread.locator("#post-comment")).to_be_attached()
        expect(page.locator("#to_comment")).to_have_attribute("href", "#post-comment")
        if reference:
            expect(thread).to_have_attribute("data-key", "qa-note-2")
        else:
            expect(thread.locator("[data-blog-comment]")).to_have_attribute("data-comment-name", "blog-note-8")
            expect(thread.locator(".wl-card-item")).to_contain_text("说说评论 8")
        return style
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local", help="Halo blog notes fixture URL on its second page")
    parser.add_argument("reference")
    parser.add_argument("--comment-threads", action="store_true", help="also check inline controls with the blog-pages fixture")
    args = parser.parse_args()
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        for width in (1440, 800, 390):
            reference = measure(browser, args.reference, width, True)
            actual = measure(browser, args.local, width, False)
            assert reference == actual, (width, [(x, y) for x, y in zip(reference, actual) if x != y])
            print(width, "Moments card, date, and pagination geometry matched", flush=True)
            if args.comment_threads:
                reference_control = measure_comment_control(browser, args.reference, width, True)
                local_control = measure_comment_control(browser, args.local, width, False)
                assert reference_control == local_control, (width, reference_control, local_control)
                print(width, "Moments comment control styling and thread opening matched", flush=True)
