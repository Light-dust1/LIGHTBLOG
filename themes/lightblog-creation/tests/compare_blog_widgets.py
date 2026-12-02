"""Compare equivalent Halo and Butterfly article blocks at three viewport widths."""
import argparse
import re

from playwright.sync_api import expect, sync_playwright

from blog_widgets_console import tag_plugin_fixture, verify_carousel, widget_fixture
from compare_article_share import article


IMAGE = ("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/"
         "x8AAwMCAO+ip1sAAAAASUVORK5CYII=")


def measure(browser, url, width, reference, tag_plugins=False, dark=False):
    page = browser.new_page(viewport={"width": width, "height": 860}, locale="zh-CN")
    document = widget_fixture(IMAGE, reference=reference, include_gallery=False)
    if tag_plugins:
        document += tag_plugin_fixture(IMAGE, reference=reference)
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
        if dark:
            page.evaluate("document.documentElement.dataset.theme = 'dark'")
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
        if tag_plugins:
            verify_carousel(page, root.locator(".carousel"))
        if not reference:
            assert not errors, errors
        return root.evaluate("""(article, tagPlugins) => {
          const props = ['color','backgroundColor','fontSize','padding','borderTopWidth'];
          const dimensions = (node, styleProps = props) => {
            const rect=node.getBoundingClientRect(), style=getComputedStyle(node);
            return [Math.round(rect.width),Math.round(rect.height),...styleProps.map(prop=>style[prop])];
          };
          const selectors=['img','.img-alt','.table-wrap','summary','.toggle-content','.note','.nav-tabs','.tab-item-content.active'];
          const results=Object.fromEntries(selectors.map(selector=>[selector,dimensions(article.querySelector(selector))]));
          if (tagPlugins) {
            for (const selector of ['.p.red','.hl-label.blue','.tip.info',
                                    '.timeline .item-circle','.progress-bar','.carousel']) {
              results[selector] = dimensions(article.querySelector(selector));
            }
            const checkbox = article.querySelector('.checkbox input');
            results.checkbox = [dimensions(checkbox, ['backgroundColor', 'borderTopColor', 'borderTopWidth', 'appearance']),
                ...['::before', '::after'].map(part => {
                  const css = getComputedStyle(checkbox, part);
                  return [css.width, css.height, css.backgroundColor, css.transform];
                })];
          }
          const table=article.querySelector('table');
          results.headerBackdrop=getComputedStyle(table.tHead || table.tBodies[0].rows[0]).backgroundColor;
          return results;
        }""", tag_plugins)
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference_home")
    parser.add_argument("--tag-plugin-reference", help="Reference article that loads the 3D carousel script")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        reference = args.tag_plugin_reference or article(browser, args.reference_home)
        tag_plugins = bool(args.tag_plugin_reference)
        for dark in ((False, True) if tag_plugins else (False,)):
            for width in (390, 800, 1440):
                source = measure(browser, reference, width, True, tag_plugins, dark)
                actual = measure(browser, args.local, width, False, tag_plugins, dark)
                differences = {key: (source[key], actual[key]) for key in source if source[key] != actual[key]}
                mode = "dark" if dark else "light"
                assert not differences, (width, mode, differences)
                print(f"{width} {mode}: article blocks and requested tag components matched", flush=True)
