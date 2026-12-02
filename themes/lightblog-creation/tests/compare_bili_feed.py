"""Compare the reference status and ready-state rendering using matching JSON responses."""
import argparse
import re
from concurrent.futures import ThreadPoolExecutor

from playwright.sync_api import TimeoutError as PlaywrightTimeout, expect, sync_playwright


SYNC_ENDPOINT = "/api/v1/bili/videos"
FEED_DATE = "2026-10-10T01:00:00Z"
FALLBACK_TITLE = "备用投稿"


def media(uid, ready=True, *, state="ok", reason=""):
    return {
        "owner": {"uid": uid, "name": "同步空间"}, "ready": ready, "syncedAt": FEED_DATE if ready else "",
        "items": [
            {"bvid": f"BV1abcdefgh{i}", "title": f"同一投稿 {i}", "publishedAt": FEED_DATE, "duration": "01:30"}
            for i in range(7)
        ] if ready else [],
        "sync": {"state": state, "attemptedAt": FEED_DATE, "reason": reason}
    }


def verify_player(page, cover, width):
    dialog = page.get_by_role("dialog", name="同一投稿 6")
    close = dialog.get_by_role("button", name="关闭视频")
    frame = dialog.locator("iframe")
    original_overflow = page.evaluate("document.body.style.overflow")
    cover.click()
    expect(dialog).to_be_visible()
    expect(close).to_be_focused()
    expect(frame).to_have_attribute(
        "src", "https://player.bilibili.com/player.html?bvid=BV1abcdefgh6&autoplay=0&poster=1&danmaku=1")
    expect(dialog.get_by_role("link", name="B站观看")).to_have_attribute(
        "href", "https://www.bilibili.com/video/BV1abcdefgh6/")
    expect(page.locator("body")).to_have_css("overflow", "hidden")

    dimensions = []
    for viewport_width in (width, 767, 768):
        page.set_viewport_size({"width": viewport_width, "height": 960})
        expect(dialog).to_be_visible()
        expect(close).to_be_focused()
        dimensions.append(dialog.evaluate("""el => {
          const box = node => {
            const r = node.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map(value => Math.round(value * 10) / 10);
          };
          return [box(el), box(el.querySelector("iframe")), getComputedStyle(el, "::backdrop").backgroundColor];
        }"""))
    page.set_viewport_size({"width": width, "height": 960})
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(cover).to_be_focused()
    assert page.evaluate("document.body.style.overflow") == original_overflow

    cover.click()
    expect(dialog).to_be_visible()
    page.mouse.click(2, 2)
    expect(dialog).to_have_count(0)
    expect(cover).to_be_focused()
    assert page.evaluate("document.body.style.overflow") == original_overflow
    return dimensions


def observe(url, width, local, uid):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": width, "height": 960}, reduced_motion="reduce")
        if local:
            def html(route):
                response = route.fetch()
                bound = re.sub(r"(<div data-bili-stage)[^>]*>.*?</div>",
                               r'\1 data-feed-url="' + SYNC_ENDPOINT + '"><a data-bvid="BV1abcdefgh9" data-title="' +
                               FALLBACK_TITLE + '"></a></div>', response.text(), count=1, flags=re.S)
                bound = re.sub(r"<section[^>]*\bdata-bili-posts\b[^>]*>.*?</section>", "", bound, flags=re.S)
                route.fulfill(response=response, body=bound)
            page.route(url, html)
        request = "**" + SYNC_ENDPOINT
        section = page.locator("section[aria-labelledby=owner-videos-title]")
        status = section.get_by_role("status")
        cards = section.locator(".owner-video-card")
        page.route("https://player.bilibili.com/**", lambda route: route.fulfill(body=""))

        outputs = []
        for payload, message in [
            (None, "暂用已收录视频"),
            (media(uid, False, state="pending"), "等待首次同步"),
            (media(uid, False, state="syncing"), "正在同步投稿，暂用已收录视频"),
            (media(uid, False, state="error", reason="network_error"), "投稿同步网络暂不可用，暂用已收录视频"),
            (media(uid, state="error", reason="upstream_rejected"), "B站投稿接口暂不可用，暂用上次同步视频"),
            (media(uid), ""),
        ]:
            page.unroute(request)
            def respond(route):
                if payload is None:
                    route.fulfill(status=503)
                else:
                    route.fulfill(json=payload)
            page.route(request, respond)
            for attempt in range(3):
                try:
                    with page.expect_response(lambda response: response.url.endswith(SYNC_ENDPOINT), timeout=12000):
                        page.goto(url, wait_until="domcontentloaded", timeout=12000)
                    break
                except PlaywrightTimeout:
                    if attempt == 2:
                        raise
            if message:
                expect(status).to_have_text(message)
            else:
                expect(status).to_have_count(0)
            if not payload or not payload["ready"]:
                if local:
                    expect(cards.locator("h3")).to_have_text([FALLBACK_TITLE])
                else:
                    expect(cards.first).to_be_visible()
                outputs.append(status.text_content())
                continue
            expect(cards.locator("h3")).to_have_text([f"同一投稿 {i}" for i in range(6)])
            expect(section.get_by_role("link", name="同步空间")).to_have_attribute(
                "href", re.compile(r"^https://space\.bilibili\.com/" + uid + r"(?:/)?$"))
            page.evaluate("document.fonts.ready")
            metrics = section.evaluate("""el => {
                const origin = el.getBoundingClientRect();
                return [...el.querySelectorAll('header h2,.owner-videos__sync-status,.owner-videos__grid,.owner-video-card')].map(node => {
                  const rect = node.getBoundingClientRect(), style = getComputedStyle(node);
                  return [Math.round(rect.x-origin.x),Math.round(rect.y-origin.y),Math.round(rect.width),Math.round(rect.height),
                          style.color,style.fontSize];
                });
            }""")
            section.get_by_role("button", name="加载更多视频").click()
            expect(cards).to_have_count(7)
            cover = cards.last.locator(".owner-video-card__cover")
            expect(cover).to_be_focused()
            outputs.append([message, metrics, verify_player(page, cover, width)])
        browser.close()
        return outputs


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("uid", help="Bilibili owner UID used by the reference site")
    args = parser.parse_args()
    for width in (390, 800, 1440):
        with ThreadPoolExecutor(2) as pool:
            ref, local = [pool.submit(observe, url, width, is_local, args.uid) for url, is_local in
                          ((args.reference, False), (args.local, True))]
            left, right = ref.result(), local.result()
        assert left == right, (width, left, right)
        print(width, "six feed states, pagination, player geometry, resize, dismissal and focus matched", flush=True)
