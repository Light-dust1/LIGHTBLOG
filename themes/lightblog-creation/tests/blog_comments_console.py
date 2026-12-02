"""Verify Waline's blog controls use the genuine Halo theme comment endpoints."""
from time import monotonic, sleep

from playwright.sync_api import expect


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

        def approve(path):
            patch = [{"op": "add", "path": "/spec/approved", "value": True}]
            deadline = monotonic() + 5
            while True:
                response = admin.patch(path, data=patch, headers={"Content-Type":"application/json-patch+json"})
                if response.status != 409 or monotonic() >= deadline:
                    assert response.ok, response.text()
                    return
                sleep(0.1)

        approve(base + "/apis/content.halo.run/v1alpha1/comments/" + root_id)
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
        expect(card.locator(".wl-quote")).to_contain_text("这里是楼中楼")
        wrap.get_by_role("button", name="按正序").click()
        expect(wrap.locator(".wl-sort .active")).to_have_text("按正序")
        print("Blog comments: shared Link thread, same-site sign-in, guest submission, moderation, Markdown, replies, and sorting verified.", flush=True)
    finally:
        assert admin.put(preferences, data=before).ok
