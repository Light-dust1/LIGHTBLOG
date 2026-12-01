"""Compare the guide reader and its navigation against the deployed project gallery."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from pathlib import Path

from playwright.sync_api import expect, sync_playwright


def visit(url, width, screenshot=None, motion="reduce"):
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": width, "height": 850}, reduced_motion=motion)
        page.goto(url, wait_until="domcontentloaded")
        page.locator("#list-view").click()
        card = page.locator('[data-detail="project-guide"]')
        card.click()
        dialog = page.locator("#project-dialog")
        expect(dialog).to_be_visible()
        expect(dialog.locator("#reader-back")).to_be_focused()
        expect(dialog.locator(".detail-section")).to_have_count(6)
        # A font-display:swap stylesheet can finish its initial layout before all the guide's
        # unicode ranges are selected. Wait for the actual heading glyphs on both origins.
        dialog.evaluate("""async d => {
          const headings = d.querySelectorAll('#detail-title,.detail-section h3,.reader-toolbar-title');
          for (const el of headings) {
            const css=getComputedStyle(el);
            if(css.display==='none') continue;
            const faces=await document.fonts.load(css.fontWeight+' '+css.fontSize+' "Noto Serif SC"',el.textContent);
            if(!faces.length) throw Error('The guide web font stylesheet is unavailable');
          }
          await document.fonts.ready;
          await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
        }""")
        dialog.locator(".detail-cover").evaluate("img => img.decode()")
        if screenshot:
            dialog.screenshot(path=str(screenshot), animations="disabled")
        snapshot = dialog.evaluate("""d => Object.fromEntries(['.detail-toolbar','#project-detail',
            '.reader-file-label','.reader-overview','#detail-title','.detail-summary','.reader-preview',
            '.reader-facts','.reader-mobile-index','.detail-body','.detail-toc','.detail-section','.reader-end'
          ].map(selector => {
            const node = d.querySelector(selector), {x,y,width,height} = node.getBoundingClientRect();
            const css = getComputedStyle(node);
            return [selector, [x,y,width,height].map(Math.round).concat(css.display,css.fontSize,css.color)];
          }))""")
        snapshot["guide"] = dialog.locator(".reader-sections").inner_text()
        cover = dialog.locator(".detail-cover")
        snapshot["cover"] = cover.bounding_box()
        snapshot["cover bytes"] = sha256(page.request.get(cover.evaluate("i=>i.currentSrc")).body()).hexdigest()
        menu = dialog.locator("#reader-section-select")
        links = dialog.locator("[data-reader-link]")
        if menu.is_visible():
            menu.select_option("detail-section-3")
        else:
            links.nth(3).click()
        expect(links.nth(3)).to_have_attribute("aria-current", "location")
        expect(menu).to_have_value("detail-section-3")
        dialog.locator(".detail-section").nth(1).evaluate("""e=>{
          const d=e.closest('dialog'), box=e.getBoundingClientRect();
          d.scrollBy({top:box.y + box.height/2 - d.clientHeight*.34,behavior:'instant'});
        }""")
        expect(links.nth(1)).to_have_attribute("aria-current", "location")
        dialog.locator('[data-theme-choice="silver"]').click()
        expect(page.locator("html")).to_have_attribute("data-gallery-theme", "silver")
        snapshot["silver"] = dialog.locator(".detail-section h3").first.evaluate("e=>getComputedStyle(e).color")
        page.keyboard.press("Escape")
        expect(dialog).not_to_be_visible()
        expect(card).to_be_focused()
        card.click()
        dialog.locator("[data-guide-browse]").click()
        expect(page.locator("#project-search")).to_be_focused()
        browser.close()
        return snapshot


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--output", type=Path, help="Save the two viewport screenshots for each width.")
    parser.add_argument("--motion", choices=["reduce", "no-preference"], default="reduce")
    args = parser.parse_args()
    failures = []
    for width in [390, 800, 1440]:
        with ThreadPoolExecutor(2) as pool:
            if args.output:
                args.output.mkdir(exist_ok=True, parents=True)
            local, remote = [pool.submit(visit, url, width,
                                         args.output / f"{label}-{width}.png" if args.output else None, args.motion)
                             for label, url in (("local", args.local), ("reference", args.reference))]
            a, b = local.result(), remote.result()
        diff = {k: (a[k], v) for k, v in b.items() if a[k] != v}
        if args.output:
            from math import ceil, floor
            from PIL import Image, ImageChops
            images = [Image.open(args.output / f"{label}-{width}.png").convert("RGB") for label in ("local", "reference")]
            pixels = ImageChops.difference(*images)
            bounds = pixels.getbbox()
            if bounds:
                cover = a["cover"]
                region = (floor(cover["x"]), floor(cover["y"]), ceil(cover["x"] + cover["width"]),
                          ceil(cover["y"] + cover["height"]))
                print(width, "pixel difference bounds", bounds, "cover bounds", region, flush=True)
                pixels.paste((0, 0, 0), region)
                if outside := pixels.getbbox():
                    diff["pixel differences outside the byte-checked cover"] = outside
        print(width, {k: (vals if k != "guide" else "text differs") for k, vals in diff.items()}, flush=True)
        if diff:
            failures.append(width)
    assert not failures, failures
