"""Compare the summer shelf and exercise its album link against a running installation."""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor

from playwright.sync_api import expect, sync_playwright

from compare_home import MEASURE


def measure(url, width):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        try:
            page = browser.new_page(viewport={"width": width, "height": 860})
            page.goto(url, wait_until="domcontentloaded")
            cards = page.locator(".glimmer-polaroid")
            expect(cards.first).to_be_visible()
            page.evaluate("document.fonts.ready")
            result = {}
            for selector in [".glimmer-page-hero", ".glimmer-page-hero h1",
                             ".glimmer-page-subtitle", ".glimmer-section-head"]:
                result[selector] = page.locator(selector).first.evaluate(MEASURE)
            result["first_two_covers"] = [card.evaluate(MEASURE) for card in cards.all()[:2]]
            cards.first.click()
            expect(page.get_by_role("heading", level=1).first).to_be_visible()
            back = page.get_by_role("link", name="浮光集", exact=True).last
            expect(back).to_be_visible()
            back.click()
            expect(page.locator(".glimmer-section-head").first).to_be_visible()
            return result
        finally:
            browser.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    passed = True
    for width in (390, 1440):
        with ThreadPoolExecutor(max_workers=2) as pool:
            runs = [pool.submit(measure, url, width) for url in [args.local, args.reference]]
            local, reference = [run.result() for run in runs]
        diff = {key: [local[key], reference[key]] for key in reference if local[key] != reference[key]}
        print(json.dumps({"width": width, "differences": diff}, ensure_ascii=False), flush=True)
        passed = passed and not diff
    return int(not passed)


if __name__ == "__main__":
    raise SystemExit(main())
