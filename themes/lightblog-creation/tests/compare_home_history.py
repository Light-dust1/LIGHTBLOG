"""Exercise immersion navigation and audio on the active Halo theme and reference site."""
import argparse
from urllib.parse import parse_qsl, urlencode, urlsplit

from playwright.sync_api import expect, sync_playwright


def open_profile(page, width):
    if width < 768:
        page.get_by_role("button", name="打开导航菜单").click()
        page.locator(".nav-mobile-link").filter(has_text="关于我").click()
    else:
        page.locator("nav .nav-hover-btn").filter(has_text="关于我").click()
    expect(page.locator(".about-route-page").first).to_be_visible()


def select_home(page, width, *, logo=False):
    if logo:
        page.locator('nav .nav-left-tools a[aria-label="Home"]').click()
    elif width < 768:
        page.get_by_role("button", name="打开导航菜单").click()
        page.locator(".nav-mobile-link").filter(has_text="HOME").click()
    else:
        page.locator("nav .nav-hover-btn").filter(has_text="HOME").click()


def audio_time(page):
    return page.locator("nav audio").evaluate("audio => audio.currentTime")


def wait_for_audio(page, time):
    page.wait_for_function("time => { const audio = document.querySelector('nav audio'); "
                           "return audio && !audio.paused && audio.currentTime > time; }", arg=time)


def compare_history(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
    page.add_init_script("Math.random = () => 0.70")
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


def verify_route_scroll(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        expect(page.locator("[data-home-cover]")).to_have_count(1)
        open_profile(page, width)
        displacement = page.wait_for_function("""() => {
          const available = document.scrollingElement.scrollHeight - innerHeight;
          return available > 0 && Math.min(400, available);
        }""").json_value()
        page.evaluate("top => window.scrollTo({top,behavior:'instant'})", displacement)
        page.wait_for_function("top => scrollY >= top / 2", arg=displacement)
        page.go_back(wait_until="commit")
        expect(page.locator("[data-home-cover]")).to_have_count(1)
        page.wait_for_function("scrollY === 0")
        page.go_forward(wait_until="commit")
        expect(page.locator(".about-route-page").first).to_be_visible()
        page.evaluate("() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))")
        page.wait_for_function("scrollY === 0")
    finally:
        page.close()


def verify_autoplay_denial(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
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


def verify_home_fragment(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
    home = urlsplit(url)._replace(fragment="").geturl()
    draw = urlsplit(url)._replace(fragment="end").geturl()
    try:
        assert page.goto(draw, wait_until="domcontentloaded").ok
        page.locator("#end").wait_for()
        page.wait_for_function("scrollY > innerHeight")
        track = page.locator("nav button:has(audio)")
        track.wait_for(state="attached")
        cover = page.locator("[data-home-cover]")
        expect(cover).to_have_count(1)
        page.evaluate("window.originalNavigationAudio = document.querySelector('nav audio')")
        selected = cover.get_attribute("data-home-cover")
        for logo in (False, True):
            page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
            page.wait_for_function("scrollY < 5")
            if not logo:
                track.press("Enter")
                wait_for_audio(page, 0.2)
            previous = audio_time(page)
            select_home(page, width, logo=logo)
            page.wait_for_url(home)
            assert page.evaluate("window.originalNavigationAudio === document.querySelector('nav audio')"), page.url
            expect(cover).to_have_attribute("data-home-cover", selected)
            wait_for_audio(page, previous)
            if not logo:
                page.go_back(wait_until="commit")
                page.wait_for_url(draw)
                assert page.evaluate("window.originalNavigationAudio === document.querySelector('nav audio')")
    finally:
        page.close()


def verify_console_draw_history(browser, url):
    page = browser.new_page(viewport={"width": 1440, "height": 860})
    draw = urlsplit(url)._replace(fragment="end").geturl()
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        track = page.locator("nav button:has(audio)")
        track.press("Enter")
        wait_for_audio(page, 0.2)
        page.evaluate("window.drawHistoryAudio = document.querySelector('nav audio')")
        position = page.evaluate("scrollY")
        cover = page.locator("[data-home-cover]")
        index = cover.get_attribute("data-home-cover")

        page.locator(".nav-console-trigger").click()
        page.get_by_role("link", name="前往现有抽奖机").click()
        page.wait_for_url(draw)
        page.wait_for_function("scrollY > innerHeight")
        page.go_back(wait_until="commit")
        page.wait_for_url(url)
        page.wait_for_function("position => Math.abs(scrollY - position) <= 1", arg=position, timeout=5000)

        page.go_forward(wait_until="commit")
        page.wait_for_url(draw)
        page.wait_for_function("""() => {
            const targetTop = document.querySelector('#end').getBoundingClientRect().top + scrollY;
            const maxScroll = document.scrollingElement.scrollHeight - innerHeight;
            return Math.abs(scrollY - Math.min(targetTop, maxScroll)) <= 1;
        }""")
        assert page.evaluate("window.drawHistoryAudio === document.querySelector('nav audio')")
        expect(cover).to_have_attribute("data-home-cover", index)
        wait_for_audio(page, 0.2)
    finally:
        page.close()


def verify_console_cover_history(browser, url):
    page = browser.new_page(viewport={"width": 1440, "height": 860}, reduced_motion="reduce")
    cover = page.locator("[data-home-cover]")
    picker = page.locator(".cover-picker[open]")
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        page.locator("nav button:has(audio)").press("Enter")
        wait_for_audio(page, 0.2)
        page.evaluate("window.originalCoverAudio = document.querySelector('nav audio')")
        open_profile(page, 1440)
        profile = page.url
        page.locator(".nav-console-trigger").click()
        page.get_by_role("button", name="切换封面", exact=True).click()
        page.wait_for_url(url)
        expect(picker.get_by_role("button", name="关闭封面选择")).to_be_focused()
        choice = picker.locator('button[data-cover-index="3"]')
        expect(choice).to_have_attribute("aria-busy", "false", timeout=30000)
        if choice.is_disabled():
            choice.locator("..").locator(".cover-picker__retry").press("Enter")
        expect(choice).to_be_enabled(timeout=30000)
        choice.press("Enter")
        expect(picker).to_have_count(0)
        expect(cover).to_have_attribute("data-home-cover", "3")
        length = page.evaluate("history.length")
        select_home(page, 1440)
        page.wait_for_function("length => history.length === length + 1", arg=length)
        expect(cover).to_have_attribute("data-home-cover", "3")
        page.go_back(wait_until="commit")
        page.wait_for_url(url)
        expect(cover).to_have_attribute("data-home-cover", "3")
        page.go_forward(wait_until="commit")
        page.wait_for_url(url)
        expect(cover).to_have_attribute("data-home-cover", "3")
        page.go_back(wait_until="commit")
        page.go_back(wait_until="commit")
        page.wait_for_url(profile)
        expect(page.locator(".about-route-page").first).to_be_visible()
        page.go_forward(wait_until="commit")
        page.wait_for_url(url)
        expect(cover).to_have_attribute("data-home-cover", "1")
        expect(picker).to_have_count(0)
        assert page.evaluate("window.originalCoverAudio === document.querySelector('nav audio')")
        wait_for_audio(page, 0.2)
    finally:
        page.close()


def verify_home_cancels_pending_navigation(browser, url, width, *, action="home"):
    page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        cover = page.locator("[data-home-cover]")
        expect(cover).to_have_count(1)
        page.locator("nav button:has(audio)").wait_for(state="attached")
        overflow = page.evaluate("document.body.style.overflow")
        page.evaluate("window.originalNavigationAudio = document.querySelector('nav audio')")
        cdp = page.context.new_cdp_session(page)
        conditions = {"offline": False, "downloadThroughput": -1, "uploadThroughput": -1}
        is_profile = lambda request: request.resource_type == "fetch" and "channel=profile" in request.url
        try:
            cdp.send("Network.emulateNetworkConditions", {**conditions, "latency": 5000})
            if width < 768:
                page.get_by_role("button", name="打开导航菜单").click()
                profile = page.locator(".nav-mobile-link").filter(has_text="关于我")
            else:
                profile = page.locator("nav .nav-hover-btn").filter(has_text="关于我")
            with page.expect_request(is_profile):
                profile.click()
            with page.expect_event("requestfailed", predicate=is_profile) as canceled:
                if action in ("draw", "console-cover"):
                    page.locator(".nav-console-trigger").click()
                if action == "draw":
                    page.get_by_role("link", name="前往现有抽奖机").click()
                elif action == "console-cover":
                    page.get_by_role("button", name="切换封面", exact=True).click()
                elif action == "nav-cover":
                    page.get_by_role("button", name="切换首页封面").click()
                else:
                    select_home(page, width)
            assert canceled.value.failure == "net::ERR_ABORTED"
        finally:
            cdp.send("Network.emulateNetworkConditions", {**conditions, "latency": 0})
            cdp.detach()
        if action == "draw":
            page.wait_for_url(urlsplit(url)._replace(fragment="end").geturl())
            page.wait_for_function("scrollY > innerHeight")
        else:
            page.wait_for_url(url)
        expect(cover).to_have_count(1)
        assert page.evaluate("window.originalNavigationAudio === document.querySelector('nav audio')")
        if action in ("console-cover", "nav-cover"):
            picker = page.locator(".cover-picker[open]")
            expect(picker).to_be_visible()
            page.keyboard.press("Escape")
            expect(picker).to_have_count(0)
            page.wait_for_function("overflow => document.body.style.overflow === overflow", arg=overflow)
        if action != "draw":
            open_profile(page, width)
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--preview")
    args = parser.parse_args()
    local = args.local
    if args.preview:
        address = urlsplit(local)
        query = dict(parse_qsl(address.query, keep_blank_values=True))
        query["preview-theme"] = args.preview
        local = address._replace(query=urlencode(query)).geturl()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        for width in (390, 1440):
            compare_history(browser, args.reference, width)
            compare_history(browser, local, width)
            verify_route_scroll(browser, args.reference, width)
            verify_route_scroll(browser, local, width)
            print(f"{width}: one player across history, pause position, cover reload and route scroll matched", flush=True)
            verify_home_fragment(browser, args.reference, width)
            verify_home_fragment(browser, local, width)
            verify_home_cancels_pending_navigation(browser, local, width)
            print(f"{width}: HOME retained playback and cover, restored the hash in history, and cancelled an obsolete request", flush=True)
            verify_home_cancels_pending_navigation(browser, local, width, action="nav-cover")
        for url in (args.reference, local):
            verify_route_scroll(browser, url, 800)
        print("800: cross-view history returned to the top within each page's available scroll range", flush=True)
        verify_home_cancels_pending_navigation(browser, local, 1440, action="draw")
        print("1440: the visitor console draw link cancelled an obsolete request and reached the draw", flush=True)
        verify_home_cancels_pending_navigation(browser, local, 1440, action="console-cover")
        print("390 and 1440: the cover picker cancelled obsolete navigation", flush=True)
        verify_console_draw_history(browser, args.reference)
        verify_console_draw_history(browser, local)
        print("1440: Back restored the previous scroll position and Forward returned to the draw", flush=True)
        verify_console_cover_history(browser, args.reference)
        verify_console_cover_history(browser, local)
        print("1440: HOME and same-document history retained the chosen cover after a console switch", flush=True)
        for width in (390, 1440):
            verify_autoplay_denial(browser, local, width)
            print(f"{width}: blocked autoplay kept the position and resumed from the play button", flush=True)
        browser.close()
