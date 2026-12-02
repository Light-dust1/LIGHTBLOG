"""Run with uv run --with playwright python tests/compare_home.py LOCAL_URL REFERENCE_URL."""
import argparse
import hashlib
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright


BOXES = ["#video-frame", ".hero-welcome", ".hero-description", "#explore", ".hero-wordmark"]
MEASURE = """element => {
    const r = element.getBoundingClientRect();
    const css = getComputedStyle(element);
    return [r.x, r.y, r.width, r.height].map(n => Math.round(n * 10) / 10)
        .concat([css.fontFamily, css.lineHeight]);
}"""


def verify_home_cover_order(browser, url):
    fallback = browser.new_page(java_script_enabled=False)
    try:
        assert fallback.goto(url, wait_until="domcontentloaded").ok
        expect(fallback.locator("[data-hero-image]")).to_have_attribute("src", re.compile(r"/hero-3\.webp(?:\?|$)"))
        expect(fallback.locator("[data-hero-label]")).to_have_text("晴窗画室")
    finally:
        fallback.close()

    for width in (390, 1440):
        page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
        try:
            assert page.goto(url, wait_until="domcontentloaded").ok
            cover = page.locator("[data-home-cover]")
            selected_image = page.locator("#video-frame img").last
            expect(cover).to_have_attribute("data-home-cover", "1")
            expect(selected_image).to_have_attribute("src", re.compile(r"/hero-3\.webp(?:\?|$)"))
            assert cover.evaluate("element => element.style.getPropertyValue('--hero-title-ink')") == "#f7f7ff"

            page.get_by_role("button", name="切换首页封面").click()
            leaves = page.locator("button[data-cover-index]")
            expect(leaves).to_have_count(4)
            assert leaves.evaluate_all("buttons => buttons.map(button => button.getAttribute('aria-label'))") == [
                "使用封面：晴窗画室", "使用封面：山城灯会", "使用封面：海岸夜风", "使用封面：星夜琴声",
            ]
            third = leaves.nth(2)
            expect(third).to_be_enabled(timeout=30000)
            third.press("Enter")
            expect(cover).to_have_attribute("data-home-cover", "3")
            expect(selected_image).to_have_attribute("src", re.compile(r"/hero-1\.webp(?:\?|$)"))
            assert cover.evaluate("element => element.style.getPropertyValue('--hero-title-ink')") == "#f7fbff"
        finally:
            page.close()


def capture(url, viewport, reduced, output, label):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        try:
            page = browser.new_page(viewport=viewport, reduced_motion=reduced)
            page.set_default_timeout(30000)
            page.goto(url, wait_until="domcontentloaded")
            expect(page.locator(".hero-wordmark--ready")).to_be_visible()
            expect(page.get_by_label("封面加载中")).to_have_count(0)
            geometry = {selector: page.locator(selector).first.evaluate(MEASURE) for selector in BOXES}
            page.locator("#explore").click()
            expect(page.locator(".hero-description").get_by_text("下滑探索", exact=False)).to_be_visible()
            page.get_by_role("button", name="切换首页封面").click()
            leaves = page.locator("button[data-cover-index]")
            expect(leaves).to_have_count(4)
            for leaf in leaves.all():
                expect(leaf).to_be_enabled(timeout=30000)
            geometry["covers"] = [leaf.evaluate(MEASURE)[:4] for leaf in leaves.all()]
            if viewport["width"] == 1440:
                images = []
                for leaf in leaves.all():
                    url = leaf.locator("img").evaluate("img => img.currentSrc || img.src")
                    response = page.request.get(url)
                    if not response.ok:
                        raise RuntimeError(f"Cover returned HTTP {response.status}: {url}")
                    images.append(hashlib.sha256(response.body()).hexdigest())
                geometry["original_cover_sha256"] = sorted(images)
            if output:
                page.screenshot(path=output / f"{label}-{viewport['width']}-picker.png", animations="disabled")
            choice = leaves.nth(2)
            choice.focus()
            if viewport["width"] >= 768:
                expect(page.locator('[data-quad-index="3"]')).to_have_attribute("data-lit", "true")
            choice.press("Enter")
            expect(page.locator("[data-home-cover]")).to_have_attribute("data-home-cover", "3")
            expect(page.locator("dialog.cover-picker[open]")).to_have_count(0)
            opener = page.get_by_role("button", name="切换首页封面")
            opener.click()
            close = page.get_by_role("button", name="关闭封面选择")
            expect(close).to_be_focused()
            leaves.first.focus()
            page.keyboard.press("Escape")
            expect(page.locator("dialog.cover-picker[open]")).to_have_count(0)
            expect(opener).to_be_focused()
            expect(page.locator("[data-home-cover]")).to_have_attribute("data-home-cover", "3")
            opener.click()
            close.click()
            expect(opener).to_be_focused()
            return geometry
        finally:
            browser.close()


def retry_failed_cover(local):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        try:
            page = browser.new_page(reduced_motion="reduce")
            page.goto(local, wait_until="domcontentloaded")
            target = page.locator("#home-covers").evaluate(
                "node => node.content.querySelectorAll('[data-cover]')[3].dataset.src")
            target = urljoin(page.url, target)
            page.route(target, lambda route: route.abort())
            page.get_by_role("button", name="切换首页封面").click()
            card = page.locator('[data-cover-index="4"]')
            retry = page.get_by_role("button", name="重试加载：", exact=False)
            expect(retry).to_be_visible()
            expect(card).to_be_disabled()
            page.unroute(target)
            retry.click()
            expect(card).to_be_enabled()
            card.focus()
            card.press("Enter")
            expect(page.locator("[data-home-cover]")).to_have_attribute("data-home-cover", "4")
        finally:
            browser.close()


def verify_responsive_picker(browser, url):
    page = browser.new_page(viewport={"width": 1440, "height": 860}, has_touch=True)
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        opener = page.get_by_role("button", name="切换首页封面")
        opener.press("Enter")
        dialog = page.locator("dialog.cover-picker[open]")
        target = dialog.locator('button[data-cover-index="3"]')
        alternate = dialog.locator('button[data-cover-index="2"]')
        expect(target).to_be_enabled(timeout=30000)
        expect(alternate).to_be_enabled(timeout=30000)
        target.focus()
        for width, title in ((767, "选择封面"), (768, "扇面画屏"), (390, "选择封面"), (1440, "扇面画屏")):
            page.set_viewport_size({"width": width, "height": 860})
            expect(dialog.get_by_role("heading")).to_have_text(title, use_inner_text=True)
            expect(target).to_be_focused()
            expect(dialog.locator(".cover-quadrants")).to_have_attribute("data-highlight-index", "3")
            assert dialog.evaluate("node => [node.offsetWidth, node.offsetHeight, document.body.style.position]") == [width, 860, "fixed"]

        # Dispatch a competing selection before React can re-render the fan in its busy state.
        dialog.evaluate("""node => {
          node.querySelector('button[data-cover-index="3"]').click();
          node.querySelector('button[data-cover-index="2"]').click();
        }""")
        expect(dialog).to_have_attribute("data-phase", "unfolding")
        page.set_viewport_size({"width": 390, "height": 860})
        expect(dialog).to_have_count(0)
        expect(page.locator("[data-home-cover]")).to_have_attribute("data-home-cover", "3")
        expect(opener).to_be_focused()
        assert page.evaluate("document.body.style.position") == ""
        page.mouse.move(195, 450)
        page.mouse.wheel(0, 420)
        page.wait_for_function("scrollY > 0")
    finally:
        page.close()


def verify_initial_cover_recovery(browser, url, default_asset):
    default_cover = re.compile(rf"/{re.escape(default_asset)}(?:\?.*)?$")
    alternate = re.compile(r"/hero-4\.webp(?:\?.*)?$")
    for width in (390, 1440):
        page = browser.new_page(viewport={"width": width, "height": 860}, reduced_motion="reduce")
        retry = page.get_by_role("button", name="重新加载封面")
        cover = page.locator("[data-home-cover]")
        loading = page.get_by_label("封面加载中")
        image = page.locator("#bg-image")
        pending = []
        fail_alternate = False

        def hold(route):
            if fail_alternate:
                route.abort()
            else:
                pending.append(route)

        def expect_default_cover():
            expect(cover).to_have_attribute("data-home-cover", "1")
            expect(image).to_have_attribute("src", default_cover)
            page.wait_for_function("document.querySelector('#bg-image')?.naturalWidth > 0")
            expect(loading).to_have_count(0)
            expect(retry).to_have_count(0)

        try:
            page.route(default_cover, lambda route: route.abort())
            assert page.goto(url, wait_until="domcontentloaded").ok
            expect(retry).to_be_visible()
            expect(loading).to_have_count(0)
            expect(cover).to_have_attribute("data-home-cover", "1")
            page.unroute(default_cover)
            retry.click()
            expect_default_cover()

            page.add_init_script("Math.random = () => 0.85;")
            page.route(alternate, hold)
            assert page.reload(wait_until="domcontentloaded").ok
            expect(cover).to_have_attribute("data-home-cover", "4")
            expect(loading).to_be_visible()
            with page.expect_event("requestfailed", predicate=lambda request: alternate.search(request.url)):
                fail_alternate = True
                assert pending
                while pending:
                    pending.pop().abort()
            expect_default_cover()
        finally:
            page.close()


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    differences = []
    for width, height in [(1440, 860), (390, 844), (767, 900), (768, 900)]:
        viewport = {"width": width, "height": height}
        reduced = "reduce" if width in (767, 768) else "no-preference"
        with ThreadPoolExecutor(max_workers=2) as pool:
            runs = [pool.submit(capture, url, viewport, reduced, args.output, label)
                    for url, label in [(args.local, "local"), (args.reference, "reference")]]
            local, reference = [run.result() for run in runs]
        delta = {key: {"local": local[key], "reference": reference[key]}
                 for key in reference if local[key] != reference[key]}
        differences.append(delta)
        print(json.dumps({"viewport": viewport, "differences": delta}, ensure_ascii=False), flush=True)
    retry_failed_cover(args.local)
    print("Local cover request failure and retry passed.", flush=True)
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        for url, first in ((args.local, "hero-3.webp"), (args.reference, "hero-1.webp")):
            verify_responsive_picker(browser, url)
            verify_initial_cover_recovery(browser, url, first)
            print(f"{url}: responsive picker, competing selections, and initial cover recovery passed.", flush=True)
    return int(any(differences))


if __name__ == "__main__":
    raise SystemExit(main())
