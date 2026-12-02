"""Verify Waline's blog controls use the genuine Halo theme comment endpoints."""
from base64 import b64decode
import re
from playwright.sync_api import expect


def comment_image():
    return {"name": "comment-fixture.png", "mimeType": "image/png", "buffer": b64decode(
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=")}


def verify_blog_comments(console, visitor, base, publish):
    admin = console.context.request
    preferences = base + "/apis/console.api.halo.run/v1alpha1/systemconfigs/comment"
    public = base + "/apis/api.halo.run/v1alpha1/comments"
    before = admin.get(preferences).json()
    assert admin.put(preferences, data={**before, "enable": True, "systemUserOnly": False, "requireReviewForNew": True}).ok
    try:
        links = base + "/?channel=blog&view=links"
        assert visitor.goto(links).ok
        wrap = visitor.locator("[data-blog-comment]")
        expect(wrap).to_have_attribute("data-comment-name", "friends-qa")
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").filter(has_text="测试友邻").first).to_be_visible()

        name = "blog-comment-qa"
        publish("post", "Post", "posts", name, "博客评论验收")
        article = base + "/archives/" + name
        assert visitor.goto(article).ok
        wrap = visitor.locator("[data-blog-comment]")
        expect(wrap).to_have_attribute("data-comment-kind", "Post")
        expect(wrap).to_have_attribute("data-comment-name", name)
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-editor")).to_be_visible()
        login = wrap.get_by_role("button", name="登录", exact=True)
        login.click()
        visitor.wait_for_url("**/login?**")
        assert "redirect_uri=" in visitor.url and "blog-comment-qa" in visitor.url and "%23post-comment" in visitor.url
        assert visitor.goto(article).ok
        wrap.scroll_into_view_if_needed()
        wrap.locator(".wl-nick").fill("博客访客")
        wrap.locator(".wl-mail").fill("blog-comment@example.invalid")
        wrap.locator(".wl-link").fill("https://example.org/")
        wrap.locator(".wl-editor").fill("**重点** 和 $x^2$\n\n<form><input name=\"preview-fixture\"></form>")
        wrap.get_by_title("预览").click()
        preview = wrap.locator(".wl-preview")
        expect(preview.locator("strong")).to_have_text("重点")
        expect(preview.locator("math")).to_be_attached()
        expect(preview.locator("form, input")).to_have_count(0)
        wrap.get_by_title("预览").click()
        wrap.locator(".wl-editor").fill("论证 **重点**")
        with visitor.expect_response(lambda r: r.url == public and r.request.method == "POST") as posted:
            wrap.get_by_role("button", name="提交", exact=True).click()
        assert posted.value.ok, posted.value.text()
        created = posted.value.json()
        root_id = created["metadata"]["name"]
        assert created["spec"]["subjectRef"] == {"group":"content.halo.run", "version":"v1alpha1", "kind":"Post", "name":name}
        assert not created["spec"]["approved"]
        assert "<strong>重点</strong>" in created["spec"]["content"]
        expect(wrap.locator(".wl-card-item").filter(has_text="博客访客")).to_contain_text("审核")
        query = f"?group=content.halo.run&version=v1alpha1&kind=Post&name={name}"
        listed = visitor.request.get(public + query)
        assert not listed.json()["items"]

        resource = base + "/apis/content.halo.run/v1alpha1/comments/" + root_id
        assert console.goto(article + "#post-comment").ok
        editor = console.locator("[data-blog-comment]")
        entry = editor.locator(".wl-card-item").filter(has_text="博客访客").first
        expect(entry.locator(".wl-waiting").first).to_be_disabled()
        expect(editor.locator(".wl-card-item").filter(has_text="测试友邻")).to_have_count(0)
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as approved:
            entry.locator(".wl-approved").first.click()
        assert approved.value.ok, approved.value.status
        visitor.wait_for_function("async url => (await (await fetch(url, {cache: 'no-store'})).json()).total === 1", arg=public + query)
        visitor.reload()
        wrap.scroll_into_view_if_needed()
        card = wrap.locator(".wl-card-item").filter(has_text="博客访客")
        expect(card.locator("strong")).to_have_text("重点")
        expect(card.locator(".wl-head a.wl-nick")).to_have_attribute("href", "https://example.org/")
        assert "blog-comment@example.invalid" not in visitor.request.get(public + query).text()
        with visitor.expect_response("**/trackers/upvote") as liked:
            card.locator(".wl-like").click()
        assert liked.value.ok, liked.value.text()
        expect(card.locator(".wl-like")).to_have_text("1")
        with visitor.expect_response("**/trackers/downvote") as unliked:
            card.locator(".wl-like").click()
        assert unliked.value.ok, unliked.value.text()
        expect(card.locator(".wl-like")).to_have_text("0")
        card.locator(".wl-reply").click()
        wrap.locator(".wl-editor").fill("这里是楼中楼")
        with visitor.expect_response(lambda r: r.url == public + "/" + root_id + "/reply" and r.request.method == "POST") as responded:
            wrap.get_by_role("button", name="提交", exact=True).click()
        assert responded.value.ok, responded.value.text()
        assert responded.value.json()["spec"]["approved"] is False
        assert not visitor.request.get(public + "/" + root_id + "/reply").json()["items"]
        expect(card.locator(".wl-quote")).to_contain_text("这里是楼中楼")
        wrap.get_by_role("button", name="按正序").click()
        expect(wrap.locator(".wl-sort .active")).to_have_text("按正序")
        expect(wrap.locator(".wl-edit")).to_have_count(0)

        assert console.reload().ok
        pending_reply = entry.locator(".wl-quote .wl-card-item").filter(has_text="这里是楼中楼")
        expect(pending_reply.locator(".wl-waiting")).to_be_disabled()
        entry.get_by_role("button", name="Edit comment").first.click()
        draft = editor.locator(".wl-editor")
        expect(draft).to_have_value("论证 **重点**")
        expect(editor.get_by_title("预览")).to_have_count(0)
        draft.fill("管理员已修改\n\n")
        draft.press("End")
        with console.expect_response("**/console.api.storage.halo.run/v1alpha1/attachments/-/upload") as attached:
            editor.locator('input[type="file"]').set_input_files(comment_image())
        assert attached.value.ok, attached.value.text()
        image_path = attached.value.json()["status"]["permalink"]
        assert image_path
        expect(draft).to_have_value(re.compile(re.escape(image_path)))
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as edited:
            editor.get_by_role("button", name="提交", exact=True).click()
        assert edited.value.ok, edited.value.text()
        expect(entry.locator(".wl-content").first).to_contain_text("管理员已修改")
        picture = entry.locator(".wl-content img").first
        expect(picture).to_be_visible()
        assert picture.evaluate("image => image.decode().then(() => image.naturalWidth === 1)")

        newer = visitor.request.post(public, data={
            "subjectRef": created["spec"]["subjectRef"],
            "raw": "较新的评论",
            "content": "<p>较新的评论</p>",
            "allowNotification": True,
            "owner": {"displayName": "另一位访客", "email": "another-comment@example.invalid"},
        })
        assert newer.ok, newer.text()
        console.reload()
        other = editor.locator(".wl-card-item").filter(has_text="另一位访客").first
        other_resource = base + "/apis/content.halo.run/v1alpha1/comments/" + newer.json()["metadata"]["name"]
        with console.expect_response(lambda r: r.url == other_resource and r.request.method == "PATCH") as approved:
            other.locator(".wl-approved").first.click()
        assert approved.value.ok, approved.value.status
        visitor.reload()
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").first).to_contain_text("另一位访客")

        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as pinned:
            entry.locator(".wl-sticky").first.click()
        assert pinned.value.ok, pinned.value.status
        assert admin.get(resource).json()["spec"]["top"] is True
        visitor.reload()
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").first).to_contain_text("博客访客")
        wrap.get_by_role("button", name="按热度").click()
        expect(wrap.locator(".wl-sort .active")).to_have_text("按热度")
        expect(wrap.locator(".wl-card-item").first).to_contain_text("博客访客")
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as hidden:
            entry.locator(".wl-spam").first.click()
        assert hidden.value.ok, hidden.value.status
        assert admin.get(resource).json()["spec"]["hidden"] is True
        visitor.reload()
        wrap.scroll_into_view_if_needed()
        expect(wrap.locator(".wl-card-item").first).to_contain_text("另一位访客")
        expect(wrap.locator(".wl-card-item").filter(has_text="博客访客")).to_have_count(0)
        console.reload()
        expect(entry.locator(".wl-spam").first).to_be_disabled()
        expect(pending_reply.locator(".wl-waiting")).to_be_disabled()
        with console.expect_response(lambda r: r.url == resource and r.request.method == "PATCH") as restored:
            entry.locator(".wl-approved").first.click()
        assert restored.value.ok, restored.value.status
        approved = admin.get(resource).json()["spec"]
        assert approved["approved"] is True and approved["hidden"] is False

        console.once("dialog", lambda dialog: dialog.accept())
        with console.expect_response(lambda r: r.url == resource and r.request.method == "DELETE") as deleted:
            entry.get_by_role("button", name="Delete comment").first.click()
        assert deleted.value.ok, deleted.value.text()
        visitor.wait_for_function("""async ({url, root}) => {
            const response = await (await fetch(url, {cache: 'no-store'})).json();
            return response.total === 1 && response.items.every(item => item.metadata.name !== root);
        }""", arg={"url": public + query, "root": root_id})
        print("Blog comments: pending roots and replies, preview markup filtering, upload, edit, pin, hidden reload, restore and delete verified.", flush=True)
    finally:
        assert admin.put(preferences, data=before, timeout=10000).ok
