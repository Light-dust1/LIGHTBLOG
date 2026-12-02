"""Collect route-level browser evidence. Differences are observations, not acceptance decisions."""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

from playwright.sync_api import sync_playwright


REFERENCE = "https://taozhiyy.top/"
BLOG = "https://bistutzyy.github.io/"
# A missing mapping remains visible in the report until its Halo entry point exists.
PAGES = [
    ("home", "/", "/", "#explore", "#taoyao-screen-reveal", ".source-lottery-section"),
    ("profile", "/about", "/?channel=profile", ".page-header", ".hero-card", ".hero-motto", ".projects"),
    ("showcase-opencheck", "/about/projects/opencheck", "/?channel=profile&project=opencheck", "main", "h1"),
    ("summer-shelf", "/glimmer", "/?channel=glimmer", ".glimmer-page-hero", ".glimmer-albums", ".glimmer-notes"),
    ("album", "/gallery/", "/?channel=album&album=tide-portrait", "header h1", "figcaption"),
    ("gallery-alias", "/gallery", "/?channel=gallery", ".glimmer-albums"),
    ("moments-alias", "/moments", "/?channel=moments", ".glimmer-notes"),
    ("videos", "/bili", "/?channel=videos", ".owner-videos", ".autumn-wave", ".bangumi-mini-card"),
    ("friends", "/friends", "/?channel=friends", ".friends-winter-hero--frameless", ".friends-winter-link-panel", "#friends-guestbook"),
    ("guestbook", "/guestbook", "/?channel=guestbook", "h1", "form"),
    ("login", "/login", "/login", "h1", "form"),
    ("exhibition", "/projects/", "/?channel=projects", "canvas", "main"),
    ("chronicle", "/build/", "/?channel=growth", "header", "nav", "main"),
    ("chronicle-archives", "/build/archives", "/?channel=growth&view=archives", "header", "main"),
    ("chronicle-articles", "/build/articles", "/?channel=growth&view=articles", "header", "main"),
    ("blog", BLOG, "/?channel=blog", "#page-header", "#recent-posts", "#aside-content"),
    ("blog-archives", BLOG + "archives/", "/archives", "#page-header", "#archive", "#aside-content"),
    ("blog-tags", BLOG + "tags/", "/tags", "#page-header", "#page", "#aside-content"),
    ("blog-categories", BLOG + "categories/", "/categories", "#page-header", "#page", "#aside-content"),
    ("blog-links", BLOG + "link/", "/?channel=blog&view=links", "#page-header", ".flink", "#aside-content"),
    ("blog-notes", BLOG + "shuoshuo/", "/?channel=blog&view=notes", "#page-header", "#page.nc #article-container", "#aside-content"),
    ("blog-bangumi", BLOG + "bangumis/", "/?channel=blog&view=bangumi", "#page-header", ".bangumi-tabs", "#aside-content"),
    ("blog-gallery", BLOG + "gallery/", "/?channel=blog&view=gallery", "#page-header", ".gallery-group-main", "#aside-content"),
    ("blog-gallery-group", BLOG + "gallery/anime/", "/?channel=blog&view=gallery-group", "#page-header", ".gallery-group-main", "#aside-content"),
]


def local_url(base, path):
    base_url = urlsplit(base)
    url = urlsplit(urljoin(base, path))
    query = dict(parse_qsl(base_url.query))
    query.update(parse_qsl(url.query))
    return urlunsplit(url._replace(query=urlencode(query)))


def collect(base, side, width, output):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        context = browser.new_context(viewport={"width": width, "height": 860})
        result = {}
        for name, remote, local, *selectors in PAGES:
            path = remote if side == "reference" else local
            if name == "login" and side == "local":
                selectors = ["#login-form", "#login-form input[name=username]"]
            if path is None:
                result[name] = {"status": "unmapped"}
                continue
            url = urljoin(REFERENCE, path) if side == "reference" else local_url(base, path)
            page = context.new_page()
            errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))
            try:
                # Resolve real content permalinks from the shelf rather than guessing album IDs.
                if name == "album" and side == "reference":
                    page.goto(urljoin(REFERENCE, "/glimmer"), wait_until="domcontentloaded")
                    url = page.locator(".glimmer-polaroid").first.evaluate("a => a.href")
                response = page.goto(url, wait_until="domcontentloaded", timeout=20000)
                try:
                    page.locator(selectors[0]).first.wait_for(state="attached", timeout=4000)
                except Exception:
                    pass  # The missing selector will appear as count 0 below.
                page.evaluate("Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1800))])")
                elements = {}
                for selector in selectors:
                    elements[selector] = page.locator(selector).evaluate_all("""els => ({
                        count: els.length,
                        first: els.length ? [els[0].getBoundingClientRect()].map(
                          r => [r.x,r.y,r.width,r.height].map(Math.round))[0] : null
                    })""")
                result[name] = {"url": page.url, "status": response.status if response else None,
                                "elements": elements, "errors": errors}
            except Exception as error:
                result[name] = {"url": url, "error": str(error), "errors": errors}
            finally:
                page.close()
        browser.close()
    report = output / f"{side}-{width}.json"
    report.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(report, flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(collect, args.local, side, width, args.output)
                for side in ("local", "reference") for width in (390, 1440)]
        for job in jobs:
            job.result()


if __name__ == "__main__":
    main()
