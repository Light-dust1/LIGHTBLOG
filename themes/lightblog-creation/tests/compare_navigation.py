"""Compare the visitor console, mobile navigation and scroll interactions on both homepages."""
import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def measure(page, selectors):
    return {s: page.locator(s).first.evaluate("""e=>{
        const c=getComputedStyle(e);
        return [e.offsetWidth,e.offsetHeight,c.fontSize,c.lineHeight,c.borderTop,c.padding,c.backgroundColor,c.color]
    }""") for s in selectors}


def capture(url, mobile):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        context = browser.new_context(viewport={"width":390 if mobile else 1440,"height":860},
                                      has_touch=mobile, permissions=["clipboard-read","clipboard-write"])
        page = context.new_page()
        # Match both deployments' first-party probe, leaving their timers and components intact.
        network_calls = []
        def network(route):
            network_calls.append(route.request.url)
            if len(network_calls) == 1:
                route.fulfill(json={"regionLabel":"香港","ipMasked":"203.0.*.*"})
            elif len(network_calls) == 2:
                route.fulfill(json={"regionLabel":"访客","ipMasked":"203.0.*.*"})
            else:
                route.fulfill(status=503, json={})
        page.route(re.compile(r"/(?:api/client/network|network\.json)\?ts=\d+"), network)
        page.clock.install()
        page.goto(url, wait_until="domcontentloaded")
        page.locator(".nav-cover-trigger").wait_for()
        page.evaluate("document.fonts.ready")
        badge = page.locator(".visitor-network-badge")
        expect(badge).to_have_attribute("title",re.compile(r"香港 · \d+ms · IP 203\.0\.\*\.\*"))
        page.clock.fast_forward(30001)
        expect(badge.locator(".visitor-network-chip--address")).to_have_text("203.0.*.*")
        page.clock.fast_forward(30001)
        expect(badge.locator(".visitor-network-chip--latency")).to_have_text("--ms")
        assert len(network_calls)==3
        assert all(urlsplit(call).netloc==urlsplit(url).netloc for call in network_calls)
        def scroll(y):
            page.evaluate("y=>window.scrollTo({top:y,behavior:'instant'})", y)
        def navigation_opacity(expected):
            page.wait_for_function("""value=>Number(getComputedStyle(
                document.querySelector('.nav-menu-btn').closest('.fixed')).opacity)===value""",arg=expected)
        scroll(500)
        navigation_opacity(0)
        scroll(250)
        navigation_opacity(1)
        scroll(0)
        page.locator(".nav-cover-trigger").wait_for()
        result = measure(page, [".nav-cover-trigger",".nav-menu-btn"] if mobile else [".nav-cover-trigger",".nav-console-trigger"])
        if mobile:
            menu = page.get_by_role("button",name="打开导航菜单")
            menu.tap()
            drawer = page.get_by_role("dialog",name="站点导航")
            close = page.get_by_role("button",name="关闭菜单",exact=True)
            expect(close).to_be_focused()
            result.update(measure(page, [".nav-mobile-drawer",".nav-mobile-close",".nav-mobile-link"]))
            result["mobile links"] = [x.upper() for x in drawer.locator("a").all_text_contents()]
            page.keyboard.press("Escape")
            expect(page.locator(".nav-mobile-root")).to_have_count(0)
            expect(menu).to_be_focused()
            menu.tap()
            expect(close).to_be_focused()
            page.touchscreen.tap(5,5)
            expect(drawer).to_have_count(0)
        else:
            trigger = page.locator(".nav-console-trigger")
            trigger.click()
            layer = page.locator(".site-console-layer")
            expect(layer).to_have_attribute("data-console-theme","arcade")
            close = page.get_by_role("button",name="关闭控制台")
            expect(close).to_be_focused()
            result["background inert"] = trigger.evaluate("e=>!!e.closest('[inert]')")
            result["fragment copy"] = page.locator(".console-fragment-copy p").all_text_contents()
            result["shortcuts"] = page.locator(".console-shortcut-grid a").all_text_contents()
            result.update(measure(page, [".site-console",".console-heading",".console-icon-key",".console-enter-key",
                                         ".console-control-strip",".console-tool-key",".console-shortcut"]))
            music = page.get_by_role("button",name="音乐",exact=True)
            music.click()
            expect(music).to_have_attribute("aria-pressed","true")
            page.wait_for_function("!document.querySelector('nav audio').paused")
            music.click()
            expect(music).to_have_attribute("aria-pressed","false")
            page.wait_for_function("document.querySelector('nav audio').paused")
            close.focus()
            page.keyboard.press("Shift+Tab")
            expect(page.get_by_role("button",name="切换封面",exact=True)).to_be_focused()
            page.keyboard.press("Tab")
            expect(close).to_be_focused()
            themes = page.get_by_role("button",name="主题预览")
            themes.click()
            expect(page.get_by_role("button",name="游艺")).to_be_focused()
            for theme,label in (("night","夜航"),("titanium","银钛"),("arcade","游艺"),("paper","晴笺")):
                page.get_by_role("button",name=label).click()
                expect(layer).to_have_attribute("data-console-theme",theme)
                result[theme] = measure(page,[".console-icon-key"])
            page.keyboard.press("Escape")
            expect(themes).to_be_focused()
            page.keyboard.press("Escape")
            expect(trigger).to_be_focused()
            trigger.click()
            expect(layer).to_have_attribute("data-console-theme","titanium")
            page.get_by_role("button",name="分享",exact=True).click()
            expect(page.get_by_text("已复制站点链接",exact=True)).to_be_visible()
            assert page.evaluate("navigator.clipboard.readText()")==page.evaluate("location.origin+'/'")
            page.get_by_role("button",name="切换封面",exact=True).click()
            expect(layer).to_have_count(0)
            page.get_by_role("button",name="关闭封面选择").click()
            trigger.click()
            draw = page.locator(".console-lottery-copy a")
            assert draw.get_attribute("href").endswith("#end")
            draw.click()
            expect(page.locator("#end")).to_be_in_viewport(timeout=15000)
            result["footer height"] = page.locator("footer.w-full").evaluate("e=>e.offsetHeight")
            # Audio uses the browser's native media clock and document navigation timing.
            context.close()
            page = browser.new_page(viewport={"width":1440,"height":860})
            page.goto(url,wait_until="domcontentloaded")
            trigger = page.locator(".nav-console-trigger")
            page.locator(".nav-cover-trigger").wait_for()
            page.locator("nav button:has(audio)").click()
            page.wait_for_function("document.querySelector('nav audio').currentTime > 0.15")
            for label in ("关于我","浮光集","哔哩BILI","Friends"):
                link = page.locator("nav .nav-hover-btn").filter(has_text=re.compile(label,re.I))
                link.click()
                trigger.wait_for()
                # Both themes mount the destination and its scrollable content after the shared nav.
                page.locator({"关于我": ".about-route-page", "浮光集": ".glimmer-page",
                              "哔哩BILI": ".bili-hub-page", "Friends": ".friends-page"}[label]).first.wait_for()
                expect(page.locator(".nav-cover-trigger")).to_have_count(0)
                page.wait_for_function("!document.querySelector('nav audio').paused && document.querySelector('nav audio').currentTime > 0")
                page.wait_for_function("document.documentElement.scrollHeight - innerHeight > 2")
                extent = page.evaluate("Math.min(260, document.documentElement.scrollHeight-innerHeight)")
                scroll(extent)
                navigation_opacity(0)
                scroll(extent//2)
                navigation_opacity(1)
                nav = trigger.locator("xpath=ancestor::*[contains(concat(' ',normalize-space(@class),' '),' fixed ')][1]")
                result[label] = nav.evaluate("e=>[getComputedStyle(e).backgroundImage,getComputedStyle(e).backgroundColor,getComputedStyle(e).borderRadius]")
                # CSS gives the first and last gradient stops 0% and 100% when omitted by the minifier.
                result[label][0] = result[label][0].replace(") 0%,", "),", 1).replace(" 100%)", ")")
                result[label+" footer"] = page.locator("footer.w-full").evaluate("e=>[e.offsetHeight,getComputedStyle(e).backgroundImage]")
            trigger.click()
            page.get_by_role("button",name="切换封面",exact=True).click()
            expect(page.get_by_role("button",name="关闭封面选择")).to_be_visible()
        browser.close()
        return result


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    differences=[]
    for mobile in (True, False):
        with ThreadPoolExecutor(2) as pool:
            jobs=[pool.submit(capture,url,mobile) for url in (args.local,args.reference)]
            actual,expected=[job.result() for job in jobs]
        diffs={k:(actual.get(k),v) for k,v in expected.items() if actual.get(k)!=v}
        if diffs: differences.append(diffs)
        if args.output:
            args.output.mkdir(parents=True,exist_ok=True)
            (args.output/("mobile.json" if mobile else "desktop.json")).write_text(
                json.dumps({"local":actual,"reference":expected},ensure_ascii=False,indent=2),encoding="utf8")
        print("mobile" if mobile else "desktop",diffs,flush=True)
    assert not differences,differences
