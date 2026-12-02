"""Compare the deployed Butterfly watchlist and gallery with a published Halo test collection."""
import argparse
import json
import re
from hashlib import sha256
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright


GEOMETRY = """(root, selectors) => {
  const origin = root.getBoundingClientRect();
  return selectors.map(selector => {
    const node = root.querySelector(selector);
    const rect = node.getBoundingClientRect(), css = getComputedStyle(node);
    const size = css.display === 'none' ? [] : [rect.x-origin.x, rect.y-origin.y, rect.width, rect.height].map(Math.round);
    return [selector, css.display, css.fontSize, css.padding, css.color, css.backgroundColor, ...size];
  });
}"""
ROOT = Path(__file__).resolve().parents[1]


def watch_layout(page, url):
    assert page.goto(url, wait_until="domcontentloaded", timeout=35000).ok
    expect(page.locator(".bangumi-active")).to_contain_text("在看")
    expect(page.locator(".bangumi-show .bangumi-item:visible")).to_have_count(10)
    page.evaluate("document.fonts.ready")
    card = page.locator(".bangumi-show .bangumi-item:visible").first
    card.evaluate("""card => {
      card.querySelector('.bangumi-title a').textContent = '验收番剧';
      card.querySelector('.bangumi-comments p').textContent = '简介：同一段验收正文';
    }""")
    card_style = card.evaluate(GEOMETRY, [".bangumi-title", ".bangumi-info", ".bangumi-meta", ".bangumi-area",
        ".bangumi-play", ".bangumi-follow", ".bangumi-coin", ".bangumi-danmaku", ".bangumi-info-item-score", ".bangumi-comments"])
    page.locator("#bangumi-tab1").click()
    expect(page.locator("#bangumi-item1")).to_be_visible()
    page.locator("#bangumi-tab2").click()
    panel = page.locator("#bangumi-item2")
    panel.locator(".bangumi-nextpage").click()
    expect(panel.locator(".bangumi-pagenum")).to_have_text(re.compile(r"^2 / \d+$"))
    panel.locator(".bangumi-firstpage").click()
    expect(panel.locator(".bangumi-pagenum")).to_have_text(re.compile(r"^1 / \d+$"))
    return card_style


def gallery_layout(page, url, width):
    assert page.goto(url, wait_until="domcontentloaded", timeout=35000).ok
    tile = page.locator(".gallery-group").first
    expect(tile).to_be_visible()
    page.mouse.move(1, 1)
    expect(tile.locator(".gallery-group-img")).to_have_css("opacity", "0.8")
    tile.locator("figcaption p").evaluate("caption => { caption.textContent = '同一条相册简介'; }")
    page.evaluate("document.fonts.ready")
    layout = tile.evaluate(GEOMETRY, [".gallery-group-img", "figcaption", ".gallery-group-name", "figcaption p"])
    if width >= 800:
        tile.hover()
        expect(tile.locator("figcaption p")).to_have_css("opacity", "1")
        expect(tile.locator(".gallery-group-img")).to_have_css("opacity", "0.4")
    return layout


def photo_layout(page, url, reference):
    if reference:
        path = urljoin(url, "/__lightblog-fixture/")
        names = ["02.webp", "01.webp", "04.webp", "03.webp"]
        photos = [{"url": path + name, "alt": alt, "title": ""}
                  for name, alt in zip(names, ["窗边", "湖面", "星空", "树林"])]

        def hydrate(route):
            response = route.fetch()
            content, replaced = re.subn(r'(<div class="gallery-items">).*?(</div>)',
                                        lambda match: match[1] + json.dumps(photos) + match[2],
                                        response.text(), count=1, flags=re.S)
            assert replaced == 1
            route.fulfill(response=response, body=content)

        page.route(url, hydrate)
        page.route(path + "*", lambda route: route.fulfill(
            path=ROOT / "templates/assets/covers" / route.request.url.split("/")[-1], content_type="image/webp"))

    with page.expect_response(lambda response: response.url.endswith("/infinitegrid.min.js")) as library:
        assert page.goto(url, wait_until="domcontentloaded", timeout=35000).ok
        pictures = page.locator(".gallery-items img")
        expect(pictures).to_have_count(4)
    assert sha256(library.value.body()).hexdigest() == "66b7b92ff95595e69b8097097eb09df0e5f03137d7300f96370e327168ac0ae6"
    page.wait_for_function("[...document.querySelectorAll('.gallery-items img')].every(img => img.complete && img.naturalWidth > 0)")
    pictures.first.scroll_into_view_if_needed()
    page.wait_for_function("document.querySelector('.gallery-items .item').getBoundingClientRect().width > 100")
    dimensions = page.locator(".gallery-items").evaluate("""grid => {
      const origin = grid.getBoundingClientRect();
      return [...grid.querySelectorAll('img')].map(img => {
        const r = img.getBoundingClientRect();
        return [img.alt, ...[r.x-origin.x,r.y-origin.y,r.width,r.height].map(Math.round)];
      });
    }""")
    pictures.first.evaluate("""image => image.addEventListener('medium-zoom:opened',
        () => image.dataset.zoomOpened = 'true', {once: true})""")
    pictures.first.click()
    expect(pictures.first).to_have_attribute("data-zoom-opened", "true")
    expect(page.locator(".medium-zoom-image--opened")).to_be_visible()
    expect(page.locator(".medium-zoom-overlay")).to_have_css("opacity", "1")
    page.keyboard.press("Escape")
    expect(page.locator(".medium-zoom-image--opened")).to_have_count(0)
    return dimensions


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local", help="Disposable Halo base URL with the published collections fixture")
    parser.add_argument("reference", help="Reference Butterfly blog base URL")
    args = parser.parse_args()
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        for width in (1440, 800, 390):
            context = browser.new_context(viewport={"width": width, "height": 860})
            try:
                upstream, local = context.new_page(), context.new_page()
                wanted = watch_layout(upstream, urljoin(args.reference, "bangumis/"))
                actual = watch_layout(local, args.local + "/?channel=blog&view=bangumi")
                assert wanted == actual, (width, [(a, b) for a, b in zip(wanted, actual) if a != b])
                wanted = gallery_layout(upstream, urljoin(args.reference, "gallery/"), width)
                actual = gallery_layout(local, args.local + "/?channel=blog&view=gallery", width)
                assert wanted == actual, (width, wanted, actual)
                print(width, "watchlist card, pagination and gallery tile match", flush=True)
                wanted = photo_layout(upstream, urljoin(args.reference, "gallery/anime/misaka/"), True)
                actual = photo_layout(local, args.local + "/?channel=blog&view=gallery-photo&entry=glimmer-qa-album", False)
                assert wanted == actual, (width, wanted, actual)
                print(width, "matched justified photo positions and lightbox", flush=True)
            finally:
                context.close()
