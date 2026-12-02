"""Exercise immersion navigation and audio on the active Halo theme and reference site."""
import argparse
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from playwright.sync_api import expect, sync_playwright


def open_profile(page, width):
    if width < 768:
        page.get_by_role("button", name="打开导航菜单").click()
        page.locator(".nav-mobile-link").filter(has_text="关于我").click()
    else:
        page.locator("nav .nav-hover-btn").filter(has_text="关于我").click()
    expect(page.locator(".about-route-page").first).to_be_visible()


def audio_time(page):
    return page.locator("nav audio").evaluate("audio => audio.currentTime")


def wait_for_audio(page, time):
    page.wait_for_function("time => { const audio = document.querySelector('nav audio'); "
                           "return audio && !audio.paused && audio.currentTime > time; }", arg=time)


def mount_preview(page, url, theme):
    if not theme:
        return
    origin = urlsplit(url)._replace(path="", query="", fragment="").geturl()

    def preview(route):
        if route.request.resource_type != "document":
            route.continue_()
            return
        request = urlsplit(route.request.url)
        query = dict(parse_qsl(request.query, keep_blank_values=True))
        query["preview-theme"] = theme
        route.fulfill(response=route.fetch(url=urlunsplit(request._replace(query=urlencode(query)))))

    page.route(re.compile(r"^" + re.escape(origin) + r"/"), preview)


def compare_history(browser, url, width, theme=None):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
    page.add_init_script("Math.random = () => 0.70")
    mount_preview(page, url, theme)
    track = page.locator("nav button:has(audio)")
    cover = page.locator("[data-home-cover]")
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        expect(cover).to_have_attribute("data-home-cover", "1")
        page.evaluate("window.initialTrack = document.querySelector('nav audio')")
        track.press("Enter")
        wait_for_audio(page, 0.2)
        original = audio_time(page)
        open_profile(page, width)
        wait_for_audio(page, original)
        profile = audio_time(page)
        page.go_back(wait_until="commit")
        expect(cover).to_have_attribute("data-home-cover", "1")
        wait_for_audio(page, profile)
        onward = audio_time(page)
        page.go_forward(wait_until="commit")
        expect(page.locator(".about-route-page").first).to_be_visible()
        wait_for_audio(page, onward)
        assert page.evaluate("window.initialTrack === document.querySelector('nav audio')"), page.url
        track.press("Enter")
        page.wait_for_function("document.querySelector('nav audio').paused")
        paused = audio_time(page)
        page.go_back(wait_until="commit")
        expect(cover).to_have_attribute("data-home-cover", "1")
        page.wait_for_function("time => { const audio = document.querySelector('nav audio'); "
                               "return audio && audio.paused && Math.abs(audio.currentTime-time) < 0.05; }", arg=paused)
        reloaded = page.reload(wait_until="domcontentloaded")
        assert reloaded.status < 400, (page.url, reloaded.status)
        expect(cover).to_have_attribute("data-home-cover", "3")
        page.wait_for_function("document.querySelector('nav audio')?.paused")
        assert audio_time(page) == 0
    finally:
        page.close()


def verify_route_scroll(browser, url, width, theme=None):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
    mount_preview(page, url, theme)
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        expect(page.locator("[data-home-cover]")).to_have_count(1)
        open_profile(page, width)
        page.evaluate("window.scrollTo({top:400,behavior:'instant'})")
        page.wait_for_function("scrollY > 200")
        page.go_back(wait_until="commit")
        expect(page.locator("[data-home-cover]")).to_have_count(1)
        page.wait_for_function("scrollY === 0")
        page.go_forward(wait_until="commit")
        expect(page.locator(".about-route-page").first).to_be_visible()
        page.wait_for_function("scrollY === 0")
    finally:
        page.close()


def verify_autoplay_denial(browser, url, width, theme=None):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
    mount_preview(page, url, theme)
    # Simulate a failed partial request and exercise the normal document navigation fallback.
    page.route(lambda candidate: urlsplit(candidate).path == urlsplit(url).path,
               lambda route: route.abort() if route.request.resource_type == "fetch" else route.fallback())
    page.add_init_script("""(() => {
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        if (this.tagName === 'AUDIO' && performance.getEntriesByType('navigation')[0]?.type === 'back_forward' &&
            !this.dataset.autoplayDenied) {
          this.dataset.autoplayDenied = 'true';
          return Promise.reject(new DOMException('Playback requires user activation', 'NotAllowedError'));
        }
        return play.call(this);
      };
    })();""")
    track = page.locator("nav button:has(audio)")
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        track.press("Enter")
        wait_for_audio(page, 0.2)
        open_profile(page, width)
        wait_for_audio(page, 0.25)
        previous = audio_time(page)
        page.go_back(wait_until="domcontentloaded")
        expect(page.locator("nav audio")).to_have_attribute("data-autoplay-denied", "true")
        expect(track).to_have_attribute("aria-pressed", "false")
        assert audio_time(page) >= previous
        track.press("Enter")
        wait_for_audio(page, previous)
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--preview")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        for width in (390, 1440):
            compare_history(browser, args.reference, width)
            compare_history(browser, args.local, width, args.preview)
            verify_route_scroll(browser, args.local, width, args.preview)
            print(f"{width}: one player across history, pause position, and cover reload matched", flush=True)
        for width in (390, 1440):
            verify_autoplay_denial(browser, args.local, width, args.preview)
            print(f"{width}: blocked autoplay kept the position and resumed from the play button", flush=True)
        browser.close()
