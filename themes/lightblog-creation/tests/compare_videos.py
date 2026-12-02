"""Compare both sites with the same watchlist, without changing stored Halo content."""
import argparse
import json
import re
from html import escape

from playwright.sync_api import expect, sync_playwright


def observe(page, width):
    cards = page.locator(".bangumi-mini-card")
    expect(cards.first).to_be_visible(timeout=30000)
    page.evaluate("document.fonts.ready")
    visible = page.locator(".bangumi-mini-card:visible")
    snapshot = page.locator("#acg").evaluate("""root => {
      const cards = [...root.querySelectorAll(".bangumi-mini-card")];
      const box = el => {
        const r = el.getBoundingClientRect();
        return [r.x, r.width, r.height].map(v => Math.round(v * 10) / 10);
      };
      return {
        cards: cards.map(el => ({
          title: el.querySelector("h3").textContent,
          progress: el.querySelectorAll("p")[1].textContent,
          latest: el.querySelector("p").textContent.split(" · ").pop(),
          link: el.querySelector("a")?.href || ""
        })),
        measurements: {
          tracker_header: box(root.querySelector("header")),
          first_poster: box(cards[0].querySelector("img")), first_card: box(cards[0]),
          card_title: box(cards[0].querySelector("h3")),
          section_title: box(root.querySelector("header h2"))
        }
      };
    }""")
    count = len(snapshot["cards"])
    assert count > 3
    expect(visible).to_have_count(3 if width < 768 else count)
    toggle = page.get_by_role("button", name="展开更多", exact=False)
    if width < 768:
        toggle.click()
        expect(visible).to_have_count(count)
        expect(page.locator(".bangumi-mini-grid > div > span:visible")).to_have_count(count - 3)
        page.get_by_role("button", name="收起并刷新").click()
        expect(visible).to_have_count(3)
        expect(toggle).to_be_enabled(timeout=30000)
    else:
        expect(toggle).to_have_count(0)
    return snapshot


def fixture(cards):
    entries = []
    for card in cards:
        watched, total = card["progress"].removesuffix(" eps").split(" / ")
        entries.append(f'<article data-watch-entry data-watched="{escape(watched)}" '
                       f'data-total="{escape(total)}" data-latest="{escape(card["latest"])}" '
                       f'data-url="{escape(card["link"])}"><h3>{escape(card["title"])}</h3></article>')
    return "".join(entries)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    differences = []
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        for width in (390, 1440):
            options = {"viewport": {"width": width, "height": 860}, "reduced_motion": "reduce"}
            reference = browser.new_page(**options)
            reference.goto(args.reference, wait_until="domcontentloaded")
            ref = observe(reference, width)
            cards = ref["cards"]
            ref = ref["measurements"]
            watch_entries = fixture(cards)
            # Seven local publications exercise the six-item first page and focus on load-more.
            videos = "".join(f'<a data-bvid="BV1abcdefgh{i}" data-title="Fixture {i}"></a>' for i in range(7))
            local = browser.new_page(**options)

            def supply(route):
                response = route.fetch()
                html = response.text()
                assert "<div data-watchlist>" in html and "<div data-bili-stage" in html
                html = re.sub(r"(<div data-watchlist>).*?(</div>)", r"\g<1>" + watch_entries + r"\2", html, count=1, flags=re.S)
                html = re.sub(r"(<div data-bili-stage[^>]*>).*?(</div>)", r"\g<1>" + videos + r"\2", html, count=1, flags=re.S)
                html = re.sub(r"<section[^>]*\bdata-bili-posts\b[^>]*>.*?</section>", "", html, flags=re.S)
                route.fulfill(response=response, body=html)

            local.route(args.local, supply)
            local.goto(args.local, wait_until="domcontentloaded")
            measured = observe(local, width)["measurements"]
            covers = local.locator(".owner-video-card__cover")
            expect(covers).to_have_count(6)
            local.get_by_role("button", name="加载更多视频").click()
            expect(covers).to_have_count(7)
            expect(covers.last).to_be_focused()
            local.route("https://player.bilibili.com/**", lambda r: r.fulfill(body=""))
            covers.last.click()
            expect(local.get_by_role("dialog")).to_be_visible()
            expect(local.get_by_role("button", name="关闭视频")).to_be_focused()
            local.keyboard.press("Escape")
            expect(covers.last).to_be_focused()
            delta = {k: [ref[k], measured[k]] for k in ref if ref[k] != measured[k]}
            print(json.dumps({"width": width, "cards": len(cards), "delta": delta}), flush=True)
            differences.append(delta)
            local.close()
            reference.close()
    return int(any(differences))


if __name__ == "__main__":
    raise SystemExit(main())
