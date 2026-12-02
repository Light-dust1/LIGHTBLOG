"""Compare the live Link page's article layout with Butterfly in the Halo theme."""
import argparse

from playwright.sync_api import expect, sync_playwright


def measure(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 860})
    try:
        assert page.goto(url, wait_until="load", timeout=35000).ok, url
        expect(page.locator(".flink h2")).to_have_text(["本站信息", "申请方法", "小伙伴们"])
        page.evaluate("async () => { await window.blogCodeReady; }")
        expect(page.locator(".flink-desc > pre > code.hljs")).to_have_count(2)
        expect(page.locator(".flink-desc figure.highlight")).to_have_count(0)
        page.evaluate("document.fonts.ready")
        return page.locator("#page").evaluate("""root => {
          const origin = root.getBoundingClientRect();
          return [...root.querySelectorAll('.page-title,.flink h2,.flink pre,.flink pre code,.flink-list')].map(node => {
            const r = node.getBoundingClientRect(), css = getComputedStyle(node);
            return [node.tagName, css.padding, css.fontSize, css.color, css.backgroundColor,
              ...[r.x-origin.x, r.y-origin.y, r.width, r.height].map(Math.round)];
          });
        }""")
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        for width in (1440, 800, 390):
            reference = measure(browser, args.reference, width)
            actual = measure(browser, args.local, width)
            assert reference == actual, (width, [(i, x, y) for i, (x, y) in enumerate(zip(reference, actual)) if x != y])
            print(width, "Link headings, YAML blocks, and list geometry matched", flush=True)
