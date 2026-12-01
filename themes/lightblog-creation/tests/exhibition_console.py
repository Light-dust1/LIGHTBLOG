"""Verify editable home exhibits in the isolated, installed Halo theme."""
import re
from playwright.sync_api import expect


def verify_exhibition(console, visitor, base):
    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="展厅与信封").click()
    add = console.get_by_role("button", name="添加入口", exact=True)
    cards = add.locator("xpath=ancestor::fieldset[1]")
    titles = ["影集入口", "独立关于页入口"]
    urls = ["/?channel=glimmer", "/profile-qa-page"]
    for i, title in enumerate(titles):
        add.click()
        card = cards.locator(f'[data-index="{i}"]')
        for field, value in {"title": title, "description": title + "简介", "action": "打开" + title,
                             "subtitle": title + "副标题", "note": title + "说明", "href": urls[i]}.items():
            card.locator(f"[name={field}]").fill(value)
    cards.locator('[data-index="1"] > ul button').first.click()
    console.locator("[name=letterTitle]").fill("来自展厅的信")
    console.locator("[name=letterText]").fill("信封正文验收")
    console.locator("[name=letterLink]").fill("/profile-qa-page")
    social_add = console.get_by_role("button", name="添加社交链接")
    social_add.click()
    social = social_add.locator("xpath=ancestor::fieldset[1]")
    social.locator("[name=title]").fill("展厅社交链接")
    social.locator("[name=href]").fill("https://example.org/")
    with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
        console.get_by_role("button", name="保存", exact=True).click()
    assert saved.value.ok
    console.reload()
    expect(cards.locator("[name=title]").first).to_have_value(titles[1])
    assert visitor.goto(base + "/").ok
    expect(visitor.locator("#exhibition .bento-title").first).to_have_text(titles[1])
    expect(visitor.locator("#exhibition .bento-title").nth(1)).to_have_text(titles[0])
    expect(visitor.locator("#exhibition").get_by_text(re.compile(r"^片段\s+\d+$"))).to_have_text(
        ["片段 " + str(i).zfill(2) for i in range(1, 6)])
    visitor.get_by_role("button", name="翻开影像档案").click()
    book = visitor.get_by_role("dialog", name="影像档案")
    expect(book.locator("h4")).to_have_text(titles[1])
    expect(book.get_by_text(titles[1] + "说明", exact=True)).to_be_visible()
    expect(book.get_by_role("link", name="打开" + titles[1])).to_have_attribute("href", urls[1])
    book.get_by_role("button", name="下一页").click()
    expect(book.locator("h4")).to_have_text(titles[0])
    book.get_by_role("button", name="关闭", exact=True).click()
    visitor.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    visitor.locator(".nav-console-trigger").click()
    expect(visitor.locator(".console-fragment-copy h3")).to_have_text(list(reversed(titles)))
    expect(visitor.locator(".console-fragments .console-section-index")).to_have_text("EXPLORE / 01–02")
    expect(visitor.locator(".console-fragment-english").first).to_have_text(titles[1] + "副标题")
    visitor.get_by_role("button", name="关闭控制台").click()
    expect(visitor.locator(".story-envelope-salutation")).to_have_text("来自展厅的信")
    expect(visitor.locator(".story-envelope-desc")).to_have_text("信封正文验收")
    expect(visitor.get_by_role("link", name="展厅社交链接")).to_have_attribute("href", "https://example.org/")
    visitor.locator("#realm-btn").click()
    expect(visitor.get_by_text("独立关于页的正文", exact=True)).to_be_visible()
    print("Saved exhibit order, archive, console, social link and letter destination passed.", flush=True)
