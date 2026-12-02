"""Compare equivalent Halo and Butterfly article blocks at three viewport widths."""
import argparse
import re

from playwright.sync_api import expect, sync_playwright

from blog_widgets_console import widget_fixture
from compare_article_share import article


IMAGE = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/"
         "x8AAwMCAO+ip1sAAAAASUVORK5CYII=")


def measure(browser, url, width, reference):
    page = browser.new_page(viewport={"width": width, "height": 860}, locale="zh-CN")
    document = widget_fixture(IMAGE, reference=reference, include_gallery=False)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))

    def route_article(route):
        response = route.fetch()
        body, changes = re.subn(r'(<article[^>]* id="article-container"[^>]*>)[\s\S]*?</article>',
                                lambda match: match[1] + document + "</article>", response.text(), count=1)
        assert changes == 1
        route.fulfill(response=response, body=body)

    try:
        page.route(url, route_article)
        assert page.goto(url, wait_until="domcontentloaded", timeout=30000).ok
        root = page.locator("#article-container")
        expect(root.locator(".table-wrap > table")).to_be_visible()
        expect(root.locator("details.toggle > summary.toggle-button")).to_be_visible()
        expect(root.locator(".img-alt")).to_have_text("原稿图注")
        page.evaluate("document.fonts.ready")
        assert root.locator(".table-wrap").evaluate("e => e.scrollWidth > e.clientWidth")
        assert root.locator(".table-wrap").evaluate("e => {e.scrollLeft=90;return e.scrollLeft}") > 0
        details = root.locator("details.toggle")
        expect(details.locator(".toggle-content")).to_be_hidden()
        details.locator("summary").click()
        expect(details.locator(".toggle-content")).to_be_visible()
        tabs = root.locator(".tabs")
        tabs.get_by_role("button", name="详情").click()
        expect(tabs.get_by_text("第二段内容")).to_be_visible()
        expect(tabs.get_by_text("第一段内容")).to_be_hidden()
        if not reference:
            assert not errors, errors
        return root.evaluate("""article => {
          const props = ['color','backgroundColor','fontSize','padding','borderTopWidth'];
          const dimensions = node => {
            const rect=node.getBoundingClientRect(), style=getComputedStyle(node);
            return [Math.round(rect.width),Math.round(rect.height),...props.map(prop=>style[prop])];
          };
          const selectors=['img','.img-alt','.table-wrap','summary','.toggle-content','.note','.nav-tabs','.tab-item-content.active'];
          const results=Object.fromEntries(selectors.map(selector=>[selector,dimensions(article.querySelector(selector))]));
          const table=article.querySelector('table');
          results.headerBackdrop=getComputedStyle(table.tHead || table.tBodies[0].rows[0]).backgroundColor;
          return results;
        }""")
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference_home")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        reference = article(browser, args.reference_home)
        for width in (390, 800, 1440):
            source = measure(browser, reference, width, True)
            actual = measure(browser, args.local, width, False)
            differences = {key: (source[key], actual[key]) for key in source if source[key] != actual[key]}
            assert not differences, (width, differences)
            print(f"{width}: caption, wide table, disclosure, note and tabs matched", flush=True)
