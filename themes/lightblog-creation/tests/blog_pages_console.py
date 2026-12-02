"""Verify that the Butterfly blog pages use the real Halo site content and pagination."""
import re
from urllib.parse import parse_qs, urljoin, urlsplit

from playwright.sync_api import expect


def verify_avatar_fallback(browser, url):
    placeholder = re.compile(r"/butterfly/friend_404\.gif(?:\?.*)?$")

    def expect_placeholder(image):
        expect(image).to_have_attribute("src", placeholder)
        expect(image).to_have_js_property("currentSrc", urljoin(url, image.get_attribute("src")))
        image.evaluate("image => image.decode()")

    for width in (390, 800, 1440):
        page = browser.new_page(viewport={"width": width, "height": 860})
        try:
            page.route(re.compile(r"/(immersive/logo\.png|covers/tide-avatar\.webp)(?:\?.*)?$"),
                       lambda route: route.fulfill(status=404))
            assert page.goto(url).ok
            if width < 900:
                page.locator("#toggle-menu .site-page").click()
                expect_placeholder(page.locator("#sidebar-menus .avatar-img img"))
                page.locator("#menu-mask").click(position={"x": 6, "y": 60})
            for selector in (".flink-item-icon img", ".card-info .avatar-img img"):
                image = page.locator(selector).first
                image.scroll_into_view_if_needed()
                expect_placeholder(image)
        finally:
            page.close()
    print("Blog avatar fallback: broken friend and author images, including the mobile menu, decoded the Butterfly GIF.",
          flush=True)


def expect_comment_jump(visitor, kind, subject):
    expect(visitor.locator("#to_comment")).to_have_attribute("title", "前往评论")
    expect(visitor.locator("#to_comment")).to_have_attribute("href", "#post-comment")
    panel = visitor.locator("#post-comment [data-blog-comment]")
    expect(panel).to_have_attribute("data-comment-kind", kind)
    expect(panel).to_have_attribute("data-comment-name", subject)


def verify_blog_pages(console, visitor, base, publish):
    viewport = visitor.viewport_size
    visitor.set_viewport_size({"width": 1440, "height": 860})
    assert visitor.goto(base + "/?channel=blog").ok
    visitor.locator("#nav").get_by_role("link", name="Link", exact=True).click()
    expect(visitor.locator(".page-title")).to_have_text("link")
    expect(visitor.locator(".flink h2")).to_have_text(["本站信息", "申请方法", "小伙伴们"])
    expect(visitor.locator(".flink-desc > pre")).to_have_count(2)
    expect(visitor.locator("[data-blog-link-avatar]")).to_contain_text(base + "/themes/")
    expect(visitor.locator(".flink-desc pre").nth(1)).to_contain_text("#您的网址")
    expect(visitor.locator(".flink-list-item a").filter(has_text="验收友站")).to_have_attribute("href", "https://example.org/")
    expect(visitor.locator(".flink-list-item").first).to_be_visible()
    verify_avatar_fallback(visitor.context.browser, visitor.url)
    expect_comment_jump(visitor, "SinglePage", "friends-qa")
    visitor.evaluate("window.scrollTo(0, 500)")
    visitor.locator("#to_comment").click()
    expect(visitor.locator(".comment-headline")).to_be_in_viewport()
    visitor.evaluate("window.scrollTo({top:0, behavior:'instant'})")

    for index in range(1, 9):
        publish("post", "Post", "posts", f"blog-note-{index}", f"说说验收 {index}",
                body=f"<p>说说验收 {index}</p>", categories=["glimmer-qa-notes"], tags=[],
                publishTime=f"2022-03-{index:02}T08:00:00Z", allowComment=index in (7, 8))

    for index in (7, 8):
        name, content = f"note-thread-{index}", f"说说评论 {index}"
        spec = {"raw": content, "content": f"<p>{content}</p>", "priority": 0, "top": False, "hidden": False,
                "owner": {"kind": "Email", "name": f"{name}@example.invalid", "displayName": content},
                "creationTime": "2026-01-01T00:00:00Z", "approved": True, "allowNotification": False,
                "subjectRef": {"group": "content.halo.run", "version": "v1alpha1", "kind": "Post",
                               "name": f"blog-note-{index}"}}
        created = console.request.post(base + "/apis/content.halo.run/v1alpha1/comments", data={
            "kind": "Comment", "apiVersion": "content.halo.run/v1alpha1", "metadata": {"name": name},
            "spec": spec, "status": {},
        })
        assert created.ok, (created.status, created.text())

    assert visitor.goto(base + "/?channel=blog").ok
    visitor.locator("#nav").get_by_role("link", name="Moments", exact=True).click()
    url = base + "/?channel=blog&view=notes"
    visitor.wait_for_url(url)
    notes = visitor.locator("[data-blog-notes]")
    expect(notes.locator(".shuoshuo-item")).to_have_count(8)
    expect(notes.locator(".shuoshuo-content").first).to_contain_text("第一行")
    expect(notes.locator(".shuoshuo-content").nth(1)).to_have_text("说说验收 8")
    expect(notes.locator(".shuoshuo-content img").first).to_have_attribute("alt", "窗边")
    expect(notes.locator(".shuoshuo-page-info")).to_have_text("第 1 页 / 共 2 页")
    expect(visitor.locator("#post-comment")).to_have_count(0)
    eight = notes.locator('[data-note-name="blog-note-8"]')
    seven = notes.locator('[data-note-name="blog-note-7"]')
    eight.click()
    expect(eight).to_have_attribute("aria-expanded", "true")
    expect_comment_jump(visitor, "Post", "blog-note-8")
    expect(notes.locator(".wl-card-item")).to_have_count(1)
    expect(notes.locator(".wl-card-item")).to_contain_text("说说评论 8")
    seven.press("Enter")
    expect(eight).to_have_attribute("aria-expanded", "false")
    expect_comment_jump(visitor, "Post", "blog-note-7")
    expect(notes.locator(".wl-card-item")).to_have_count(1)
    expect(notes.locator(".wl-card-item")).to_contain_text("说说评论 7")
    seven.click()
    expect(visitor.locator("#post-comment")).to_have_count(0)
    eight.click()
    expect(notes.locator(".wl-editor")).to_be_visible()
    previous = notes.get_by_role("button", name="上一页")
    following = notes.get_by_role("button", name="下一页")
    jump = notes.get_by_role("spinbutton", name="跳转页码")
    expect(previous).to_be_disabled()
    jump.focus()
    expect(jump).to_have_attribute("placeholder", "")
    jump.press("9")
    expect(jump).to_have_value("")
    expect(jump).to_have_class("shuoshuo-page-input invalid")
    jump.fill("2")
    jump.press("Enter")
    expect(notes.locator(".shuoshuo-content")).to_have_text(["说说验收 1"])
    expect(notes.locator(".shuoshuo-page-info")).to_have_text("第 2 页 / 共 2 页")
    expect(visitor.locator('head link[rel="canonical"]')).to_have_attribute("href", url)
    expect(visitor.locator("#post-comment")).to_have_count(0)
    expect(notes.locator(".shuoshuo-comment-btn")).to_have_count(0)
    expect(following).to_be_disabled()
    assert visitor.url == url
    previous.click()
    expect(notes.locator(".shuoshuo-item")).to_have_count(8)
    expect(notes.locator('noscript[data-blog-image-fallback]')).to_have_count(0)
    visitor.set_viewport_size({"width": 390, "height": 860})
    following.click()
    expect(notes.locator(".shuoshuo-item")).to_have_count(1)
    expect(notes.locator(".shuoshuo-content")).to_have_text(["说说验收 1"])
    assert visitor.goto(url + "&notePage=1&note=blog-note-7#post-comment").ok
    expect(visitor.locator('head link[rel="canonical"]')).to_have_attribute("href", url)
    expect_comment_jump(visitor, "Post", "blog-note-7")
    expect(notes.locator(".wl-card-item")).to_contain_text("说说评论 7")
    expect(visitor.locator(".comment-headline")).to_be_in_viewport()
    notes.get_by_role("button", name=re.compile(r"^(Login|登录)$", re.IGNORECASE)).click()
    visitor.wait_for_url("**/login?**")
    redirect = parse_qs(urlsplit(visitor.url).query).get("redirect_uri")
    assert redirect == ["/?channel=blog&view=notes&notePage=1&note=blog-note-7#post-comment"], redirect
    visitor.set_viewport_size(viewport)
    print("Blog links and moments: managed cards, pagination, comment jump, isolated note threads, and note deep link passed.", flush=True)
