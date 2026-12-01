"""Compare the live Glimmer shelf and album layout with the same browser at three widths."""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import expect, sync_playwright
from compare_home import MEASURE


def visit(url, width):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 600)
        page.goto(url, wait_until="domcontentloaded")
        card = page.locator(".glimmer-polaroid").first
        card.wait_for()
        page.evaluate("document.fonts.ready")
        def box(locator):
            return locator.evaluate("""e=>{
                const s=getComputedStyle(e);
                return [e.offsetWidth,e.offsetHeight,s.fontSize,s.lineHeight,s.borderRadius,s.padding];
            }""")
        layout = {s: box(page.locator(s).first) for s in (
            ".glimmer-page-hero", ".glimmer-page-hero h1", ".glimmer-page-subtitle",
            ".glimmer-section-head", ".glimmer-polaroid", ".glimmer-polaroid img")}
        for selector in (".glimmer-page-hero", ".glimmer-page-hero h1", ".glimmer-page-subtitle", ".glimmer-section-head"):
            layout[selector + " bounds"] = page.locator(selector).first.evaluate(MEASURE)
        layout["first_two_covers"] = [c.evaluate(MEASURE) for c in page.locator(".glimmer-polaroid").all()[:2]]
        video = page.locator(".summer-ocean-video")
        layout["ocean"] = video.evaluate("v=>[v.muted,v.autoplay,v.loop,v.playsInline,v.preload,...[...v.children].map(s=>s.type)]")
        if width >= 600:
            card.hover()
            expect(card).to_have_css("transform", "matrix(1, 0, 0, 1, 0, -6)")
        card.focus()
        page.keyboard.press("Enter")
        photos = page.locator("figure:has(figcaption) img")
        photos.first.wait_for()
        # Both versions reuse the album detail component. Text and photo proportions depend on content.
        cover = page.locator("header img[fetchpriority=high]")
        layout["album cover"] = box(cover)
        layout["album frame style"] = photos.first.evaluate("""e=>{
            const fig=e.closest('figure'), s=getComputedStyle(fig);
            return [fig.offsetWidth, s.borderRadius, s.padding, getComputedStyle(fig.parentElement).columnCount]
        }""")
        layout["caption"] = box(page.locator("figcaption").first)
        assert photos.first.get_attribute("loading") == "eager"
        page.locator("header").get_by_role("link", name="浮光集", exact=True).last.click()
        expect(card).to_be_visible()
        browser.close()
        return layout


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    failed = []
    for width in (390, 800, 1440):
        with ThreadPoolExecutor(2) as pool:
            runs = [pool.submit(visit, url, width) for url in (args.local, args.reference)]
            local, reference = [run.result() for run in runs]
        diff = {k: (local[k], v) for k, v in reference.items() if local[k] != v}
        print(json.dumps({"width": width, "differences": diff}, ensure_ascii=False), flush=True)
        if diff: failed.append(width)
    assert not failed, failed
