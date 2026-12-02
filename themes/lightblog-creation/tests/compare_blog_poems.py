"""Compare both published poem blocks and the fonts actually used by Chromium."""
import argparse
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def measure(browser, url, width, dark):
    page = browser.new_page(viewport={"width": width, "height": 900}, locale="zh-CN", reduced_motion="reduce")
    font_status = []

    def record_font(response):
        if urlsplit(response.url).path.endswith("/Poem.ttf"):
            font_status.append(response.status)

    page.on("response", record_font)
    try:
        response = page.goto(url, wait_until="domcontentloaded", timeout=20000)
        assert response.ok, (url, response.status)
        page.evaluate("mode => document.documentElement.dataset.theme = mode", "dark" if dark else "light")
        poems = page.locator("#article-container .poem")
        expect(poems).to_have_count(2)
        for poem in poems.all():
            poem.scroll_into_view_if_needed()
            expect(poem).to_be_visible()
        page.evaluate("document.fonts.ready")
        layout = poems.evaluate_all(r"""nodes => nodes.map(poem => {
          const properties = ['color','fontFamily','fontSize','fontWeight','lineHeight','textAlign',
                              'marginTop','marginBottom','padding','backgroundColor'];
          const origin = poem.getBoundingClientRect();
          return [poem, ...poem.querySelectorAll('p,.poem-title,.poem-author')].map(node => {
            const r = node.getBoundingClientRect(), css = getComputedStyle(node);
            const box = [r.x-origin.x,r.y-origin.y,r.width,r.height].map(value => Math.round(value * 100) / 100);
            return [node.className, node.textContent.trim().replace(/\s+/g, ' '), box,
                    ...properties.map(property => css[property])];
          });
        })""")
        protocol = page.context.new_cdp_session(page)
        protocol.send("DOM.enable")
        protocol.send("CSS.enable")
        root = protocol.send("DOM.getDocument")["root"]["nodeId"]
        nodes = protocol.send("DOM.querySelectorAll", {
            "nodeId": root, "selector": "#article-container .poem :is(p,.poem-title,.poem-author)",
        })["nodeIds"]
        glyphs = [protocol.send("CSS.getPlatformFontsForNode", {"nodeId": node})["fonts"] for node in nodes]
        assert len(glyphs) == sum(len(block) - 1 for block in layout) and all(glyphs)
        return layout, glyphs, font_status
    finally:
        page.close()


def compare_poems(browser, local, reference):
    for width in (390, 800, 1440):
        for dark in (False, True):
            expected, fonts, reference_status = measure(browser, reference, width, dark)
            actual, local_fonts, local_status = measure(browser, local, width, dark)
            mode = "dark" if dark else "light"
            assert expected == actual, (width, mode, "poem text or layout differs")
            assert fonts == local_fonts, (width, mode, fonts, local_fonts)
            families = sorted({font["familyName"] for row in fonts for font in row})
            print(f"{width}px {mode}: both poems matched, fonts {', '.join(families)}. "
                  f"Poem.ttf responses: reference {reference_status}, Halo {local_status}.", flush=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        compare_poems(browser, args.local, args.reference)
        browser.close()
