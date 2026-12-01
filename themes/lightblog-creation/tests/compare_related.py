"""Measure the published article recommendation grid and title/summary hover transitions."""
import argparse
from urllib.parse import urljoin
from playwright.sync_api import expect, sync_playwright


def measure(page, width):
    page.set_viewport_size({"width": width, "height": 860})
    header = page.locator(".relatedPosts .headline")
    card = page.locator(".relatedPosts-list a:has(.info-2)").first
    card.scroll_into_view_if_needed()
    page.mouse.move(0, 0)
    expect(card.locator(".info-1")).to_have_css("opacity", "1")
    expect(card.locator(".info-2")).to_have_css("opacity", "0")
    observed = card.evaluate("""e=>{
      const s=getComputedStyle(e), r=e.getBoundingClientRect(), info=getComputedStyle(e.querySelector('.info-1'));
      return [Math.round(r.width),Math.round(r.height),s.margin,s.borderRadius,info.padding,s.backgroundColor];
    }""")
    if width >= 800:
        card.hover()
        expect(card.locator(".info-1")).to_have_css("opacity", "0")
        expect(card.locator(".info-2")).to_have_css("opacity", "1")
    return [header.inner_text(), *observed]


def compare(local, reference):
    remote = local.context.browser.new_page()
    assert remote.goto(reference, wait_until="domcontentloaded").ok
    article = urljoin(reference, remote.locator(".recent-post-item .article-title").first.get_attribute("href"))
    assert remote.goto(article, wait_until="domcontentloaded").ok
    for width in (390, 720, 1440):
        expected, observed = measure(remote, width), measure(local, width)
        assert observed == expected, (width, observed, expected)
        print(f"{width}px related card: {observed}", flush=True)
    remote.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("article")
    parser.add_argument("reference")
    args = parser.parse_args()
    with sync_playwright() as pw:
        browser = pw.chromium.launch(channel="msedge")
        local = browser.new_page()
        assert local.goto(args.article).ok
        compare(local, args.reference)
        browser.close()
