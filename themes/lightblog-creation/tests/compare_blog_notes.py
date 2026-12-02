"""Compare the Butterfly Moments layout using the same dated posts in both sites."""
import argparse
import json
import re

from playwright.sync_api import expect, sync_playwright


def measure(browser, url, width, reference):
    page = browser.new_page(viewport={"width": width, "height": 860}, timezone_id="UTC")
    try:
        if reference:
            def same_posts(route):
                response = route.fetch()
                posts = [{"date": f"2022-03-{i:02}T08:00:00Z", "content": f"<p>说说验收 {i}</p>"}
                         for i in range(1, 10)]
                html, count = re.subn(r'(<script[^>]*id="shuoshuo-data"[^>]*>).*?(</script>)',
                                      lambda match: match[1] + json.dumps(posts) + match[2], response.text(),
                                      flags=re.S, count=1)
                assert count == 1, url
                route.fulfill(response=response, body=html)

            page.route(url, same_posts)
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


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local", help="Halo blog notes fixture URL on its second page")
    parser.add_argument("reference")
    args = parser.parse_args()
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        for width in (1440, 800, 390):
            reference = measure(browser, args.reference, width, True)
            actual = measure(browser, args.local, width, False)
            assert reference == actual, (width, [(x, y) for x, y in zip(reference, actual) if x != y])
            print(width, "Moments card, date, and pagination geometry matched", flush=True)
