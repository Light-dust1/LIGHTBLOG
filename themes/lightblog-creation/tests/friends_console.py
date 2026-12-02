"""Exercise the public friend application form against a fresh Halo with real moderation."""
import json
import re
from datetime import datetime, timezone
from time import monotonic, sleep
from urllib.parse import parse_qs, urlsplit
from playwright.sync_api import expect


def verify_friend_card_yaml(console, base):
    url = base + "/?channel=friends"
    blog_url = base + "/?channel=blog&view=links"
    settings = base + "/apis/console.api.halo.run/v1alpha1/systemconfigs/basic"
    original = console.request.get(settings).json()
    title = "出版室: 日记"
    bio = '第一行 "欢迎"\navatar: /readme-example.png'
    avatar = "/themes/theme-lightblog-creation/assets/immersive/hero-1.webp?source=friend"
    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="个人栏目设置").click()
    intro = console.locator("textarea[name=bio]")
    original_intro = intro.input_value()

    def save_intro(value):
        intro.fill(value)
        with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as result:
            console.get_by_role("button", name="保存", exact=True).click()
        assert result.value.ok

    def wait_for_card(name, description):
        console.wait_for_function("""async ([url, name, description]) => {
            const response = await fetch(url, {cache: 'no-store', headers: {Accept: 'text/html'}});
            const page = new DOMParser().parseFromString(await response.text(), 'text/html');
            return page.querySelector('[data-friend-field="name"]')?.textContent === name &&
                page.querySelector('[data-friend-field="desc"]')?.textContent === description;
        }""", arg=[url, name, description], polling=250, timeout=12000)

    context = console.context.browser.new_context(permissions=["clipboard-read", "clipboard-write"],
                                                   viewport={"width": 390, "height": 860})
    try:
        assert console.request.put(settings, data={**original, "title": title, "subtitle": "", "logo": avatar}).ok
        save_intro(bio)
        wait_for_card(title, bio)
        page = context.new_page()
        name = json.dumps(title, ensure_ascii=False)
        description = json.dumps(bio, ensure_ascii=False)
        expected = f"name: {name}\ndesc: {description}\nurl: {base}\navatar: {base}{avatar}"
        page.goto(url, wait_until="domcontentloaded")
        card = page.locator(".friends-winter-link-panel pre")
        expect(card).to_have_text(expected)
        copy = page.locator(".friends-winter-copy-button")
        expect(copy).to_have_text("复制")
        copy.click()
        expect(copy).to_have_text("已复制")
        clipboard = page.evaluate("navigator.clipboard.readText()").replace("\r\n", "\n")
        assert clipboard == expected, (clipboard, expected)
        page.set_viewport_size({"width": 1440, "height": 860})
        with page.expect_response(re.compile(r"/assets/friend-card\.mjs\?v=[^&]+$")) as formatter:
            assert page.goto(blog_url).ok
        assert formatter.value.ok
        page.evaluate("async () => { await window.blogCodeReady; }")
        samples = page.locator(".flink-desc > pre > code.hljs")
        expect(samples).to_have_count(2)
        expect(samples.first).to_have_text(f"- name: {name}\n  url: {base}\n  desc: {description}\n  image: {base}{avatar}")
        expect(page.locator(".flink-desc figure.highlight")).to_have_count(0)
    finally:
        context.close()
        restored = console.request.put(settings, data=original)
        save_intro(original_intro)
        assert restored.ok
        wait_for_card(original["title"], original_intro or original.get("subtitle") or "")
    print("Friends YAML: configured punctuation and multiline text copied correctly; blog samples remained preformatted.", flush=True)


def verify_guestbook_identity(console, base, publish):
    subject_name = "guestbook-identity-qa"
    publish("page", "SinglePage", "singlepages", subject_name, "公开留言验收", template="page_guestbook.html")
    subject = {"group": "content.halo.run", "version": "v1alpha1", "kind": "SinglePage", "name": subject_name}
    approved, hidden = "公开小纸条", "仅管理员可见的小纸条"
    for name, text, hide in [("identity-public", approved, False), ("identity-hidden", hidden, True)]:
        response = console.request.post(base + "/apis/content.halo.run/v1alpha1/comments", data={
            "kind": "Comment", "apiVersion": "content.halo.run/v1alpha1", "metadata": {"name": name},
            "spec": {"raw": text, "content": f"<p>{text}</p>", "creationTime": "2026-05-01T00:00:00Z",
                     "owner": {"kind": "Email", "name": "guestbook-qa@example.invalid", "displayName": "访客"},
                     "approved": True, "hidden": hide, "priority": 0, "top": False,
                     "allowNotification": False, "subjectRef": subject},
        })
        assert response.ok, response.text()

    held_permissions = []
    public_pages = []
    managed_pages = []
    page = console.context.new_page()
    anonymous = console.context.browser.new_context()
    try:
        page.route("**/apis/api.console.halo.run/v1alpha1/users/-/permissions", lambda route: held_permissions.append(route))

        def paginate_while_waiting(route):
            query = parse_qs(urlsplit(route.request.url).query)
            assert query.get("name") == [subject_name], query
            assert "cookie" not in route.request.all_headers()
            public_pages.append(query["page"][0])
            if query["page"] == ["1"]:
                response = anonymous.request.get(route.request.url)
                assert response.ok, response.text()
                route.fulfill(json={**response.json(), "hasNext": True})
            else:
                route.fulfill(json={"items": [{"metadata": {"name": "identity-page-two"},
                    "spec": {"raw": "公开第二页的小纸条", "approved": True}}], "hasNext": False})

        def record_managed(route):
            query = parse_qs(urlsplit(route.request.url).query)
            managed_pages.append(query["page"][0])
            route.continue_()

        page.route("**/apis/api.halo.run/v1alpha1/comments?*", paginate_while_waiting)
        page.route("**/apis/api.console.halo.run/v1alpha1/comments?*", record_managed)
        assert page.goto(base + "/" + subject_name, wait_until="domcontentloaded").ok
        expect(page.get_by_text(approved, exact=True)).to_be_visible()
        expect(page.get_by_text(hidden, exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="删除", exact=True)).to_have_count(0)
        page.get_by_role("button", name="加载更多", exact=True).click()
        expect(page.get_by_text("公开第二页的小纸条", exact=True)).to_be_visible()
        assert len(held_permissions) == 1 and public_pages == ["1", "2"] and not managed_pages

        held_permissions[0].continue_()
        expect(page.get_by_text(hidden, exact=True)).to_be_visible()
        expect(page.get_by_text(approved, exact=True)).to_have_count(1)
        expect(page.get_by_text("公开第二页的小纸条", exact=True)).to_have_count(0)
        expect(page.get_by_role("button", name="删除", exact=True)).to_have_count(2)
        assert managed_pages == ["1"] and public_pages == ["1", "2"]
    finally:
        page.close()
        anonymous.close()
    print("Guestbook: public notes and pagination opened before identity; authorized moderation replaced the list from page one.", flush=True)


def verify_friends(console, visitor, base, publish):
    admin = console.context.request
    slug = "friends-qa"
    address = base + "/" + slug
    comment_api = base + "/apis/api.halo.run/v1alpha1/comments"
    query = "?group=content.halo.run&version=v1alpha1&kind=SinglePage&name=" + slug
    settings = base + "/apis/console.api.halo.run/v1alpha1/systemconfigs/comment"
    publish("page", "SinglePage", "singlepages", slug, "友链验收", template="page_friends.html")
    def visit_with_policy(url, account_only):
        # Config updates are reconciled asynchronously before Thymeleaf sees them.
        expected = str(account_only).lower()
        deadline = monotonic() + 15
        while monotonic() < deadline:
            assert visitor.goto(url).ok
            board = visitor.locator("[data-friends-board]")
            if board.get_attribute("data-account-only") == expected and board.get_attribute("data-subject") == slug:
                return
        expect(board).to_have_attribute("data-account-only", expected)
        expect(board).to_have_attribute("data-subject", slug)

    original = admin.get(settings).json()
    assert admin.put(settings, data={**original, "enable": True, "systemUserOnly": False, "requireReviewForNew": True}).ok
    visit_with_policy(address, False)
    board = visitor.locator("#friends-guestbook")
    message = "QA 申请 <你好> & 一行"
    email = "friends-fixture@example.invalid"
    form = board.locator("form").first
    form.get_by_placeholder("怎么称呼你").fill("测试友邻")
    form.get_by_placeholder("you@example.com").fill(email)
    form.locator("textarea").fill(message)
    visitor.set_extra_http_headers({"X-Halo-Comment-Region": "Forged"})
    with visitor.expect_response(lambda r: r.url == comment_api and r.request.method == "POST") as created:
        form.get_by_role("button", name="评论", exact=True).click()
    assert created.value.ok, created.value.text()
    visitor.set_extra_http_headers({})
    expect(form).to_contain_text("等待审核")
    name = created.value.json()["metadata"]["name"]
    public = visitor.context.request
    assert not public.get(comment_api + query).json()["items"]
    resource = base + "/apis/content.halo.run/v1alpha1/comments/" + name
    assert admin.get(resource).json()["spec"]["owner"]["name"] == email
    approval = [{"op": "add", "path": "/spec/approved", "value": True},
                {"op": "add", "path": "/spec/approvedTime", "value": datetime.now(timezone.utc).isoformat()}]
    deadline = monotonic() + 5
    while True:
        response = admin.patch(resource, data=approval, headers={"Content-Type": "application/json-patch+json"})
        if response.status != 409 or monotonic() >= deadline:
            assert response.ok, response.text()
            break
        sleep(0.15)
    visitor.reload()
    card = board.locator(".friends-comment-card")
    expect(card).to_contain_text(message)
    expect(card).to_contain_text("测试友邻")
    expect(card).to_contain_text("本地")
    expect(card).to_contain_text("访客")
    guest = public.get(comment_api + query).json()["items"][0]
    assert guest["ipRegion"] == "本地" and guest["siteOwner"] is False
    assert email not in public.get(comment_api + query).text()
    assert email not in card.inner_text()
    card.get_by_role("button", name="回复这条留言").click()
    expect(card.get_by_role("link", name="去登录")).to_have_attribute("href", "/login?redirect_uri=%2Ffriends-qa%23friends-guestbook")
    console.goto(address)
    panel = console.locator("#friends-guestbook")
    expect(panel.locator("form").first).to_contain_text("身份登录")
    for depth, text in enumerate(("已收到申请", "第二层跟进")):
        parent = panel.locator(".friends-comment-reply-card" if depth else ".friends-comment-card").last
        parent.get_by_role("button", name="回复这条留言").click()
        editor = panel.get_by_placeholder("接着这条回复往下说..." if depth else "在这条申请下面回复...")
        editor.fill(text)
        with console.expect_response(lambda r: r.url == comment_api + "/" + name + "/reply" and r.request.method == "POST") as reply:
            panel.get_by_role("button", name="提交回复", exact=True).click()
        assert reply.value.ok, reply.value.text()
        expect(panel.locator(".friends-comment-reply-card").last).to_contain_text(text)
        expect(panel.locator(".friends-comment-reply-card").last).to_contain_text("站长")
    visitor.reload()
    expect(board.locator(".friends-comment-reply-card")).to_have_count(2)
    expect(board.locator(".friends-comment-reply-card").last).to_contain_text("第二层跟进")
    replies = public.get(comment_api + "/" + name + "/reply").json()["items"]
    assert len(replies) == 2 and all(r["siteOwner"] and r["ipRegion"] == "本地" for r in replies)
    board.get_by_role("button", name="收起", exact=True).click()
    expect(board.locator(".friends-comment-reply-card")).to_have_count(0)
    board.get_by_role("button", name="回复 2", exact=True).click()
    expect(board.locator(".friends-comment-reply-card")).to_have_count(2)
    console.goto(base + "/console/creation-content")
    console.get_by_role("link", name="个人栏目设置").click()
    field = console.locator(".formkit-outer").filter(has=console.get_by_text("友链留言内容来源", exact=True))
    search = field.locator("input").first
    search.click()
    search.fill("友链验收")
    console.get_by_text("友链验收", exact=True).last.click()
    with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
        console.get_by_role("button", name="保存", exact=True).click()
    assert saved.value.ok
    assert visitor.goto(base + "/?channel=friends").ok
    expect(visitor.locator("[data-friends-board]")).to_have_attribute("data-subject", slug)
    expect(visitor.locator("#friends-guestbook .friends-comment-card")).to_contain_text(message)
    expect(visitor.locator("#friends-guestbook .friends-comment-reply-card")).to_have_count(2)
    assert admin.put(settings, data={**original, "enable": True, "systemUserOnly": True}).ok
    visit_with_policy(base + "/?channel=friends", True)
    expect(board.locator("form").first.get_by_role("link", name="去登录")).to_be_visible()
    console.goto(base + "/?channel=friends")
    signed_form = console.locator("#friends-guestbook form").first
    expect(signed_form.get_by_placeholder("you@example.com")).to_have_value("lottery@example.invalid")
    signed_form.locator("textarea").fill("账户友链申请")
    with console.expect_response(lambda r: r.url == comment_api and r.request.method == "POST") as signed:
        signed_form.get_by_role("button", name="评论", exact=True).click()
    assert signed.value.ok, signed.value.text()
    assert signed.value.json()["spec"]["owner"]["kind"] == "User"
    visitor.reload()
    expect(visitor.locator(".friends-comment-card").filter(has_text="账户友链申请")).to_contain_text("站长")
    assert admin.put(settings, data=original).ok
    print("Friends: visitor submission, private email, moderation, anonymous login prompt, signed nested replies and collapse passed.", flush=True)
    verify_friend_card_yaml(console, base)
    verify_guestbook_identity(console, base, publish)
