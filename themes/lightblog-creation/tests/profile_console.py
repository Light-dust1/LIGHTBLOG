"""Exercise profile settings and real published content in the disposable Halo fixture."""
from playwright.sync_api import expect
from glimmer_console import verify_glimmer
from friends_console import verify_friends
from blog_indexes_console import verify_blog_indexes
from blog_word_counts_console import verify_blog_word_counts
from blog_images_console import verify_blog_images
from blog_history_console import verify_blog_history
from blog_collections_console import verify_blog_collections
from blog_comments_console import verify_blog_comments
from blog_article_share_console import verify_blog_article_share
from blog_code_console import verify_blog_code
from blog_widgets_console import verify_blog_widgets
from blog_toc_console import verify_blog_toc
from blog_pages_console import verify_blog_pages
from blog_search_console import verify_blog_search
from gallery_reader_console import verify_gallery_reader
from chronicle_console import verify_chronicle
from legacy_routes_console import verify_legacy_routes


def verify_watchlist_refresh(console, visitor, base):
    config_url = base + "/apis/api.console.halo.run/v1alpha1/themes/theme-lightblog-creation/json-config"
    api = console.context.request
    original = api.get(config_url).json()
    collections = original.get("collections", {})
    url = base + "/?channel=videos"
    feed = base + "/qa-watchlist"
    viewport = visitor.viewport_size
    synced = [{"id": i, "title": f"同步追番 {i}", "watched": 1, "total": 12} for i in range(1, 5)]
    managed = [{"title": f"新收录追番 {i}", "watched": 2, "total": 12} for i in range(1, 5)]
    sync_response = {"json": {"items": synced}}

    def set_managed(items):
        config = {**original, "collections": {**collections,
                  "bangumiFeedEndpoint": "/qa-watchlist", "watchlist": items}}
        assert api.put(config_url, data=config).ok
        console.wait_for_function("""async ([url, titles]) => {
          const response = await fetch(url, { cache: "no-store" });
          if (!response.ok) return false;
          const page = new DOMParser().parseFromString(await response.text(), "text/html");
          const stage = page.querySelector("[data-watchlist]");
          const actual = Array.from(stage?.querySelectorAll("[data-watch-entry] h3") ?? [], el => el.textContent.trim());
          return stage?.dataset.feedUrl === "/qa-watchlist" && JSON.stringify(actual) === JSON.stringify(titles);
        }""", arg=[url, [item["title"] for item in items]], timeout=15000)

    def supply_sync(route):
        route.fulfill(**sync_response)

    def refresh():
        visitor.get_by_role("button", name="展开更多", exact=False).click()
        expect(visitor.locator(".bangumi-mini-card:visible")).to_have_count(4)
        visitor.get_by_role("button", name="收起并刷新").click()

    def assert_list(items):
        titles = visitor.locator(".bangumi-mini-card h3")
        if items:
            expect(titles).to_have_text([item["title"] for item in items])
        else:
            expect(titles).to_have_count(0)
        expect(visitor.locator(".bangumi-mini-card:visible")).to_have_count(min(3, len(items)))
        if len(items) > 3:
            expect(visitor.get_by_role("button", name="展开更多", exact=False)).to_be_enabled()

    visitor.set_viewport_size({"width": 390, "height": 860})
    visitor.route(feed, supply_sync)
    try:
        set_managed(collections.get("watchlist", []))
        assert visitor.goto(url).ok
        assert_list(synced)

        set_managed(managed)
        sync_response = {"status": 503}
        refresh()
        assert_list(managed)

        sync_response = {"json": {"items": synced}}
        refresh()
        assert_list(synced)

        sync_response = {"json": {"items": []}}
        visitor.route(url, lambda route: route.fulfill(status=503))
        try:
            refresh()
            assert_list(managed)
        finally:
            visitor.unroute(url)

        set_managed([])
        refresh()
        assert_list([])
        expect(visitor.get_by_role("button", name="展开更多", exact=False)).to_have_count(0)
        print("Mobile watchlist refresh used current managed entries, recovered sync, kept its last managed snapshot during an outage, and accepted a published empty list.", flush=True)
    finally:
        assert api.put(config_url, data=original).ok
        visitor.unroute(feed, supply_sync)
        visitor.set_viewport_size(viewport)


def verify_profile(console, visitor, base):
    verify_blog_word_counts(console, visitor, base)
    api = console.context.request
    content = base + "/apis/api.console.halo.run/v1alpha1/"
    version = "content.halo.run/v1alpha1"
    def category(name, display_name, **extra):
        record = {"kind": "Category", "apiVersion": version, "metadata": {"name": name},
                  "spec": {"displayName": display_name, "slug": name, "priority": 0, **extra}}
        response = api.post(base + "/apis/" + version + "/categories", data=record)
        assert response.ok, response.text()

    def publish(key, kind, path, name, title, body=None, **extra):
        spec = {"title": title, "slug": name, "deleted": False, "publish": False,
                "allowComment": True, "visible": "PUBLIC", "priority": 0, "pinned": False,
                "htmlMetas": [], "excerpt": {"autoGenerate": True, "raw": ""}, **extra}
        record = {"kind": kind, "apiVersion": version, "metadata": {"name": name}, "spec": spec}
        if body is None:
            body = f"<p>{title}的正文</p>"
        r = api.post(content + path, data={key: record, "content": {"raw": body, "content": body, "rawType": "HTML"}})
        assert r.ok, r.text()
        r = api.put(content + path + "/" + name + "/publish")
        assert r.ok, r.text()

    category("profile-qa", "作品验收")
    publish("post", "Post", "posts", "profile-qa-work", "验收作品", categories=["profile-qa"], tags=[])
    publish("page", "SinglePage", "singlepages", "profile-qa-page", "独立关于页", template="page_profile.html")
    category("video-qa", "视频分类验收")
    publish("post", "Post", "posts", "video-qa-post", "分类视频", categories=["video-qa"], tags=[],
            publishTime="2026-08-01T03:00:00Z")

    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="个人栏目设置").click()
    motto = console.locator("input[name=motto]")
    motto.fill("个人栏目保存验收")
    console.locator("[name=bio]").fill("第一行简介\n第二行简介")
    console.locator("input[name=serverInfoEndpoint]").fill("/qa-profile-status")
    console.locator("input[name=biliFeedEndpoint]").fill("/qa-owner-videos")
    project_field = console.locator(".formkit-outer").filter(has=console.get_by_text("项目分类", exact=True))
    project_field.locator("input").fill("作品验收")
    console.locator(".post-category-dropdown:visible").get_by_text("作品验收", exact=True).click()
    video_field = console.locator(".formkit-outer").filter(has=console.get_by_text("视频与追番分类", exact=True))
    video_field.locator("input").fill("视频分类验收")
    console.locator(".post-category-dropdown:visible").get_by_text("视频分类验收", exact=True).click()
    console.get_by_role("button", name="添加工具行", exact=True).click()
    console.get_by_role("button", name="添加工具", exact=True).click()
    console.locator("input[name=label]").first.fill("Halo 工具")
    def add_entry(label, values):
        button = console.get_by_role("button", name=label, exact=True)
        button.click()
        group = button.locator("xpath=ancestor::fieldset[1]")
        for name, value in values.items():
            group.locator(f"[name={name}]").fill(value)

    add_entry("添加视频", {"title": "验收投稿", "bvid": "BV1xx411c7mD"})
    add_entry("添加追番", {"title": "验收番剧", "total": "12", "watched": "3", "latestEpisode": "5"})
    add_entry("添加友链", {"displayName": "验收友站", "url": "https://example.org/"})
    checkbox = console.locator("input[name=showOpenCheck]")
    checkbox.uncheck()

    def save():
        with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
            console.get_by_role("button", name="保存", exact=True).click()
        assert saved.value.ok
        console.reload()
        expect(motto).to_have_value("个人栏目保存验收")

    save()
    expect(checkbox).not_to_be_checked()
    expect(console.locator("input[name=label]").first).to_have_value("Halo 工具")
    visitor.route("**/qa-profile-status", lambda r: r.fulfill(json={
        "status": "online", "runtime": "Java 21", "threads": 19, "cpuPercent": 28, "cpuCores": 4,
        "uptimeSecs": 1000, "memory": {"usedMB": 128, "totalMB": 512, "usedRatio": 0.25}}))
    profile = base + "/?channel=profile"
    assert visitor.goto(profile + "&project=opencheck").ok
    expect(visitor.locator(".p-opencheck")).to_have_count(0)
    expect(visitor.locator(".motto")).to_have_text("个人栏目保存验收")
    expect(visitor.locator(".bio")).to_have_text("第一行简介\n第二行简介")
    expect(visitor.locator(".marquee")).to_have_count(1)
    expect(visitor.locator(".tech-pill").first).to_have_text("Halo 工具")
    expect(visitor.locator(".server-hud-card")).to_have_count(4)
    expect(visitor.locator(".project-code")).to_have_text(["01", "02", "03", "04"])
    visitor.get_by_role("link", name="验收作品", exact=False).click()
    expect(visitor.get_by_text("验收作品的正文", exact=True).first).to_be_visible()
    checkbox.check()
    save()
    assert visitor.goto(base + "/profile-qa-page").ok
    expect(visitor.get_by_text("独立关于页的正文", exact=True)).to_be_visible()
    visitor.locator(".p-opencheck").click()
    expect(visitor.locator("h1")).to_have_text("OpenCheck")
    visitor.locator(".topbar a").click()
    expect(visitor.get_by_text("独立关于页的正文", exact=True)).to_be_visible()
    r = api.put(content + "posts/profile-qa-work/unpublish")
    assert r.ok, r.text()
    visitor.wait_for_function("""async ([post, profile]) => {
        const publicPost = await fetch(post, {cache: 'no-store', credentials: 'omit'});
        if (publicPost.status !== 404) return false;
        const response = await fetch(profile, {cache: 'no-store', headers: {Accept: 'text/html'}});
        if (!response.ok) return false;
        const html = new DOMParser().parseFromString(await response.text(), 'text/html');
        const projects = html.querySelector('.about-route-shadow template')?.content;
        return projects?.querySelector('.p-coming') && !projects.querySelector('a.project:not(.p-opencheck)');
    }""", arg=[base + "/apis/api.content.halo.run/v1alpha1/posts/profile-qa-work", profile], polling=250)
    loaded = visitor.goto(profile)
    assert loaded and loaded.ok, (loaded.status if loaded else None, visitor.url)
    expect(visitor.locator(".project-code")).to_have_text(["01", "02", "03", "04"])
    expect(visitor.locator("a.project")).to_have_count(1)
    assert visitor.goto(base + "/?channel=videos").ok
    video_section = visitor.locator("section.owner-videos")
    expect(video_section).to_have_count(1)
    expect(video_section.locator("h2 span")).to_have_text("2 条投稿")
    expect(visitor.get_by_text("验收投稿", exact=True).first).to_be_visible()
    expect(video_section.get_by_role("link", name="打开：分类视频")).to_have_attribute("href", base + "/archives/video-qa-post")
    expect(visitor.get_by_text("验收番剧", exact=True).first).to_be_visible()
    expect(visitor.get_by_role("status").filter(has_text="暂用已收录视频")).to_be_visible()
    assert console.locator("input[name=biliFeedEndpoint]").input_value() == "/qa-owner-videos"
    with visitor.expect_request("**/qa-owner-videos"):
        visitor.route("**/qa-owner-videos", lambda route: route.fulfill(json={
            "ready": True, "syncedAt": "2026-11-01T08:40:00Z",
            "owner": {"uid": "42", "name": "同步空间"},
            "items": [{"bvid": f"BV1abcdefgh{i}", "title": "同步投稿" if i == 0 else f"同步投稿 {i}",
                       "publishedAt": "2026-11-01T08:30:00Z"} for i in range(6)],
            "sync": {"state": "error", "reason": "upstream_rejected", "attemptedAt": "2026-11-02T08:40:00Z"}
        }))
        visitor.reload()
    expect(visitor.get_by_role("status").filter(has_text="B站投稿接口暂不可用，暂用上次同步视频")).to_be_visible()
    expect(visitor.get_by_role("link", name="同步空间")).to_have_attribute("href", "https://space.bilibili.com/42")
    expect(visitor.get_by_text("同步投稿", exact=True).first).to_be_visible()
    expect(visitor.get_by_text("验收投稿", exact=True)).to_have_count(0)
    expect(video_section).to_have_count(1)
    expect(video_section.locator("h2 span")).to_have_text("7 条投稿")
    expect(video_section.locator(".owner-video-card")).to_have_count(6)
    video_section.get_by_role("button", name="加载更多视频").click()
    expect(video_section.locator(".owner-video-card")).to_have_count(7)
    article = video_section.get_by_role("link", name="打开：分类视频")
    expect(article).to_be_focused()
    article.click()
    expect(visitor.locator(".post-title")).to_have_text("分类视频")
    visitor.unroute("**/qa-owner-videos")
    assert visitor.goto(base + "/?channel=friends").ok
    expect(visitor.get_by_role("link", name="验收友站", exact=False)).to_have_attribute("href", "https://example.org/")
    assert visitor.goto(base + "/?channel=glimmer").ok
    visitor.locator(".glimmer-polaroid").first.click()
    expect(visitor.locator("main[data-album-view]")).to_be_visible()
    expect(visitor.locator(".album-view header:visible p.font-general")).to_have_text("Gallery Archive 01")
    expect(visitor.locator(".album-view .bg-gradient-to-br")).to_have_css(
        "background-image", "linear-gradient(to right bottom, rgb(234, 246, 255), rgb(247, 241, 255), rgb(255, 245, 250))")
    print("Profile, video feed settings and cache fallback, watchlist, friends and gallery passed.", flush=True)
    verify_watchlist_refresh(console, visitor, base)
    verify_glimmer(console, visitor, base, publish, category)
    verify_friends(console, visitor, base, publish)
    verify_blog_indexes(console, visitor, base, publish, category)
    verify_blog_search(console, visitor, base, publish)
    verify_blog_pages(console, visitor, base, publish)
    verify_blog_collections(console, visitor, base, publish)
    verify_blog_comments(console, visitor, base, publish)
    verify_gallery_reader(console, visitor, base, publish, category)
    verify_chronicle(console, visitor, base, publish, category)
    verify_legacy_routes(visitor, base, publish)
    verify_blog_article_share(console, visitor, base, publish)
    verify_blog_code(console, visitor, base, publish)
    verify_blog_widgets(console, visitor, base, publish)
    verify_blog_toc(visitor, base, publish)
    verify_blog_history(visitor.context.browser, base)
    verify_blog_images(visitor, base, publish)
