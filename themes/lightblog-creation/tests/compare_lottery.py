"""Exercise the reference arcade and the Halo theme with controlled wallpaper images."""
import argparse
import io
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import parse_qs, urlsplit

from PIL import Image
from playwright.sync_api import expect, sync_playwright


def bitmap(size):
    data = io.BytesIO()
    Image.new("RGB", size, "#d8c1ac").save(data, format="PNG")
    return data.getvalue()


def force(page, code):
    page.locator(".source-tool-chip--cheat").click()
    field = page.locator(".source-cheat-card input")
    field.fill(code)
    page.get_by_role("button", name="Set Number").click()
    expect(page.locator(".source-reels")).to_have_class(re.compile("is-spinning"))
    expect(page.locator(".wallpaper-prize-card")).to_be_visible()
    assert "".join(page.locator(".source-reel-card > span").all_text_contents()) == code


def close_result(page):
    page.locator(".wallpaper-prize-close").click()


def style(page, selector):
    return page.locator(selector).first.evaluate("""e=>{
        const css=getComputedStyle(e);
        return [e.offsetWidth,e.offsetHeight,css.fontSize,css.fontWeight,css.lineHeight,
            css.color,css.borderTop,css.backgroundColor,css.padding];
    }""")


def capture(url, width, local):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        try:
            page = browser.new_page(viewport={"width":width,"height":860},has_touch=width<768)
            errors, api_queries = [], []
            page.on("pageerror", lambda e: errors.append(str(e)))
            origin = urlsplit(url)
            base = f"{origin.scheme}://{origin.netloc}"
            original = bitmap((600,900))
            preview = bitmap((200,300))
            if local:
                def set_endpoint(route):
                    response = route.fetch()
                    html, count = re.subn(r'(<section id="draw"[^>]*?)(?: data-wallpaper-endpoint="[^"]*")?>',
                                          r'\g<1> data-wallpaper-endpoint="/qa-api?album=summer">', response.text(),count=1)
                    assert count == 1
                    route.fulfill(response=response,body=html)
                page.route(url,set_endpoint)
            def wallpaper(route):
                api_queries.append(parse_qs(urlsplit(route.request.url).query))
                route.fulfill(json={"item":{"url":base+"/qa-wall/original.png","previewUrl":base+"/qa-wall/preview.png","author":"QA"}})
            page.route("**/api/v1/wallpapers/draw*",wallpaper)
            page.route("**/qa-api*",wallpaper)
            page.route("**/qa-wall/preview.png",lambda route: route.fulfill(content_type="image/png",body=preview))
            page.context.route("**/qa-wall/original.png",lambda route: route.fulfill(content_type="image/png",body=original))
            page.goto(url,wait_until="domcontentloaded")
            shell = page.locator(".source-arcade-shell")
            shell.scroll_into_view_if_needed()
            result = {k:style(page,k) for k in (".source-arcade-shell",".source-digit-card",".source-manual-book",".source-tool-chip")}
            page.locator(".source-manual-book").click()
            expect(page.locator(".source-manual-page h3")).to_have_text("抽奖魔法书")
            result["manual close"] = style(page,".source-tool-close")
            page.locator(".source-tool-close").click()
            history = page.locator(".source-tool-chip").first
            history.click()
            expect(page.locator(".source-history-empty")).to_be_visible()
            page.locator(".source-tool-close").click()
            lever = page.locator(".source-arcade-lever button")
            if not lever.is_visible(): lever = page.locator(".source-arcade-draw-btn")
            lever.click()
            lever.evaluate("button=>button.click()")
            expect(page.locator(".wallpaper-prize-card h3")).to_have_text("Homepage Learning Reference")
            expect(history.locator("strong")).to_have_text("1")
            result["source close"] = style(page,".wallpaper-prize-close")
            close_result(page)
            force(page,"665")
            expect(page.locator(".wallpaper-prize-card h3")).to_have_text("Blog Subpage Source")
            close_result(page)
            lever.click()
            expect(page.locator(".wallpaper-prize-card h3")).to_have_text("Blog Subpage Source")
            close_result(page)
            for code in ["000","332","333","666","998","999"]:
                force(page,code)
                if int(code)<666:
                    expect(page.locator(".wallpaper-prize-card h3")).to_have_text(
                        "Homepage Learning Reference" if int(code)<333 else "Blog Subpage Source")
                else:
                    image = page.locator(".wallpaper-prize-media img.is-loaded")
                    expect(image).to_be_visible()
                    expect(page.locator(".wallpaper-prize-card")).to_have_class(re.compile("is-portrait-result"))
                    result["portrait"] = style(page,".wallpaper-prize-media")
                    assert api_queries[-1].get("source") == (["api"] if code=="999" else None)
                    if local:
                        assert api_queries[-1].get("album")==["summer"]
                        if code=="999":
                            with page.expect_popup() as popup:
                                page.get_by_role("link",name="打开壁纸原图").click()
                            original_page=popup.value
                            expect(original_page.locator("img")).to_be_visible()
                            assert original_page.url==base+"/qa-wall/original.png"
                            assert original_page.locator("img").evaluate("el=>[el.naturalWidth,el.naturalHeight]")==[600,900]
                            original_page.close()
                close_result(page)
            expect(history.locator("strong")).to_have_text("8")
            history.click()
            items = page.locator(".source-history-list button")
            assert items.locator("span").all_text_contents()[:6]==["999","998","666","333","332","000"]
            calls = len(api_queries)
            items.first.click()
            expect(page.locator(".wallpaper-prize-media img.is-loaded")).to_be_visible()
            assert len(api_queries)==calls
            if local: assert not errors, errors
            return result
        finally:
            browser.close()


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args=parser.parse_args()
    for width in (1440,390):
        with ThreadPoolExecutor(2) as pool:
            jobs=[pool.submit(capture,u,width,local) for u,local in [(args.local,True),(args.reference,False)]]
            observed,expected=[job.result() for job in jobs]
        diff={k:(observed[k],value) for k,value in expected.items() if observed[k]!=value}
        assert not diff,(width,diff)
        print(f"{width}px: source draws, number boundaries, portrait fitting, original, history and control styles passed.",flush=True)
