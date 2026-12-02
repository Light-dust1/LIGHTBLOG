"""Verify that the Butterfly blog pages use the real Halo site content and pagination."""
from playwright.sync_api import expect


def verify_blog_pages(visitor, base, publish):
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

    for index in range(1, 9):
        publish("post", "Post", "posts", f"blog-note-{index}", f"说说验收 {index}",
                body=f"<p>说说验收 {index}</p>", categories=["glimmer-qa-notes"], tags=[],
                publishTime=f"2022-03-{index:02}T08:00:00Z", allowComment=False)

    visitor.locator("#nav").get_by_role("link", name="Moments", exact=True).click()
    url = base + "/?channel=blog&view=notes"
    visitor.wait_for_url(url)
    notes = visitor.locator("[data-blog-notes]")
    expect(notes.locator(".shuoshuo-item")).to_have_count(8)
    expect(notes.locator(".shuoshuo-content").first).to_contain_text("第一行")
    expect(notes.locator(".shuoshuo-content").nth(1)).to_have_text("说说验收 8")
    expect(notes.locator(".shuoshuo-content img").first).to_have_attribute("alt", "窗边")
    expect(notes.locator(".shuoshuo-page-info")).to_have_text("第 1 页 / 共 2 页")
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
    expect(following).to_be_disabled()
    assert visitor.url == url
    previous.click()
    expect(notes.locator(".shuoshuo-item")).to_have_count(8)
    visitor.set_viewport_size({"width": 390, "height": 860})
    following.click()
    expect(notes.locator(".shuoshuo-item")).to_have_count(1)
    expect(notes.locator(".shuoshuo-content")).to_have_text(["说说验收 1"])
    visitor.set_viewport_size(viewport)
    print("Blog links and moments: navigation, managed cards, published notes, pagination, and keyboard jump passed.", flush=True)
