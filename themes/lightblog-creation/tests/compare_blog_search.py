"""Compare Butterfly's rendered search UI with a compatibility-corrected reference document."""
import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright


def measure(page, selectors):
    return page.evaluate("""selectors => Object.fromEntries(selectors.map(selector => {
      const el = document.querySelector(selector);
      const {x, y, width, height} = el.getBoundingClientRect();
      const css = getComputedStyle(el);
      return [selector, [x, y, width, height].map(Math.round).concat(
        css.display, css.fontSize, css.color, css.backgroundColor, css.padding)];
    }))""", selectors)


def visit(url, width, reference_document=None):
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": width, "height": 850}, locale="zh-CN")
        query = "ReferenceFixture"
        if reference_document:
            page.route(url, lambda route: route.fulfill(content_type="text/html", body=reference_document))
            # Match the two adapters' fixture data without submitting queries to the hosted index.
            def indexed(route):
                requests = (route.request.post_data_json or {}).get("requests", [])
                hierarchy = {"lvl0": "文章", "lvl1": query}
                display = {"hierarchy": {"lvl0": {"value": "文章"}, "lvl1": {"value": f"<mark>{query}</mark>"}}}
                hits = [{"hierarchy": hierarchy, "objectID": "fixture", "type": "lvl1", "url": "/fixture",
                         "_snippetResult": display, "_highlightResult": display}] if query in route.request.post_data else []
                route.fulfill(json={"results": [
                    {"index": r["indexName"], "hits": hits, "nbHits": len(hits)} for r in requests
                ]})
            page.route(re.compile(r"https://[^/]+\.(algolia\.net|algolianet\.com)/.*"), indexed)
        else:
            def indexed(route):
                if route.request.post_data_json["keyword"] == query:
                    hit = {"title": f"\ue000{query}\ue001", "id": "fixture", "permalink": "/fixture",
                           "type": "post.content.halo.run"}
                    route.fulfill(json={"hits": [hit], "total": 1})
                else:
                    route.continue_()
            page.route("**/indices/-/search*", indexed)
        page.goto(url, wait_until="domcontentloaded")
        trigger = page.locator("#search-button > .search")
        expect(page.locator("#docsearch .DocSearch-Button")).to_be_attached(timeout=30000)
        trigger.click()
        field = page.locator(".DocSearch-Input")
        expect(field).to_be_focused()
        expect(field).to_have_attribute("placeholder", "搜索文章")
        panel = page.locator(".DocSearch-Modal")
        expect(panel).to_be_visible()
        page.evaluate("document.fonts.ready")
        values = measure(page, ["#search-button > .search", ".DocSearch-Modal", ".DocSearch-Form",
                                ".DocSearch-Input", ".DocSearch-SearchBar", ".DocSearch-Footer"])
        values["initial text"] = panel.inner_text()
        field.fill(query)
        expect(panel.locator(".DocSearch-Hit mark")).to_have_text(query)
        values.update(measure(page, [".DocSearch-Hit", ".DocSearch-Hit mark"]))
        values["result text"] = panel.locator(".DocSearch-Hit").inner_text()
        field.fill("qzxwvkblgnomatches")
        expect(panel.locator(".DocSearch-NoResults")).to_be_visible()
        values.update(measure(page, [".DocSearch-NoResults", ".DocSearch-Clear"]))
        page.locator(".DocSearch-Clear").click()
        expect(field).to_have_value("")
        page.keyboard.press("Escape")
        expect(panel).to_have_count(0)
        trigger.click()
        expect(field).to_be_focused()
        browser.close()
        return values


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    with urlopen(args.reference, timeout=20) as response:
        original = response.read().decode()
    document, count = re.subn(r"(docsearch\(Object\.assign\(\{[^}]*?)indexName:\s*('[^']+')",
                              r"\1indices: [\2]", original)
    assert count == 1, "Recheck the reference site's DocSearch configuration"
    differences = {}
    for width in [390, 800, 1440]:
        with ThreadPoolExecutor(2) as pool:
            local = pool.submit(visit, args.local, width)
            remote = pool.submit(visit, args.reference, width, document)
            a, b = local.result(), remote.result()
        differences[width] = {key: [a[key], val] for key, val in b.items() if a[key] != val}
        print(width, json.dumps(differences[width], ensure_ascii=False), flush=True)
    assert not any(differences.values()), "Rendered search metrics differ"
