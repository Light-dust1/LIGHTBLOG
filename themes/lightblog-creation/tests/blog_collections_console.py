"""Exercise the shared Halo watchlist and published albums through Butterfly's blog navigation."""
from playwright.sync_api import expect
from blog_pages_console import expect_comment_jump
from compare_blog_collections import (BATCH_LABELS, verify_gallery_batches, verify_gallery_history,
                                      verify_gallery_position_after_leaving, verify_photo_zoom)


def verify_blog_collections(console, visitor, base, publish):
    viewport = visitor.viewport_size
    visitor.set_viewport_size({"width": 1440, "height": 860})
    config_url = base + "/apis/api.console.halo.run/v1alpha1/themes/theme-lightblog-creation/json-config"
    api = console.context.request
    config = api.get(config_url).json()
    collections = config["collections"]
    seed = collections["watchlist"][0]
    cover = "/themes/theme-lightblog-creation/assets/covers/01.webp"
    watchlist = [{**seed, "title": "旧追番", "cover": cover, "region": "日本", "views": 111111111,
                  "coins": 540128, "score": 9.8, "synopsis": "这是验收简介", "url": "https://www.bilibili.com/bangumi/media/md33512/"}]
    watchlist.extend({"title": f"在看 {i}", "status": "watching", "cover": cover} for i in range(2, 13))
    watchlist.extend([{"title": "期待作品", "status": "wanted"}, {"title": "已完成作品", "status": "watched"}])
    watchlist[0].pop("status", None)
    comment_pages = {"blogBangumiCommentsPage": "bangumi-discussion", "blogGalleryCommentsPage": "gallery-discussion",
                     "blogGalleryGroupCommentsPage": "album-list-discussion"}
    for subject in comment_pages.values():
        publish("page", "SinglePage", "singlepages", subject, "评论归属 " + subject)
    assert api.put(config_url, data={**config, "collections": {**collections, **comment_pages, "watchlist": watchlist}}).ok

    assert visitor.goto(base + "/?channel=blog").ok
    visitor.locator("#nav").get_by_role("link", name="追番", exact=True).click()
    expect_comment_jump(visitor, "SinglePage", "bangumi-discussion")
    bangumi = visitor.locator("[data-blog-bangumi]")
    expect(bangumi.get_by_role("tab", name="在看 (12)")).to_have_attribute("aria-selected", "true")
    active = bangumi.locator(".bangumi-show")
    expect(active.locator(".bangumi-item:visible")).to_have_count(10)
    expect(active.locator(".bangumi-info-total").first).to_have_text("全12话")
    expect(active.locator(".bangumi-play em").first).to_have_text("1.1 亿")
    expect(active.locator(".bangumi-coin em").first).to_have_text("54.0 万")
    expect(active.locator(".bangumi-info-item-score em").first).to_have_text("9.8")
    expect(active.get_by_role("link", name="旧追番")).to_have_attribute("href", "https://www.bilibili.com/bangumi/media/md33512/")
    active.get_by_role("link", name="尾页").click()
    expect(active.locator(".bangumi-pagenum")).to_have_text("2 / 2")
    expect(active.locator(".bangumi-title:visible")).to_have_text(["在看 11", "在看 12"])
    bangumi.get_by_role("tab", name="想看 (1)").press("Enter")
    expect(active.locator(".bangumi-title:visible")).to_have_text("期待作品")
    bangumi.get_by_role("tab", name="已看 (1)").click()
    expect(active.locator(".bangumi-title:visible")).to_have_text("已完成作品")
    bangumi.get_by_role("tab", name="在看 (12)").click()
    expect(active.locator(".bangumi-pagenum")).to_have_text("2 / 2")
    active.get_by_role("link", name="上一页").click()
    expect(active.locator(".bangumi-pagenum")).to_have_text("1 / 2")

    visitor.evaluate("window.scrollTo({top: 0, behavior: 'instant'})")
    visitor.locator("#nav").get_by_role("link", name="相册", exact=True).click()
    expect_comment_jump(visitor, "SinglePage", "gallery-discussion")
    group = visitor.locator(".gallery-group")
    expect(group).to_have_count(1)
    expect(group.locator(".gallery-group-name")).to_have_text("相册验收")
    expect(group.locator("img")).to_have_attribute("src", base + cover.replace("01.webp", "02.webp"))
    group.get_by_role("link", name="打开相册验收").click()
    expect_comment_jump(visitor, "SinglePage", "album-list-discussion")
    book = visitor.get_by_role("link", name="打开四张照片")
    expect(book).to_be_visible()
    book.click()
    expect_comment_jump(visitor, "Post", "glimmer-qa-album")
    canonical = visitor.locator('head link[rel="canonical"]')
    expect(canonical).to_have_attribute("href", base + "/?channel=blog&view=gallery-photo&entry=glimmer-qa-album")
    expect(visitor.locator('head meta[property="og:type"]')).to_have_attribute("content", "website")
    expect(visitor.locator('head meta[property="og:title"]')).to_have_attribute("content", "四张照片")
    expect(visitor.locator(".page-title")).to_have_text("四张照片")
    photographs = visitor.locator(".gallery-items img")
    expect(photographs).to_have_count(4)
    assert photographs.evaluate_all("images => images.map(image => image.alt)") == ["窗边", "湖面", "星空", "树林"]
    verify_photo_zoom(visitor, photographs.first)
    visitor.set_viewport_size({"width": 390, "height": 860})
    assert visitor.goto(base + "/?channel=blog&view=gallery-photo&entry=unpublished").ok
    expect(visitor.get_by_role("link", name="打开四张照片")).to_be_visible()
    expect(canonical).to_have_attribute("href", base + "/?channel=blog&view=gallery-group")
    expect(visitor.locator("#to_comment")).to_have_count(0)

    for alias, expected in [("bangumis", "bangumi"), ("gallery/anime", "gallery-group"),
                            ("gallery/anime/glimmer-qa-album", "gallery-photo")]:
        slug = alias.replace("/", "-")
        publish("page", "SinglePage", "singlepages", f"blog-alias-{slug}", "博客旧入口",
                slug=alias, template="page_legacy_alias.html")
        assert visitor.goto(base + "/" + alias + "/").ok
        final = base + "/?channel=blog&view=" + expected
        if expected == "gallery-photo":
            final += "&entry=glimmer-qa-album"
        visitor.wait_for_url(final)
    expect(photographs).to_have_count(4)
    body = "".join(f'<figure><img src="{cover}" alt="{label}"></figure>' for label in BATCH_LABELS)
    batch_name = "glimmer-qa-batched-album"
    publish("post", "Post", "posts", batch_name, "多批照片", body=body,
            categories=["glimmer-qa-albums"], tags=[], publishTime="2022-01-01T08:00:00Z", allowComment=False)
    group_url = base + "/?channel=blog&view=gallery-group"
    batch_url = base + "/?channel=blog&view=gallery-photo&entry=" + batch_name
    for width in (390, 1440):
        visitor.set_viewport_size({"width": width, "height": 860})
        verify_gallery_history(visitor, group_url, 4, link_name="打开四张照片")
        verify_gallery_position_after_leaving(visitor, group_url, base + "/?channel=blog")
        verify_gallery_batches(visitor, batch_url, BATCH_LABELS)
    visitor.set_viewport_size(viewport)
    print("Blog collections: watchlist, gallery history, three batches of photos, image order and zoom verified.", flush=True)
