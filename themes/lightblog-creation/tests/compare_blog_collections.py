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
BATCH_LABELS = [f"相册批次 {number:02}" for number in range(1, 24)]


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


def verify_photo_zoom(page, picture):
    picture.evaluate("""image => image.addEventListener('medium-zoom:opened',
        () => image.dataset.zoomOpened = 'true', {once: true})""")
    picture.click()
    expect(picture).to_have_attribute("data-zoom-opened", "true")
    expect(page.locator(".medium-zoom-image--opened")).to_be_visible()
    expect(page.locator(".medium-zoom-overlay")).to_have_css("opacity", "1")
    page.keyboard.press("Escape")
    expect(page.locator(".medium-zoom-image--opened")).to_have_count(0)


def wait_for_gallery_layout(page):
    page.evaluate("document.fonts.ready")
    page.wait_for_function("""!document.getAnimations().some(animation =>
      animation.effect?.target?.id === 'content-inner' && animation.playState === 'running')""")


def verify_gallery_history(page, group_url, photo_count, *, link_name=None):
    assert page.goto(group_url, wait_until="load").ok
    wait_for_gallery_layout(page)
    groups = page.locator(".gallery-group-main")
    tile = (groups.get_by_role("link", name=link_name, exact=True) if link_name
            else groups.locator(".gallery-group figcaption a").last)
    tile.evaluate("""link => window.scrollTo({
      top: Math.max(50, scrollY + link.getBoundingClientRect().top - 120), behavior: 'instant',
    })""")
    page.wait_for_function("scrollY > 0")
    expect(tile).to_be_in_viewport()
    tile.evaluate("""link => link.addEventListener('click', () => sessionStorage.setItem('gallery-qa-scroll',
      JSON.stringify({scroll:scrollY, top:link.getBoundingClientRect().top})), {once:true})""")
    # A locator click scrolls a clipped link fully into view, changing the position under test.
    x, y = tile.evaluate("""link => {
      const r = link.getBoundingClientRect();
      const x = (Math.max(0, r.left) + Math.min(innerWidth, r.right)) / 2;
      const y = (Math.max(0, r.top) + Math.min(innerHeight, r.bottom)) / 2;
      if (!link.contains(document.elementFromPoint(x, y))) throw new Error('Gallery tile is covered');
      return [x, y];
    }""")
    page.mouse.click(x, y)
    pictures = page.locator(".gallery-items img")
    expect(pictures).to_have_count(photo_count)
    detail_url = page.url
    previous = json.loads(page.evaluate("sessionStorage.getItem('gallery-qa-scroll')"))
    assert previous["scroll"] > 0
    verify_photo_zoom(page, pictures.first)
    assert page.go_back(wait_until="load").ok
    expect(page).to_have_url(group_url)
    wait_for_gallery_layout(page)
    expect(tile).to_be_in_viewport()
    page.wait_for_function("position => Math.abs(scrollY - position) <= 1", arg=previous["scroll"])
    actual_top = tile.evaluate("link => link.getBoundingClientRect().top")
    assert abs(actual_top - previous["top"]) <= 1, (previous, actual_top)
    assert page.go_forward(wait_until="domcontentloaded").ok
    expect(page).to_have_url(detail_url)
    expect(pictures).to_have_count(photo_count)
    expect(page.locator(".medium-zoom-image--opened")).to_have_count(0)
    verify_photo_zoom(page, pictures.last)


def verify_gallery_position_after_leaving(page, group_url, other_url):
    assert page.go_back(wait_until="load").ok
    expect(page).to_have_url(group_url)
    wait_for_gallery_layout(page)
    page.evaluate("window.scrollTo({top:300, behavior:'instant'})")
    page.wait_for_function("scrollY === 300")
    assert page.goto(other_url, wait_until="load").ok
    assert page.go_back(wait_until="load").ok
    expect(page).to_have_url(group_url)
    wait_for_gallery_layout(page)
    page.wait_for_function("scrollY === 300")


def verify_gallery_batches(page, url, labels):
    assert page.goto(url, wait_until="domcontentloaded").ok
    photographs = page.locator(".gallery-items img")
    expect(photographs.first).to_have_attribute("alt", labels[0])
    order = {name: index for index, name in enumerate(labels)}
    for offset in range(0, len(labels), 10):
        tail = page.get_by_alt_text(labels[min(offset + 9, len(labels) - 1)], exact=True)
        expect(tail).to_have_count(1)
        visible = photographs.evaluate_all("images => images.map(img => img.alt)")
        positions = [order[name] for name in visible]
        assert positions == sorted(set(positions)), visible
        assert set(labels[offset:offset + 10]).issubset(visible), visible
        tail.evaluate("image => image.scrollIntoView({block:'end', behavior:'instant'})")
    verify_photo_zoom(page, page.get_by_alt_text(labels[-1], exact=True).first)


def install_reference_photos(page, url, names, labels):
    path = urljoin(url, "/__lightblog-fixture/")
    photos = [{"url": path + name, "alt": alt, "title": ""} for name, alt in zip(names, labels, strict=True)]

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


def photo_layout(page, url, reference):
    if reference:
        install_reference_photos(page, url, ["02.webp", "01.webp", "04.webp", "03.webp"],
                                 ["窗边", "湖面", "星空", "树林"])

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
    verify_photo_zoom(page, pictures.first)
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
                upstream_album = urljoin(args.reference, "gallery/anime/misaka/")
                wanted = photo_layout(upstream, upstream_album, True)
                actual = photo_layout(local, args.local + "/?channel=blog&view=gallery-photo&entry=glimmer-qa-album", False)
                assert wanted == actual, (width, wanted, actual)
                print(width, "matched justified photo positions and lightbox", flush=True)
                upstream.unroute(upstream_album)
                verify_gallery_history(upstream, urljoin(args.reference, "gallery/anime/"), 10)
                verify_gallery_history(local, args.local + "/?channel=blog&view=gallery-group", 4, link_name="打开四张照片")
                print(width, "gallery back/forward preserved the group position and kept the lightbox usable", flush=True)
                install_reference_photos(upstream, upstream_album, ["01.webp"] * len(BATCH_LABELS), BATCH_LABELS)
                verify_gallery_batches(upstream, upstream_album, BATCH_LABELS)
                verify_gallery_batches(local, args.local + "/?channel=blog&view=gallery-photo&entry=glimmer-qa-batched-album",
                                       BATCH_LABELS)
                print(width, "23 photos remained ordered across three scroll batches on both sites", flush=True)
            finally:
                context.close()
