"""Compare the public profile, its live status panel and the OpenCheck showcase in Edge."""
import argparse
import hashlib
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
from pathlib import Path
from urllib.parse import urljoin, urlsplit

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright


def geometry(page, selectors):
    return {s:page.locator(s).first.evaluate("""e=>{
        const c=getComputedStyle(e); return [e.offsetWidth,e.offsetHeight,c.fontSize,c.lineHeight,c.borderRadius]
    }""") for s in selectors}


def visit(url, width, local):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge", args=[
            "--disable-gpu", "--disable-partial-raster", "--disable-checker-imaging",
            "--run-all-compositor-stages-before-draw", "--force-color-profile=srgb",
        ])
        page = browser.new_page(viewport={"width":width,"height":900},has_touch=width<600)
        errors = []
        page.on("pageerror",lambda e: errors.append(str(e)))
        reports = []
        def status(route):
            reports.append(route.request.url)
            if len(reports)==2:
                route.fulfill(status=503,json={"message":"暂时离线"})
                return
            route.fulfill(json={"status":"online","os":"Linux","arch":"amd64","goVersion":"go1.22",
                                "cpuCores":4,"cpuPercent":37.5,"goroutines":25,"uptime":"两天","uptimeSecs":172800,
                                "memory":{"usedMB":1024,"totalMB":2048,"usedRatio":0.5},"vendor":"QA","region":"测试地区"})
        if local:
            def configured(route):
                response = route.fetch()
                markup = response.text()
                assert 'data-server-panel>' in markup
                route.fulfill(response=response,body=markup.replace('data-server-panel>','data-server-panel data-endpoint="/qa-server-info">'))
            page.route(url, configured)
        page.route("**/qa-server-info",status)
        page.route("**/api/server/info",status)
        page.clock.install()
        page.goto(url,wait_until="domcontentloaded")
        card=page.locator(".p-opencheck")
        card.wait_for()
        page.evaluate("document.fonts.ready")
        expect(page.locator(".server-hud-card")).to_have_count(4)
        expect(page.locator(".server-hud-primary").first).to_have_text("37.5%")
        result=geometry(page,[".hero-card",".hero-motto",".page-header",".section-head",".p-opencheck",
                              ".p-opencheck .project-cover",".marquee",".server-info-panel",".server-hud-card"])
        assert page.locator(".project").count()==4
        assert page.locator(".sakura-petal").count()==18
        if local:
            assert page.locator(".about-route-shadow img").evaluate_all("els=>Promise.all(els.map(img=>img.decode())).then(()=>true)")
        for row in page.locator(".marquee").all():
            track=row.locator(".marquee-track")
            assert track.evaluate("e=>parseFloat(e.style.getPropertyValue('--loop-offset'))<0 && e.scrollWidth>=e.parentElement.clientWidth*2")
        result["marquee animation"]=page.locator(".marquee-track").evaluate_all(
            "els=>els.map(e=>[getComputedStyle(e).animationName,getComputedStyle(e).animationDuration,getComputedStyle(e).animationDirection])")
        page.clock.fast_forward(10001)
        expect(page.locator(".server-info-panel")).to_contain_text("▲")
        page.clock.fast_forward(10001)
        expect(page.locator(".server-info-panel")).not_to_contain_text("▲")
        assert len(reports)>=3
        card.hover(position={"x":25,"y":28})
        assert card.evaluate("e=>parseFloat(e.style.getPropertyValue('--mx'))<20")
        page.mouse.move(1,1)
        expect(card).to_have_css("--mx","50%")
        card.focus()
        page.keyboard.press("Enter")
        expect(page.locator("h1")).to_have_text("OpenCheck")
        screenshot = page.locator(".overview-shot img")
        screenshot.evaluate("img=>img.decode()")
        image_url = screenshot.evaluate("img=>img.currentSrc")
        expected_file = "opencheck-mobile-home.png" if width<600 else "opencheck-home.png"
        assert urlsplit(image_url).path.endswith("/"+expected_file),image_url
        result.update(geometry(page,[".intro",".overview-shot",".details",".source-links",".screenshots",".credit"]))
        result["links"]=page.locator(".source-links a,.credit a").evaluate_all("a=>a.map(e=>[e.href,e.target,e.rel])")
        for i in range(2):
            anchor=page.locator(".screenshots figure a").nth(i)
            with page.expect_popup() as popup:
                anchor.click()
            original=popup.value
            original.wait_for_load_state("load")
            size=original.locator("img").evaluate("e=>[e.naturalWidth,e.naturalHeight]")
            assert size==[[2519,1384],[2533,1371]][i],size
            original.close()
        page.bring_to_front()
        for name in ["opencheck-LICENSE.txt","opencheck-source.json"]:
            href = page.locator(f'a[href*="{name}"]').get_attribute("href")
            res=page.request.get(urljoin(page.url,href))
            assert res.ok
            result[name]=hashlib.sha256(res.body()).hexdigest()
        page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
        page.mouse.move(0,0)
        shot=page.screenshot(animations="disabled")
        for _ in range(6):
            previous,shot=shot,page.screenshot(animations="disabled")
            if previous==shot:
                break
        page.locator(".topbar a").click()
        expect(card).to_be_visible()
        if local:
            assert urlsplit(page.url).query and "preview-theme" in page.url
            page.goto(url+"&project=no-such-entry")
            expect(card).to_be_visible()
            page.wait_for_function("!new URL(location.href).searchParams.has('project')")
            assert not errors,errors
        browser.close()
        return result,shot


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    parser.add_argument("--output",type=Path)
    args=parser.parse_args()
    differences=[]
    for width in (1440,390,599,600):
        with ThreadPoolExecutor(2) as pool:
            jobs=[pool.submit(visit,url,width,local) for url,local in ((args.local,True),(args.reference,False))]
            (actual,a),(expected,b)=[job.result() for job in jobs]
        diff={k:(actual.get(k),v) for k,v in expected.items() if actual.get(k)!=v}
        pixels=ImageChops.difference(Image.open(BytesIO(a)).convert("RGB"),Image.open(BytesIO(b)).convert("RGB"))
        print(width,diff,"showcase pixel differences:",sum(n for n,c in pixels.getcolors(width*900) if c!=(0,0,0)),flush=True)
        if args.output:
            args.output.mkdir(parents=True,exist_ok=True)
            for name,img in (("local",a),("reference",b)):
                (args.output/f"{name}-{width}.png").write_bytes(img)
        if diff or pixels.getbbox(): differences.append(width)
    assert not differences,differences
