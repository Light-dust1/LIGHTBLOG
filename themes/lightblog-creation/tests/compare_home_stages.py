"""Compare the visible sizes and scroll states of the postcard, exhibit cards and letter."""
import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright


def capture(url, width, local):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        try:
            page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
            page.goto(url, wait_until="domcontentloaded")
            spacer = page.locator(".pin-spacer:has(> #taoyao-screen-reveal)")
            expect(spacer).to_be_attached(timeout=30000)
            page.evaluate("document.fonts.ready")
            data = {}
            grid = page.locator(".features-bento-grid")
            data["grid"] = grid.evaluate("""el=>{
                const base=el.getBoundingClientRect();
                return [el,...el.children].map(e=>{
                    const b=e.getBoundingClientRect();
                    return [b.x,b.y-base.y,b.width,b.height].map(n=>Math.round(n*10)/10);
                });
            }""")
            start, length = spacer.evaluate("""el=>{
                const r=el.getBoundingClientRect(), height=el.firstElementChild.offsetHeight;
                return [r.top + scrollY + (innerWidth<768 ? -0.16*innerHeight : (height-innerHeight)/2), r.height-height]
            }""")
            data["pin_start_and_length"] = [round(start), round(length)]
            data["pin"] = []
            for progress in (0, .25, .5, .75, 1, 1.3, .5):
                page.evaluate("y=>window.scrollTo({top:y,behavior:'instant'})", round(start+length*progress))
                # The reference explicitly scrubs over 0.45/0.5s. Sample after the scrub settles.
                page.evaluate("""()=>new Promise(resolve=>{
                    const start=performance.now();
                    function tick(now){ if(now-start>760) resolve(); else requestAnimationFrame(tick); }
                    requestAnimationFrame(tick);
                })""")
                data["pin"].append(page.locator(".taoyao-screen-window").evaluate("""windowEl=>{
                    const rect = el=>{const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height].map(n=>Math.round(n));};
                    return [rect(windowEl.parentElement),rect(windowEl),rect(windowEl.querySelector('img')),
                      getComputedStyle(windowEl.querySelector('.taoyao-postcard-detail')).opacity,
                      windowEl.parentElement.style.position];
                }"""))
            assert max(frame[1][2] for frame in data["pin"]) == width
            assert data["pin"][2][-1] == "fixed" and data["pin"][5][-1] != "fixed"
            card = grid.locator(":scope > div").first
            card.scroll_into_view_if_needed()
            video = card.locator("video")
            expect(video).to_be_visible()
            page.wait_for_function("""() => {
                const v = document.querySelector('.features-bento-grid video');
                return v && !v.paused;
            }""")
            if local:
                page.wait_for_function("v => v.currentTime > 0 && v.readyState >= 2", arg=video.element_handle())
            if width >= 768:
                # Use the same fractional pointer coordinates regardless of content or card height.
                card.evaluate("""el => {
                    const r=el.getBoundingClientRect();
                    el.dispatchEvent(new MouseEvent('mousemove', {bubbles:true,
                        clientX:Math.round(r.x+r.width*.75), clientY:Math.round(r.y+r.height*.25)}));
                }""")
                expect(card).to_have_attribute('style', re.compile('rotateX'))
                data["tilt"] = card.evaluate("""el=>el.style.transform""")
                card.dispatch_event("mouseout", {"relatedTarget":None})
                expect(card).not_to_have_attribute('style', re.compile('rotateX'))
            envelope = page.locator("article:has(#story-envelope-heading)")
            assert "story-envelope-cta--open" not in envelope.get_attribute("class").split()
            if width < 768:
                # Land just before the reveal, then scroll through it with a touchscreen swipe.
                envelope.evaluate("e=>scrollTo({top:scrollY+e.getBoundingClientRect().top-innerHeight+10,behavior:'instant'})")
                assert "story-envelope-cta--open" not in envelope.get_attribute("class").split()
                touch = page.context.new_cdp_session(page)
                touch.send("Input.dispatchTouchEvent", {"type":"touchStart","touchPoints":[{"x":180,"y":715}]})
                for y in (670, 605, 540, 475, 410, 345):
                    touch.send("Input.dispatchTouchEvent", {"type":"touchMove","touchPoints":[{"x":180,"y":y}]})
                touch.send("Input.dispatchTouchEvent", {"type":"touchEnd","touchPoints":[]})
                touch.detach()
            else:
                envelope.scroll_into_view_if_needed()
            page.wait_for_function("""document.querySelector('article:has(#story-envelope-heading)').className.includes('open')""")
            page.wait_for_function("""v => v.paused""", arg=video.element_handle())
            data["video_enter_leave"] = True
            data["letter"] = envelope.evaluate("""e=>{
                const css=getComputedStyle(e),r=e.getBoundingClientRect();
                return [Math.round(r.width),css.clipPath,css.borderRadius,e.className];
            }""")
            letters = page.locator("#contact .animated-word b")
            assert letters.all_text_contents() == ["O", "U"]
            data["title_letter_fonts"] = letters.evaluate_all("els=>els.map(e=>getComputedStyle(e).fontFamily)")
            if width < 768:
                page.evaluate("scrollTo({top:0,behavior:'instant'})")
                expect(envelope).not_to_be_in_viewport()
                expect(envelope).to_have_class(re.compile("story-envelope-cta--open"))
                action = envelope.locator("#realm-btn")
                destination = urljoin(page.url, action.get_attribute("href"))
                assert destination != page.url
                action.tap()
                page.wait_for_url(destination)
                data["touch_reveal_persists_and_link_opens"] = True
            return data
        finally:
            browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    mismatches = []
    for width in (1440,390):
        with ThreadPoolExecutor(2) as pool:
            runs = [pool.submit(capture,url,width,local) for url,local in ((args.local,True),(args.reference,False))]
            local, remote = [r.result() for r in runs]
        if args.output:
            for label,info in (("local",local),("reference",remote)):
                (args.output/f"{label}-{width}.json").write_text(json.dumps(info),encoding="utf8")
        for key in remote:
            if local[key] != remote[key]:
                mismatches.append((width,key))
                print(width,key,local[key],remote[key],flush=True)
    if mismatches:
        raise AssertionError(mismatches)
    print("Desktop and mobile exhibit grid, postcard pin, release, reverse scroll and letter matched.")
