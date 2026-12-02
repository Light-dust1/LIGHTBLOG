"""Verify the deployed Butterfly site-information card against the same measurements in Halo."""
import argparse
import re
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from playwright.sync_api import expect, sync_playwright


def measure(url, width, local):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": width, "height": 900}, reduced_motion="reduce")
        page.clock.set_fixed_time(datetime(2026, 10, 18, 4, 0, tzinfo=timezone.utc))

        def matching_dates(route):
            response = route.fetch()
            html = response.text()
            html = re.sub(r'data-publishdate="[^"]*"', 'data-publishDate="2024-10-13T16:00:00.000Z"',
                          html, count=1, flags=re.I)
            html = re.sub(r'data-lastpushdate="[^"]*"', 'data-lastPushDate="2026-10-16T02:00:00.000Z"',
                          html, count=1, flags=re.I)
            route.fulfill(response=response, body=html)

        page.route(url, matching_dates)
        page.route("**/*busuanzi*", lambda r: r.fulfill(body="", content_type="application/javascript"))
        result = page.goto(url, wait_until="domcontentloaded")
        assert result.ok, (width, local, result.status)
        card = page.locator(".card-webinfo")
        expect(card).to_be_visible()
        expect(card.locator("#runtimeshow")).to_have_text("734 天")
        expect(card.locator("#last-push-date")).to_have_text("2 天前")
        page.evaluate("document.fonts.ready")
        if local:
            expect(card.locator("[data-blog-word-count]")).to_have_text(re.compile(r"^\d+(?:\.\d+k|k)?$"))
        # Equalize data so geometry reflects layout and typography independently of the site owner.
        card.locator(".item-count").evaluate_all("""nodes=>{
          nodes[0].textContent='31';
          nodes[2].textContent='78.9k';
          nodes[3].textContent='1320';
          nodes[4].textContent='4521';
        }""")
        measured = card.evaluate("""card=>{
          const origin=card.getBoundingClientRect();
          const style=getComputedStyle(card);
          const items=[...card.querySelectorAll('.item-headline,.webinfo-item,.item-name,.item-count')];
          return [origin.width,origin.height,style.borderRadius,style.padding,...items.map(e=>{
            const r=e.getBoundingClientRect(),c=getComputedStyle(e);
            return [e.textContent.trim(),...([r.x-origin.x,r.y-origin.y,r.width,r.height].map(Math.round)),
              c.fontSize,c.color,c.lineHeight];
          })];
        }""")
        browser.close()
        return measured


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    for width in (390, 800, 1440):
        with ThreadPoolExecutor(2) as pool:
            reference = pool.submit(measure, args.reference, width, False)
            local = pool.submit(measure, args.local, width, True)
            original, actual = reference.result(), local.result()
        assert original == actual, (width, [(i, a, b) for i, (a, b) in enumerate(zip(original, actual)) if a != b])
        print(width, "six rows, dates and card layout matched", flush=True)
