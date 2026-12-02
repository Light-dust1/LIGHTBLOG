"""Exercise published album bodies and photo notes through the real Halo settings and public API."""
import re
from playwright.sync_api import expect


def verify_glimmer(console, visitor, base, publish, category):
    folder = "/themes/theme-lightblog-creation/assets/covers/"
    photos = [("02.webp", "窗边"), ("01.webp", "湖面"), ("04.webp", "星空"), ("03.webp", "树林")]
    images = "".join(f'<figure><img src="{folder}{filename}" alt="{alt}"></figure>' for filename, alt in photos)
    category("glimmer-qa-albums", "相册验收")
    category("glimmer-qa-notes", "碎语验收")
    album_name = "glimmer-qa-album"
    publish("post", "Post", "posts", album_name, "四张照片", body=images,
            categories=["glimmer-qa-albums"], tags=[])
    note_name = "glimmer-qa-note"
    note_images = images.replace('src="/themes/', 'src="../themes/', 1)
    publish("post", "Post", "posts", note_name, "日常记录",
            body="<p>第一行<br>第二行</p><p>第三行</p>" + note_images,
            categories=["glimmer-qa-notes"], tags=[], publishTime="2025-12-31T16:30:00Z", pinned=True)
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

    def set_album_appearance(label, tone, eyebrow):
        console.goto(base + "/console/posts/editor?name=" + album_name)
        console.get_by_role("button", name="设置", exact=True).click()
        console.get_by_label("浮光集 · 相册编号行", exact=True).fill(eyebrow)
        field = console.locator(".formkit-outer").filter(has=console.get_by_text("浮光集 · 相册配色", exact=True))
        field.locator(".select-container").click()
        console.locator(".select-container-dropdown:visible").get_by_text(label, exact=True).click()
        console.get_by_role("dialog").get_by_role("button", name="保存", exact=True).click()
        console.wait_for_function("""async ({url, tone, eyebrow}) => {
          const result = await fetch(url, {cache:'no-store', credentials:'omit'});
          if (!result.ok) return false;
          const annotations = (await result.json()).metadata?.annotations;
          return annotations?.['lightblog.run/album-tone'] === tone &&
                 annotations?.['lightblog.run/album-eyebrow'] === eyebrow;
        }""", arg={"url": base + "/apis/api.content.halo.run/v1alpha1/posts/" + album_name,
                     "tone": tone, "eyebrow": eyebrow})

    set_album_appearance("粉白", "pink", "Anime Archive 02")
    console.goto(base + "/console/posts/editor?name=" + note_name)
    console.get_by_role("button", name="设置", exact=True).click()
    console.get_by_label("浮光集 · 碎语类型", exact=True).fill("心愿")
    console.get_by_label("浮光集 · 碎语配图替代文字", exact=True).fill("窗边的晨光")
    tone = console.locator(".formkit-outer").filter(has=console.get_by_text("浮光集 · 碎语卡片样式", exact=True))
    tone.locator(".select-container").click()
    console.locator(".select-container-dropdown:visible").get_by_text("水彩", exact=True).click()
    console.get_by_role("dialog").get_by_role("button", name="保存", exact=True).click()
    public_post = base + "/apis/api.content.halo.run/v1alpha1/posts/" + note_name
    console.wait_for_function("""async url => {
      const result = await fetch(url, {cache:'no-store', credentials:'omit'});
      if (!result.ok) return false;
      const annotations = (await result.json()).metadata?.annotations;
      return annotations?.['lightblog.run/glimmer-tone'] === 'watercolor' &&
             annotations?.['lightblog.run/glimmer-type'] === '心愿' &&
             annotations?.['lightblog.run/glimmer-photo-alt'] === '窗边的晨光';
    }""", arg=public_post)
    newer_name = "glimmer-qa-new-note"
    publish("post", "Post", "posts", newer_name, "新记",
            body="<p>新纪录</p>", cover=folder + "03.webp",
            categories=["glimmer-qa-notes"], tags=[], publishTime="2026-01-02T00:30:00Z")
    def is_album_visit(response):
        return (response.url == base + "/apis/api.halo.run/v1alpha1/trackers/counter"
                and response.request.method == "POST" and response.request.post_data_json.get("name") == album_name)

    recorded_visits = []

    def record_album_visit(response):
        if is_album_visit(response):
            recorded_visits.append(response)

    visitor.on("response", record_album_visit)
    for width, columns in [(390, "1"), (800, "2"), (1440, "3")]:
        visitor.set_viewport_size({"width": width, "height": 860})
        assert visitor.goto(base + "/?channel=glimmer").ok
        card = visitor.get_by_role("link", name="打开四张照片相册")
        card.scroll_into_view_if_needed()
        expect(card).to_have_text("四张照片 [4]")
        expect(card.locator("img")).to_have_attribute("src", base + folder + "02.webp")
        notes = visitor.locator(".glimmer-note")
        expect(notes.locator(".glimmer-note-meta span")).to_have_text(["新记", "心愿"])
        expect(notes.locator(".glimmer-note-meta a")).to_have_count(0)
        expect(notes.first).to_have_class(re.compile(r"\bglimmer-note--rainbow\b"))
        expect(notes.first.locator("figure img")).to_have_attribute("alt", "新记")
        note = notes.nth(1)
        note.scroll_into_view_if_needed()
        expect(note).to_have_class(re.compile(r"\bglimmer-note--watercolor\b"))
        expect(note).to_have_css("--note-accent", "144, 211, 197")
        expect(note.locator(".glimmer-note-lines p")).to_have_text(["第一行", "第二行", "第三行"])
        expect(note.locator("figure img")).to_have_attribute("src", base + folder + "02.webp")
        expect(note.locator("figure img")).to_have_attribute("alt", "窗边的晨光")
        expect(note.locator("time")).to_have_attribute("datetime", "2026-01-01")
        expect(note.locator("time")).to_have_text("2026 · 1.1")
        assert note.locator("figure img").evaluate("img=>img.decode().then(()=>img.naturalWidth>0)")
        visitor.evaluate("window.initialAlbumPlayer = document.querySelector('nav audio')")
        with visitor.expect_response(is_album_visit) as first_visit:
            card.click()
        assert first_visit.value.ok
        gallery = visitor.locator(".album-view section:has(figure)")
        expect(gallery).to_have_css("column-count", columns)
        album_url = visitor.url
        expect(gallery.locator("figcaption span:last-child")).to_have_text(["01", "02", "03", "04"])
        assert gallery.locator("img").evaluate_all("imgs=>imgs.map(i=>i.alt)") == [alt for _, alt in photos]
        assert gallery.locator("img").evaluate_all("imgs=>imgs.map(i=>i.loading)") == ["eager"] * 3 + ["lazy"]
        album_header = visitor.locator(".album-view header:visible")
        expect(album_header).to_contain_text("4 Frames")
        expect(album_header.locator("p.font-general")).to_have_text("Anime Archive 02")
        expect(visitor.locator(".album-view .bg-gradient-to-br")).to_have_css(
            "background-image", "linear-gradient(to right bottom, rgb(255, 248, 241), rgb(255, 234, 244), rgb(246, 251, 255))")
        assert visitor.evaluate("window.initialAlbumPlayer && window.initialAlbumPlayer === document.querySelector('nav audio')")
        visitor.go_back(wait_until="commit")
        expect(card).to_be_visible()
        with visitor.expect_response(is_album_visit) as history_visit:
            visitor.go_forward(wait_until="commit")
        assert history_visit.value.ok
        expect(visitor).to_have_url(album_url)
        expect(album_header.locator("p.font-general")).to_have_text("Anime Archive 02")
        visitor.locator(".album-view header:visible a").click()
        expect(card).to_be_visible()
        assert visitor.evaluate("window.initialAlbumPlayer && window.initialAlbumPlayer === document.querySelector('nav audio')")
    set_album_appearance("薄荷", "mint", "Anime Archive 03")
    with visitor.expect_response(is_album_visit) as direct_visit:
        assert visitor.goto(album_url).ok
    assert direct_visit.value.ok
    expect(visitor.locator(".album-view header:visible p.font-general")).to_have_text("Anime Archive 03")
    expect(visitor.locator(".album-view .bg-gradient-to-br")).to_have_css(
        "background-image", "linear-gradient(to right bottom, rgb(246, 251, 255), rgb(236, 255, 247), rgb(255, 248, 241))")
    expect(visitor.locator('script[src$="/halo-tracker.js"]')).to_have_count(0)
    visitor.evaluate("localStorage.setItem('haloTracker.disabled', 'true')")
    try:
        assert visitor.reload().ok
        expect(visitor.locator(".album-view header:visible p.font-general")).to_have_text("Anime Archive 03")
        visitor.wait_for_load_state("networkidle")
        assert len(recorded_visits) == 7, len(recorded_visits)
    finally:
        visitor.evaluate("localStorage.removeItem('haloTracker.disabled')")
        visitor.remove_listener("response", record_album_visit)
    for alias in ("/gallery", "/moments", "/?channel=album&album=absent", "/?channel=moments", "/?channel=gallery"):
        visitor.goto(base + alias)
        visitor.wait_for_url(base + "/?channel=glimmer")
        expect(visitor.locator(".glimmer-page-hero h1")).to_have_text("浮光集")

    # Keep the shared note and blog index fixtures in their expected state for the next checks.
    unpinned = console.request.patch(base + "/apis/content.halo.run/v1alpha1/posts/" + note_name,
                                     headers={"Content-Type": "application/json-patch+json"},
                                     data=[{"op": "replace", "path": "/spec/pinned", "value": False}])
    assert unpinned.ok, unpinned.text()
    unpublished = console.request.put(base + "/apis/api.console.halo.run/v1alpha1/posts/" + newer_name + "/unpublish")
    assert unpublished.ok, unpublished.text()
    visitor.wait_for_function("""async ({original, newer}) => {
      const options = {cache: 'no-store', credentials: 'omit'};
      const [oldNote, newNote] = await Promise.all([fetch(original, options), fetch(newer, options)]);
      return oldNote.ok && !(await oldNote.json()).spec.pinned && newNote.status === 404;
    }""", arg={"original": public_post, "newer": public_post.removesuffix(note_name) + newer_name})
    print("Glimmer: album appearance, same-document history, responsive columns, note appearance, dates and photo descriptions passed.", flush=True)
