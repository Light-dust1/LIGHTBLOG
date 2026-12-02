"""Collect route-level browser evidence. Differences are observations, not acceptance decisions."""
import argparse
import json
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import parse_qsl, urlencode, urljoin, urlsplit, urlunsplit

REFERENCE = "https://taozhiyy.top/"
BLOG = "https://bistutzyy.github.io/"
# A missing mapping remains visible in the report until its Halo entry point exists.
PAGES = [
    ("home", "/", "/", "#explore", "#taoyao-screen-reveal", ".source-lottery-section"),
    ("profile", "/about", "/?channel=profile", ".page-header", ".hero-card", ".hero-motto", ".projects"),
    ("showcase-opencheck", "/about/projects/opencheck", "/?channel=profile&project=opencheck", "main", "h1"),
    ("summer-shelf", "/glimmer", "/?channel=glimmer", ".glimmer-page-hero", ".glimmer-albums", ".glimmer-notes"),
    ("album", "/gallery/", "/?channel=album&album=tide-portrait", "header h1", "figcaption"),
    ("gallery-alias", "/gallery", "/gallery", ".glimmer-albums"),
    ("moments-alias", "/moments", "/moments", ".glimmer-notes"),
    ("videos", "/bili", "/?channel=videos", ".owner-videos", ".autumn-wave", ".bangumi-mini-card"),
    ("friends", "/friends", "/?channel=friends", ".friends-winter-hero--frameless", ".friends-winter-link-panel", "#friends-guestbook"),
    ("guestbook", "/guestbook", "/?channel=guestbook", "h1", "form"),
    ("login", "/login", "/login", "h1", "form"),
    ("exhibition", "/projects/", "/?channel=projects", "canvas", "main"),
    ("chronicle", "/build/", "/?channel=growth", "header", "nav", "main"),
    ("chronicle-archives", "/build/archives", "/?channel=growth&view=archives", "header", "main"),
    ("chronicle-articles", "/build/articles", "/?channel=growth&view=articles", "header", "main"),
    ("chronicle-reader", "/build/articles", "/?channel=growth&view=articles", ".post-title", ".post-body"),
    ("blog", BLOG, "/?channel=blog", "#page-header", "#recent-posts", "#aside-content"),
    ("blog-article", BLOG, "/?channel=blog", ".post-title", "#article-container", "#aside-content"),
    ("blog-archives", BLOG + "archives/", "/archives", "#page-header", "#archive", "#aside-content"),
    ("blog-tags", BLOG + "tags/", "/tags", "#page-header", "#page", "#aside-content"),
    ("blog-categories", BLOG + "categories/", "/categories", "#page-header", "#page", "#aside-content"),
    ("blog-links", BLOG + "link/", "/?channel=blog&view=links", "#page-header", ".flink", "#aside-content"),
    ("blog-notes", BLOG + "shuoshuo/", "/?channel=blog&view=notes", "#page-header", "#page.nc #article-container", "#aside-content"),
    ("blog-bangumi", BLOG + "bangumis/", "/?channel=blog&view=bangumi", "#page-header", ".bangumi-tabs", "#aside-content"),
    ("blog-gallery", BLOG + "gallery/", "/?channel=blog&view=gallery", "#page-header", ".gallery-group-main", "#aside-content"),
    ("blog-gallery-group", BLOG + "gallery/anime/", "/?channel=blog&view=gallery-group", "#page-header", ".gallery-group-main", "#aside-content"),
    ("blog-gallery-photos", BLOG + "gallery/anime/", "/?channel=blog&view=gallery-group", ".gallery-container", "#aside-content"),
]

# Discover publication permalinks from the actual list on each site.
DETAIL_LINKS = {
    "chronicle-reader": ".article-list a.article-card",
    "blog-article": "#recent-posts a.article-title",
    "blog-gallery-photos": ".gallery-group figcaption a",
}


def local_url(base, path):
    base_url = urlsplit(base)
    url = urlsplit(urljoin(base, path))
    query = dict(parse_qsl(base_url.query))
    query.update(parse_qsl(url.query))
    return urlunsplit(url._replace(query=urlencode(query)))


def landmarks(name, side, selectors):
    if name == "login" and side == "local":
        return ["#login-form", "#login-form input[name=username]"]
    return selectors


def local_failures(result):
    failures = []
    for name, _, _, *selectors in PAGES:
        row = result.get(name, {})
        status = row.get("status")
        if not isinstance(status, int) or not 200 <= status < 300:
            detail = row.get("error") or (f"HTTP {status}" if status is not None else "missing result")
            failures.append(f"{name}: {detail}")
            continue
        elements = row.get("elements", {})
        for selector in landmarks(name, "local", selectors):
            if not elements.get(selector, {}).get("count"):
                failures.append(f"{name}: missing {selector}")
        failures.extend(f"{name}: JavaScript {error}" for error in row.get("errors", []))
        failures.extend(f"{name}: asset HTTP {asset['status']} {asset['url']}" for asset in row.get("asset_errors", []))
    return failures


def collect(base, side, width, output, *, require_healthy=False):
    from playwright.sync_api import sync_playwright

    local_origin = urlsplit(base).netloc
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        context = browser.new_context(viewport={"width": width, "height": 860})
        result = {}
        for name, remote, local, *selectors in PAGES:
            path = remote if side == "reference" else local
            selectors = landmarks(name, side, selectors)
            if path is None:
                result[name] = {"status": "unmapped"}
                continue
            url = urljoin(REFERENCE, path) if side == "reference" else local_url(base, path)
            page = context.new_page()
            errors = []
            asset_errors = []
            page.on("pageerror", lambda error: errors.append(str(error)))

            def capture_failed_asset(response):
                address = urlsplit(response.url)
                if response.status >= 400 and address.netloc == local_origin and address.path.startswith("/themes/"):
                    asset_errors.append({"url": response.url, "status": response.status})

            if side == "local":
                page.on("response", capture_failed_asset)
            try:
                detail = DETAIL_LINKS.get(name)
                if detail or (name == "album" and side == "reference"):
                    listing = url if detail else urljoin(REFERENCE, "/glimmer")
                    page.goto(listing, wait_until="domcontentloaded", timeout=20000)
                    destination = page.locator(detail or ".glimmer-polaroid").first.evaluate("a => a.href", timeout=8000)
                    if not destination or urlsplit(destination).netloc != urlsplit(listing).netloc:
                        raise ValueError("The list did not resolve a detail on the same site")
                    url = destination
                response = page.goto(url, wait_until="domcontentloaded", timeout=20000)
                if response and response.ok:
                    try:
                        page.locator(selectors[0]).first.wait_for(state="attached", timeout=10000)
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
                                "elements": elements, "errors": errors, "asset_errors": asset_errors}
            except Exception as error:
                result[name] = {"url": url, "error": str(error), "errors": errors, "asset_errors": asset_errors}
            finally:
                page.close()
        browser.close()
    report = output / f"{side}-{width}.json"
    report.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    print(report, flush=True)
    if side == "local" and require_healthy:
        failures = local_failures(result)
        if failures:
            raise RuntimeError(f"Public route audit failed at {width}px ({report}):\n" + "\n".join(failures))
        print(f"{width}px: {len(result)} public routes passed the local release audit.", flush=True)
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("output", type=Path)
    parser.add_argument("--strict-local", action="store_true", help="fail on local route errors after writing the report")
    args = parser.parse_args()
    args.output.mkdir(parents=True, exist_ok=True)
    with ThreadPoolExecutor(max_workers=4) as pool:
        jobs = [pool.submit(collect, args.local, side, width, args.output, require_healthy=args.strict_local)
                for side in ("local", "reference") for width in (390, 1440)]
        for job in jobs:
            job.result()


if __name__ == "__main__":
    main()
