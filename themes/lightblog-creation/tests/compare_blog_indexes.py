"""Compare the public Butterfly indexes and their detail routes at three viewport widths."""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import urljoin, urlsplit, urlunsplit
from playwright.sync_api import sync_playwright, expect


def visit(base, width):
    parsed = urlsplit(base)
    origin = urlunsplit((parsed.scheme, parsed.netloc, "/", "", ""))
    def route(path):
        return urljoin(origin, path) + ("?" + parsed.query if parsed.query else "")
    def metrics(locator, width=True, height=True):
        return locator.first.evaluate("""(e,[w,h])=>{
          const r=e.getBoundingClientRect(),s=getComputedStyle(e);
          return [w ? Math.round(r.width) : null,h ? Math.round(r.height) : null,
                  s.fontSize,s.lineHeight,s.padding,s.borderRadius,s.backgroundColor,s.color];
        }""", [width, height])
    values = {}
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 600)
        for name in ["archives", "categories", "tags"]:
            assert page.goto(route(name + ("/" if not parsed.query else "")), wait_until="domcontentloaded").ok
            main = page.locator("#content-inner")
            main.wait_for()
            page.evaluate("document.fonts.ready")
            values[name + " layout"] = metrics(main, height=False)
            if name == "archives":
                for selector in ["#archive", ".article-sort-title", ".article-sort-item.year", ".article-sort-item-time"]:
                    values[selector] = metrics(page.locator(selector), width=selector != ".article-sort-item-time", height=selector != "#archive")
                values["calendar"] = page.locator(".article-sort-item-time i").first.get_attribute("class")
                continue
            values[name + " title"] = metrics(page.locator(".page-title"))
            if name == "categories":
                pick = page.locator(".category-list-link").first
                values["category row"] = metrics(page.locator(".category-list-item"), height=False)
                values["category count"] = metrics(page.locator(".category-list-count"), width=False)
            else:
                pick = page.locator(".tag-cloud-list a").first
                cloud = page.locator(".tag-cloud-list")
                values["cloud"] = metrics(cloud, height=False)
                assert pick.evaluate("e=>e.style.fontSize && e.style.backgroundColor")
            pick.click()
            listing = page.locator("#category" if name == "categories" else "#tag")
            expect(listing.locator(".article-sort-title")).to_contain_text(" - ")
            values[name + " detail"] = metrics(listing, height=False)
            values[name + " detail heading"] = metrics(listing.locator(".article-sort-title"))
            if width < 600:
                page.locator("#toggle-menu").click()
                expect(page.locator("#sidebar-menus")).to_be_visible()
                menu = page.locator("#sidebar-menus").get_by_text("Archives", exact=True)
                menu.click()
                expect(page.locator("#archive")).to_be_visible()
        browser.close()
    return values


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("local")
    p.add_argument("reference")
    args = p.parse_args()
    failures = []
    for width in [390, 800, 1440]:
        with ThreadPoolExecutor(2) as pool:
            runs = [pool.submit(visit, url, width) for url in [args.local, args.reference]]
            local, remote = [run.result() for run in runs]
        diffs = {k: (local[k], v) for k, v in remote.items() if local[k] != v}
        print(json.dumps({"width": width, "differences": diffs}, ensure_ascii=False), flush=True)
        if diffs: failures.append(width)
    assert not failures, failures
