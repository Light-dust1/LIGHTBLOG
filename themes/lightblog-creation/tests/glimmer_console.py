"""Exercise published album bodies and photo notes through the real Halo settings and public API."""
import re
from playwright.sync_api import expect


def verify_glimmer(console, visitor, base, publish, category):
    folder = "/themes/theme-lightblog-creation/assets/covers/"
    photos = [("02.webp", "窗边"), ("01.webp", "湖面"), ("04.webp", "星空"), ("03.webp", "树林")]
    images = "".join(f'<figure><img src="{folder}{filename}" alt="{alt}"></figure>' for filename, alt in photos)
    category("glimmer-qa-albums", "相册验收")
    category("glimmer-qa-notes", "碎语验收")
    publish("post", "Post", "posts", "glimmer-qa-album", "四张照片", body=images,
            categories=["glimmer-qa-albums"], tags=[])
    publish("post", "Post", "posts", "glimmer-qa-note", "日常记录",
            body="<p>第一行<br>第二行</p><p>第三行</p>" + images,
            categories=["glimmer-qa-notes"], tags=[])
    for slug in ("gallery", "moments"):
        publish("page", "SinglePage", "singlepages", slug, "浮光集旧入口", template="page_glimmer_alias.html")
    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="个人栏目设置").click()
    for field, value in [("相册分类", "相册验收"), ("碎语分类", "碎语验收")]:
        row = console.locator(".formkit-outer").filter(has=console.get_by_text(field, exact=True))
        row.locator("input").fill(value)
        console.locator(".post-category-dropdown:visible").get_by_text(value, exact=True).click()
    with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
        console.get_by_role("button", name="保存", exact=True).click()
    assert saved.value.ok
    for width, columns in [(390, "1"), (800, "2"), (1440, "3")]:
        visitor.set_viewport_size({"width": width, "height": 860})
        assert visitor.goto(base + "/?channel=glimmer").ok
        card = visitor.get_by_role("link", name="打开四张照片相册")
        card.scroll_into_view_if_needed()
        expect(card).to_have_text("四张照片 [4]")
        expect(card.locator("img")).to_have_attribute("src", base + folder + "02.webp")
        note = visitor.locator(".glimmer-note")
        note.scroll_into_view_if_needed()
        expect(note.locator(".glimmer-note-lines p")).to_have_text(["第一行", "第二行", "第三行"])
        expect(note.locator("figure img")).to_have_attribute("alt", "窗边")
        expect(note.locator("time")).to_have_attribute("datetime", re.compile(r"\d{4}-\d\d-\d\d"))
        assert note.locator("figure img").evaluate("img=>img.decode().then(()=>img.naturalWidth>0)")
        card.click()
        gallery = visitor.locator(".album-view section:has(figure)")
        expect(gallery).to_have_css("column-count", columns)
        expect(gallery.locator("figcaption span:last-child")).to_have_text(["01", "02", "03", "04"])
        assert gallery.locator("img").evaluate_all("imgs=>imgs.map(i=>i.alt)") == [alt for _, alt in photos]
        assert gallery.locator("img").evaluate_all("imgs=>imgs.map(i=>i.loading)") == ["eager"] * 3 + ["lazy"]
        expect(visitor.locator(".album-view header:visible")).to_contain_text("4 Frames")
        visitor.locator(".album-view header:visible a").click()
        expect(card).to_be_visible()
    for alias in ("/gallery", "/moments", "/?channel=album&album=absent", "/?channel=moments", "/?channel=gallery"):
        visitor.goto(base + alias)
        visitor.wait_for_url(base + "/?channel=glimmer")
        expect(visitor.locator(".glimmer-page-hero h1")).to_have_text("浮光集")
    print("Published album, photo count and order, responsive columns, multiline photo note and legacy entry points passed.", flush=True)
