"""Use the native console to verify the opt-in legacy bookmark and column drafts."""
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect

from access_console import sign_in


def verify_owner_console(console, browser, base, login=None):
    api = console.context.request
    desk = base + "/console/creation-content"
    console_api = base + "/apis/api.console.halo.run/v1alpha1/"
    config = console_api + "themes/theme-lightblog-creation/json-config"
    old_config = api.get(config).json()
    categories = {"albums": "owner-albums-qa", "notes": "owner-notes-qa"}
    for name in categories.values():
        response = api.post(base + "/apis/content.halo.run/v1alpha1/categories", data={
            "kind": "Category", "apiVersion": "content.halo.run/v1alpha1", "metadata": {"name": name},
            "spec": {"slug": name, "displayName": name, "priority": 0},
        })
        assert response.ok, response.text()
    response = api.put(config, data={**old_config, "collections": {**old_config["collections"], **categories}})
    assert response.ok, response.text()

    console.goto(desk)
    paths = console.get_by_role("textbox", name="旧链接路径（每行一条）")
    paths.fill("/app")
    console.get_by_role("button", name="发布识别的路径 (1)").click()
    expect(console.get_by_role("status")).to_contain_text("已提交发布 1 个，保留已有 0 个，失败 0 个。")

    for width in (390, 1440):
        public = browser.new_page(viewport={"width": width, "height": 860})
        try:
            public.goto(base + "/app?redirect_uri=https%3A%2F%2Foutside.example%2F#drafts")
            expect(public.locator("#login-form")).to_be_visible()
            login_url = urlsplit(public.url)
            assert login_url.path == "/login" and login_url.netloc == urlsplit(base).netloc
            redirect = parse_qs(login_url.query).get("redirect_uri", [])
            assert redirect in ([], ["/console/creation-content"]), redirect
            if login and width == 390:
                sign_in(public, *login)
                public.wait_for_url(desk)
                expect(public.get_by_role("heading", name="创世内容", exact=True)).to_be_visible()
        finally:
            public.close()
    if login:
        member_name = "owner-shortcut-member-qa"
        member = api.post(console_api + "users", data={"name": member_name, "displayName": "书签验收会员",
                                                       "email": "owner-shortcut@example.invalid", "password": login[1],
                                                       "roles": []})
        assert member.ok, member.text()
        signed_in = browser.new_page()
        try:
            signed_in.goto(base + "/app")
            expect(signed_in.locator("#login-form")).to_be_visible()
            sign_in(signed_in, member_name, login[1])
            expect(signed_in.locator("#login-form")).to_be_hidden()
            assert signed_in.context.request.get(config).status == 403
            expect(signed_in.get_by_role("heading", name="创世内容", exact=True)).to_have_count(0)
        finally:
            signed_in.close()
    no_script = browser.new_page(java_script_enabled=False)
    try:
        assert no_script.goto(base + "/app").ok
        expect(no_script.get_by_role("link", name="打开创世内容管理台")).to_have_attribute("href", "/console/creation-content")
    finally:
        no_script.close()

    console.goto(base + "/app")
    console.wait_for_url(desk)
    expect(console.get_by_role("link", name="用户与邮箱")).to_have_attribute("href", "/console/users")
    expect(console.get_by_role("link", name="新建碎语")).to_have_attribute("href", "/console/posts/editor?category=owner-notes-qa")
    previous_cache = console.evaluate("localStorage.getItem('post-content-cache')")
    try:
        console.evaluate("""localStorage.setItem('post-content-cache', JSON.stringify([
          {name: '', content: '<p>通用草稿留存</p>', version: 0},
          {name: 'category:owner-albums-qa', content: '<p>相册草稿本地内容</p>', version: 0},
        ]))""")
        console.get_by_role("link", name="新建相册", exact=True).click()
        console.wait_for_url(base + "/console/posts/editor?category=owner-albums-qa")
        editor = console.locator(".tiptap.ProseMirror")
        expect(editor).to_have_text("相册草稿本地内容")
        title = "创世相册草稿验收"
        console.get_by_placeholder("请输入标题").fill(title)
        with console.expect_response(lambda result: result.request.method == "POST" and result.url == console_api + "posts") as saved:
            console.get_by_role("button", name="保存", exact=True).click()
        assert saved.value.ok, saved.value.text()
        post = saved.value.json()
        assert post["spec"]["categories"] == [categories["albums"]] and post["spec"]["publish"] is False
        assert "通用草稿留存" in console.evaluate("localStorage.getItem('post-content-cache')")

        console.goto(desk)
        console.get_by_role("link", name="草稿箱", exact=True).click()
        console.wait_for_url(lambda url: urlsplit(url).path == "/console/posts" and "status=" in url)
        phase = parse_qs(urlsplit(console.url).query)["status"]
        assert phase == ["content.halo.run/published=false"]
        expect(console.get_by_text(title, exact=True)).to_be_visible()

        name = post["metadata"]["name"]
        console.goto(base + f"/console/posts/editor?name={name}&category={categories['notes']}")
        expect(console.get_by_placeholder("请输入标题")).to_have_value(title)
        with console.expect_response(lambda result: result.request.method == "PUT" and
                                     result.url == console_api + f"posts/{name}/content") as resaved:
            console.get_by_role("button", name="保存", exact=True).click()
        assert resaved.value.ok
        assert resaved.value.json()["spec"]["categories"] == [categories["albums"]]
    finally:
        console.evaluate("""previous => previous === null ? localStorage.removeItem('post-content-cache') :
                           localStorage.setItem('post-content-cache', previous)""", previous_cache)
        assert api.put(config, data=old_config).ok
    print("Owner console: opt-in bookmark, native login, categorized draft, isolated local cache and draft filter verified.",
          flush=True)
