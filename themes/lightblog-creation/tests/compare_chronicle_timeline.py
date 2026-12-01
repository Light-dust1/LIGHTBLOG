"""Compare live reference records against the same editorial inputs in a Halo theme preview."""
import argparse
import json
import re
from io import BytesIO
from urllib.parse import urlsplit

from PIL import Image, ImageChops
from playwright.sync_api import expect, sync_playwright


def read_records(page):
    return page.locator("[data-record]").evaluate_all(r"""nodes => nodes.map(el => {
      const text = s => el.querySelector(s)?.textContent || '';
      const img = el.querySelector('.record-image img');
      return {id: el.id, kind: /chronicle-record--(\w+)/.exec(el.className)[1],
        date: el.querySelector('time').dateTime, short: text('h2'), note: text('.record-summary'),
        summary: text('details p'), tags: [...el.querySelectorAll('.record-tags li')].map(e=>e.textContent),
        snapshot: img?.src || '', alt: img?.alt || '', caption: text('figcaption'),
        layout: el.querySelector('.record-memory') ? 'portrait' : 'landscape',
        quote: text('blockquote p'), credit: text('blockquote small'),
        minutes: Number(text('.record-bottom span').match(/\d+/)[0])};
    })""")


def bind_fixture(page, zh, en):
    # Only this browser response is modified. The installed theme still renders its real components.
    seed = """const fixture = document.querySelector('#chronicle-data');
      fixture.dataset.site = 'TAOZHIYY'; fixture.content.replaceChildren();
      for(const item of INPUT){
        const a=document.createElement('a'); const {tags, minutes, ...fields}=item;
        Object.assign(a.dataset,fields,{translation:item.id+'-en',sortSlug:item.id});
        const title=document.createElement('span'); title.textContent=item.short; a.append(title);
        for(const name of tags){const i=document.createElement('i'); i.dataset.name=name; a.append(i);}
        fixture.content.append(a);
      }
    """.replace("INPUT", json.dumps(zh))

    def module(route):
        response = route.fetch()
        route.fulfill(response=response, body=seed + response.text())

    page.route(re.compile(r"/assets/chronicle\.js(?:\?|$)"), module)
    page.route("**/api.content.halo.run/v1alpha1/posts?*", lambda route: route.fulfill(json={"items": [
        {"metadata": {"name": e["id"] + "-en", "annotations": {"lightblog.run/chronicle-" + k: e[k]
         for k in ("short", "note", "alt", "caption", "quote", "credit")}},
         "spec": {"title": e["short"]}, "status": {"excerpt": e["summary"]}} for e in en]}))
    minutes = {e["id"]: e["minutes"] for e in zh}
    page.route("**/api.content.halo.run/v1alpha1/posts/*", lambda route: route.fulfill(json={
        "content": {"content": "<p>" + "word " * (300 * minutes[urlsplit(route.request.url).path.split("/")[-1]]) + "</p>"}}))


def measure(page, width, lang):
    filters = page.locator(".chronicle-filters button")
    buttons = filters.all_text_contents()
    filters.nth(1).click()
    filtered = page.locator("[data-record]").evaluate_all("nodes=>nodes.map(e=>[e.id,e.querySelector('.record-number').textContent])")
    page.locator(".chronicle-tools > button").click()
    assert page.locator("[data-record]").first.get_attribute("id") == filtered[-1][0]
    page.locator(".chronicle-tools > button").click()
    filters.first.click()
    q = page.get_by_role("searchbox")
    q.fill("不存在的档案记录")
    expect(page.locator(".chronicle-empty")).to_be_visible()
    page.locator(".chronicle-empty button").click()
    # Test both languages in each search mode.
    matches = []
    for query in ["折扇", "Four covers unfold"]:
        q.fill(query)
        expect(page.locator("[data-record]")).to_have_count(1)
        matches.append(page.locator("[data-record]").get_attribute("id"))
    page.locator(".chronicle-search button").click()
    first = page.locator(".record-content").first
    first.locator("summary").click()
    expect(first.locator("details p")).to_be_visible()
    first.locator("summary").click()
    portrait = page.locator(".record-memory")
    portrait.locator(".record-image-button").click()
    dialog = page.locator("dialog[open]")
    expect(dialog).to_be_visible()
    dialog.locator("img").evaluate("e=>e.decode()")
    lightbox = [dialog.get_attribute("aria-label"), dialog.locator("p").text_content(),
                dialog.evaluate("e=>[e.offsetWidth,e.offsetHeight]"), page.evaluate("document.body.style.overflow")]
    page.keyboard.press("Escape")
    expect(dialog).to_have_count(0)
    expect(portrait.locator(".record-image-button")).to_be_focused()
    page.evaluate("document.activeElement.blur(); document.fonts.ready")
    card = page.locator(".record-content").first
    card.evaluate("e=>e.scrollIntoView({behavior:'instant',block:'center'})")
    expect(card.locator(".record-bottom span")).to_contain_text(re.compile(r"\d"))
    page.mouse.move(0, 0)
    dimensions = page.evaluate("""()=>Object.fromEntries(['.chronicle-intro','.chronicle-toolbar','.record-content',
      '.record-tags','.record-notes','.record-image','.record-memory','blockquote'].map(s=>{
        const n=document.querySelector(s),r=n.getBoundingClientRect();
        return [s,[r.x,r.y+scrollY,r.width,r.height].map(Math.round)];
      }))""")
    screenshot = card.screenshot(animations="disabled")
    return (buttons, filtered, matches, lightbox, dimensions), Image.open(BytesIO(screenshot)).convert("RGB")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    with sync_playwright() as p:
        browser = p.chromium.launch(channel="msedge")
        ref = browser.new_page(reduced_motion="reduce")
        ref.goto(args.reference, wait_until="domcontentloaded")
        ref.locator("[data-record]").first.wait_for()
        zh = read_records(ref)
        ref.get_by_role("button", name="Switch to English").click()
        en = read_records(ref)
        ref.get_by_role("button", name="切换到中文").click()
        local = browser.new_page(reduced_motion="reduce")
        bind_fixture(local, zh, en)
        local.goto(args.local, wait_until="domcontentloaded")
        for width in [390, 800, 1440]:
            for page in [ref, local]:
                page.set_viewport_size({"width": width, "height": 950})
            for lang in ["zh", "en"]:
                results = [measure(page, width, lang) for page in [ref, local]]
                (a, ai), (b, bi) = results
                for i, name in enumerate(["filters", "category sort", "search", "lightbox", "layout"]):
                    assert a[i] == b[i], (width, lang, name, a[i], b[i])
                assert ai.size == bi.size, (width, lang, ai.size, bi.size)
                assert not (bounds := ImageChops.difference(ai, bi).getbbox()), (width, lang, bounds)
                print(width, lang, "records, actions, dimensions and card pixels matched", flush=True)
                for page in [ref, local]:
                    page.get_by_role("button", name="Switch to English" if lang == "zh" else "切换到中文").click()
        browser.close()
