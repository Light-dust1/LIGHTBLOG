"""Check native login return and theme permissions on the disposable Halo fixture."""
import re
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect
from blog_comments_console import comment_image


def sign_in(page, username, password):
    page.locator("input[name=username]").fill(username)
    page.locator("#plainPassword").fill(password)
    page.locator("#login-form button[type=submit]").click()


def verify_access(console, browser, base, theme_api, password):
    users = base + "/apis/api.console.halo.run/v1alpha1/users"
    regular = {"name": "qa-member", "displayName": "普通会员", "email": "member@example.invalid",
               "password": password, "roles": []}
    viewer = {**regular, "name": "qa-theme-reader", "email": "theme-reader@example.invalid",
              "roles": ["role-template-view-themes", "role-template-uc-attachment-manager"]}
    for spec in (regular, viewer):
        created = console.context.request.post(users, data=spec)
        assert created.ok, (created.status, created.text())

    for path, width in (("/friends-qa", 1440), ("/?channel=friends", 390)):
        page = browser.new_page(viewport={"width": width, "height": 860})
        board = page.locator("#friends-guestbook")
        page.goto(base + path)
        card = board.locator(".friends-comment-card").first
        card.get_by_role("button", name="回复这条留言").first.click()
        card.get_by_role("link", name="去登录").click()
        expected = path + "#friends-guestbook"
        assert parse_qs(urlsplit(page.url).query).get("redirect_uri") == [expected]
        sign_in(page, regular["name"], password)
        page.wait_for_url(base + expected)
        expect(board.locator("form").first).to_contain_text("身份登录")
        expect(board.get_by_role("heading", name="留言", exact=True)).to_be_in_viewport()
        card.get_by_role("button", name="回复这条留言").first.click()
        expect(board.get_by_placeholder("在这条申请下面回复...")).to_be_visible()
        assert page.context.request.get(theme_api + "/json-config").status == 403
        if width == 1440:
            page.close()
    member_page = page
    viewer_page = browser.new_page()
    viewer_page.goto(base + "/login?redirect_uri=/console/creation-content")
    sign_in(viewer_page, viewer["name"], password)
    viewer_page.wait_for_url(base + "/console/creation-content")
    expect(viewer_page.get_by_role("heading", name="创世内容", exact=True)).to_be_visible()
    assert viewer_page.context.request.get(theme_api + "/json-config").ok
    assert viewer_page.context.request.post(theme_api + "/upgrade", multipart={"file": "unused"}).status == 403
    assert viewer_page.context.request.put(theme_api + "/reset-config").status == 403
    expect(viewer_page.get_by_role("link", name="留言审核", exact=True)).to_have_count(0)
    expect(viewer_page.get_by_role("link", name="新建文章", exact=True)).to_have_count(0)
    expect(viewer_page.get_by_role("link", name="用户与邮箱", exact=True)).to_have_count(0)

    destination = "/?channel=blog&view=links#post-comment"
    # Reuse the signed-in sessions so the upload checks stay within Halo's per-IP login limit.
    for page, can_upload in [(member_page, False), (viewer_page, True)]:
        page.goto(base + destination)
        editor = page.locator("[data-blog-comment]")
        expect(editor.locator(".wl-editor")).to_be_visible()
        expect(editor.locator(".wl-card-item").first).to_be_visible()
        expect(editor.locator(".wl-edit")).to_have_count(0)
        if can_upload:
            with page.expect_response("**/uc.api.storage.halo.run/v1alpha1/attachments/-/upload") as uploaded:
                editor.locator('input[type="file"]').set_input_files(comment_image())
            assert uploaded.value.ok, uploaded.value.text()
            permalink = uploaded.value.json()["status"]["permalink"]
            expect(editor.locator(".wl-editor")).to_have_value(re.compile(re.escape(permalink)))
        else:
            errors = []
            page.once("dialog", lambda dialog: (errors.append(dialog.message), dialog.accept()))
            editor.locator('input[type="file"]').set_input_files(comment_image())
            expect(editor.locator(".wl-editor")).to_have_value("")
            assert errors and "没有上传权限" in errors[0], errors
        page.close()
    print("Access: login return, viewer isolation, comment management permissions, and user-center attachment permissions passed.", flush=True)
