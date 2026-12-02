"""Sample the running reference and Halo with the same browser clock and CSS animation times."""
import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright


SIGNATURE = """svg => {
  const paths = [...svg.querySelectorAll('path.hero-wordmark-glyph')];
  const inverse = svg.getScreenCTM().inverse();
  return paths.map(path => {
    const matrix = inverse.multiply(path.getScreenCTM()), length = path.getTotalLength();
    const points = Array.from({length:33}, (_, i) => {
      const pt = path.getPointAtLength(length * i / 32).matrixTransform(matrix);
      return [pt.x, pt.y];
    });
    const animations = path.getAnimations();
    const frames = [0, 180, 480, 840, 1540, 2100, 3300].map(time => {
      for (const anim of animations) { anim.pause(); anim.currentTime = time; }
      const css = getComputedStyle(path);
      return [Number(css.opacity), Number(css.fillOpacity), parseFloat(css.strokeDashoffset) / length];
    });
    return {points, frames};
  });
}"""

# Sample both sites with the same signature and cover positions.
def reference_home(route):
    response = route.fetch()
    body, count = re.subn(r'(<span class="hero-signature">)[^<]*(</span>)',
                          r'\g<1>taozhiyo\g<2>', response.text(), count=1)
    assert count == 1
    body = re.sub(r'\bdata-cover-order="[^"]+"', 'data-cover-order="1,2,3,4"', body, count=1)
    route.fulfill(response=response, body=body)


def screenshot_still(page, destination, crop):
    previous = None
    for _ in range(8):
        frame = page.screenshot(clip=crop)
        if frame == previous:
            destination.write_bytes(frame)
            return
        previous = frame
    raise AssertionError(f"Compositor did not settle for {destination.name}")


def capture(url, width, local, output):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge", args=["--disable-gpu", "--force-color-profile=srgb"])
        try:
            page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 768)
            if local:
                page.route(url, reference_home)
            page.clock.install(time="2026-12-01T00:00:00Z")
            page.goto(url, wait_until="domcontentloaded")
            mark = page.locator(".hero-wordmark--ready")
            expect(mark).to_have_attribute("aria-label", "taozhiyo", timeout=30000)
            signature = mark.locator("svg").evaluate(SIGNATURE)
            result = {}
            clips = []
            for top in (0, 80, 160, 240, 320, 430, 160, 0):
                page.evaluate("y=>window.scrollTo({top:y,behavior:'instant'})", top)
                if clips:
                    page.wait_for_function("""old =>
                        getComputedStyle(document.querySelector('#video-frame')).clipPath !== old""", arg=clips[-1][1])
                clips.append(page.locator("#video-frame").evaluate("""e=>[window.scrollY,
                    getComputedStyle(e).clipPath,getComputedStyle(e).borderRadius]"""))
            assert len({row[1] for row in clips}) >= 5, clips
            result["scroll"] = clips
            opener = page.get_by_role("button", name="切换首页封面")
            opener.click()
            page.wait_for_function("document.querySelectorAll('.fan-leaf__button:not(:disabled)').length === 4")
            page.locator(".cover-picker").evaluate("el=>Promise.all([...el.querySelectorAll('img')].map(i=>i.decode()))")
            # Reopen with all four images decoded on both sites. Cold-load/retry is tested separately.
            page.get_by_role("button", name="关闭封面选择").click()
            opener.click()
            page.locator(".cover-picker").evaluate("el=>Promise.all([...el.querySelectorAll('img')].map(i=>i.decode()))")
            page.clock.pause_at("2026-12-01T00:05:00Z")
            page.clock.run_for(128)
            if width >= 768:
                result["tassel"] = page.locator(".fan-tassel").evaluate("""el => {
                    const a = el.getAnimations()[0]; a.pause();
                    return [0, 150, 315, 585, 900].map(t => {
                        a.currentTime = t; return getComputedStyle(el).transform;
                    });
                }""")
            leaf = page.locator('.fan-leaf__button[data-cover-index="3"]')
            # Keyboard focus and hover use the same preview transition. Force initial style resolution
            # before focus so both transitions are available even on very fast machines.
            leaf.evaluate("e=>e.parentNode.offsetWidth")
            leaf.focus()
            expect(page.locator(".cover-quadrants")).to_have_attribute("data-highlight-index", "3")
            if width >= 768:
                result["highlight"] = page.evaluate("""() => {
                  const leaf = document.querySelector('.fan-leaf.is-preview');
                  const quad = document.querySelector('.cover-quadrants__panel.is-lit');
                  const anims = [leaf,quad].flatMap(el => el.getAnimations());
                  const frames = [0,80,160,240,320].map(t => {
                    for (const anim of anims) { anim.pause(); anim.currentTime = t; }
                    return [getComputedStyle(leaf).width, getComputedStyle(quad).filter];
                  });
                  for (const anim of anims) anim.finish();
                  return frames;
                }""")
            page.clock.run_for(128)
            if output and width >= 768:
                # Exclude the configurable site name in the header. Compare the actual fan and quadrants.
                crop = {"x":0, "y":90, "width":width, "height":720}
                label = "local" if local else "reference"
                page.locator(".cover-picker").evaluate("""el => {
                    for (const a of el.getAnimations({subtree:true})) a.finish();
                }""")
                screenshot_still(page, output/f"{label}-fan.png", crop)
            if width < 768:
                box = leaf.bounding_box()
                page.touchscreen.tap(box["x"] + box["width"]/2, box["y"] + box["height"]/2)
            else:
                leaf.evaluate("e=>e.click()")
            if width >= 768:
                reveal = page.locator(".cover-picker__reveal")
                expect(reveal).to_be_attached()
                # CSS transitions run on the compositor clock. Synchronize their start with GSAP.
                page.locator(".cover-picker").evaluate("""el => {
                    for (const a of el.getAnimations({subtree:true})) {
                        if (a instanceof CSSTransition || a.animationName === 'cover-fan-petal') {
                            a.pause(); a.currentTime=0;
                        }
                    }
                }""")
                previous = 0
                frames = []
                for elapsed in (0, 80, 160, 256, 352, 448, 528, 608, 672):
                    if elapsed > previous:
                        page.clock.run_for(elapsed - previous)
                    frames.append(reveal.evaluate("""(el,time)=>{
                        for (const a of el.closest('dialog').getAnimations({subtree:true})) {
                            if (a instanceof CSSTransition) a.currentTime=time;
                        }
                        const petals = [...document.querySelectorAll('.cover-picker__petal-burst i')].map(p=>{
                            const a=p.getAnimations()[0]; a.pause(); a.currentTime=time;
                            const style=getComputedStyle(p);return [style.opacity,style.transform];
                        });
                        return [el.style.width,el.style.height,el.style.transform,el.style.clipPath,petals];
                    }""", elapsed))
                    if output and elapsed == 352:
                        screenshot_still(page, output/f"{label}-projection.png", crop)
                    previous = elapsed
                result["projection"] = frames
                page.clock.run_for(64)
            expect(page.locator(".cover-picker")).to_have_count(0)
            # Both implementations expose the applied cover in the rendered hero image.
            src = page.locator("#bg-image").get_attribute("src")
            assert "hero-3" in src, src
            expect(opener).to_be_focused()
            return result, signature
        finally:
            browser.close()


def compare(observed, expected):
    local, local_sig = observed
    remote, remote_sig = expected
    for group in remote:
        assert local[group] == remote[group], (group, local[group], remote[group])
    assert len(local_sig) == len(remote_sig) == 8
    worst_point = worst_frame = 0
    for left, right in zip(local_sig, remote_sig):
        for a, b in zip(left["points"], right["points"]):
            worst_point = max(worst_point, abs(a[0]-b[0]), abs(a[1]-b[1]))
        for a, b in zip(left["frames"], right["frames"]):
            worst_frame = max(worst_frame, *(abs(x-y) for x, y in zip(a,b)))
    assert worst_point == 0 and worst_frame == 0, (worst_point, worst_frame)
    return {"matched":list(remote), "glyph_point_max_svg_units":worst_point, "glyph_animation_max_delta":worst_frame}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    if args.output:
        args.output.mkdir(parents=True, exist_ok=True)
    for width in (1440, 390):
        with ThreadPoolExecutor(2) as pool:
            runs = [pool.submit(capture, url, width, local, args.output) for url, local in
                    [(args.local, True), (args.reference, False)]]
            results = [run.result() for run in runs]
        if args.output:
            for label, result in zip(("local","reference"), results):
                (args.output / f"{label}-{width}.json").write_text(json.dumps(result), encoding="utf8")
        print(width, compare(*results), flush=True)
        if args.output and width >= 768:
            for name in ("fan","projection"):
                with Image.open(args.output/f"local-{name}.png") as a, Image.open(args.output/f"reference-{name}.png") as b:
                    diff = ImageChops.difference(a.convert("RGB"), b.convert("RGB"))
                    total = a.width*a.height
                    pixels = sum(count for count,color in diff.getcolors(total) if color != (0,0,0))
                    print(f"{name} different pixels: {pixels}/{total}", flush=True)
                    if pixels:
                        diff.save(args.output/f"difference-{name}.png")
                        raise AssertionError(f"{name}: {pixels} rendered pixels differ")
