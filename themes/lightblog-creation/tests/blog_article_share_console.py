"""Verify the Halo editor, attribution and share payload for an actual published post."""
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect


def verify_blog_article_share(console, visitor, base, publish):
    slug = "blog-share-qa"
    canonical = f"{base}/archives/{slug}"
    resource = base + "/apis/content.halo.run/v1alpha1/posts/" + slug
    body = "<h2>分享与版权</h2><p>包含公开分享摘要的文章。</p>"
    publish("post", "Post", "posts", slug, "文章分享验收", body=body,
            htmlMetas=[{"property": "og:title", "content": "站长指定的分享标题"}])
    settings = base + "/apis/api.console.halo.run/v1alpha1/themes/theme-lightblog-creation/json-config"
    previous = console.request.get(settings).json()

    def reload_published_article(selector, present=True):
        visitor.wait_for_function("""async ({url, selector, present}) => {
            const response = await fetch(url, {cache: 'no-store', headers: {Accept: 'text/html'}});
            if (!response.ok) return false;
            const html = new DOMParser().parseFromString(await response.text(), 'text/html');
            return html.querySelector('#article-container') && Boolean(html.querySelector(selector)) === present;
        }""", arg={"url": visitor.url, "selector": selector, "present": present}, polling=250, timeout=12000)
        response = visitor.reload()
        assert response and response.ok, (response.status if response else None, visitor.url)

    def check_share():
        expect(visitor.locator('link[rel="canonical"]')).to_have_attribute("href", canonical)
        expect(visitor.locator('meta[property="og:title"]')).to_have_attribute("content", "站长指定的分享标题")
        expect(visitor.locator('meta[property="og:title"]')).to_have_count(1)
        expect(visitor.locator('meta[property="og:url"]')).to_have_attribute("content", canonical)
        panel = visitor.locator(".social-share")
        expect(panel).to_have_attribute("data-url", canonical)
        icons = panel.locator(".social-share-icon")
        expect(icons).to_have_count(5)
        assert icons.evaluate_all("icons => icons.map(icon => icon.className.split('icon-')[1])") == [
            "facebook", "twitter", "wechat", "weibo", "qq",
        ]
        image = panel.get_attribute("data-image")
        assert image.startswith(base + "/themes/"), image
        expect(visitor.locator('meta[property="og:image"]')).to_have_attribute("content", image)
        for platform, field in (("facebook", "u"), ("twitter", "url"), ("weibo", "url"), ("qq", "url")):
            params = parse_qs(urlsplit(panel.locator(".icon-" + platform).get_attribute("href")).query)
            assert params[field] == [canonical], params
            if platform in ("weibo", "qq"):
                assert params["pic" if platform == "weibo" else "pics"] == [image], params

    assert visitor.goto(canonical + "?from=qa").ok
    check_share()
    expect(visitor.locator("#post-permalink")).to_have_attribute("href", canonical)
    expect(visitor.locator(".post-copyright__notice")).to_have_count(0)

    try:
        console.goto(base + "/console/theme/settings/reader?theme=theme-lightblog-creation")
        console.locator("input[name=licenseName]").fill("站点测试许可")
        console.locator("input[name=licenseUrl]").fill("https://example.org/site-license")
        with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
            console.get_by_role("button", name="保存", exact=True).click()
        assert saved.value.ok
        reload_published_article('.post-copyright__notice a[href="https://example.org/site-license"]')
        expect(visitor.locator(".post-copyright__notice")).to_contain_text("站点测试许可")
        expect(visitor.get_by_role("link", name="站点测试许可")).to_have_attribute("href", "https://example.org/site-license")

        console.goto(base + "/console/posts/editor?name=" + slug)
        console.get_by_role("button", name="设置", exact=True).click()
        prefix = "lightblog.run/blog-copyright-"
        for field, value in (("author", "单篇署名"), ("author-url", "https://example.org/author"),
                             ("source-url", "https://example.org/original"),
                             ("notice", "仅限本站展示\n第二行声明")):
            console.locator(f'[name="{prefix}{field}"]').fill(value)
        console.get_by_role("dialog").get_by_role("button", name="保存", exact=True).click()
        console.wait_for_function("""async url => {
            const response = await fetch(url, {cache: 'no-store'});
            if (!response.ok) return false;
            const post = await response.json();
            return post.metadata.annotations?.['lightblog.run/blog-copyright-author'] === '单篇署名';
        }""", arg=resource)
        reload_published_article('.post-copyright__author a[href="https://example.org/author"]')
        expect(visitor.get_by_role("link", name="单篇署名")).to_have_attribute("href", "https://example.org/author")
        expect(visitor.locator("#post-permalink")).to_have_attribute("href", "https://example.org/original")
        expect(visitor.locator(".post-copyright-custom")).to_have_text("仅限本站展示 第二行声明", use_inner_text=True)
        expect(visitor.get_by_role("link", name="站点测试许可")).to_have_count(0)
        check_share()

        console.get_by_role("button", name="设置", exact=True).click()
        copyright_setting = console.locator(".formkit-outer").filter(
            has=console.get_by_text("博客 · 版权区块", exact=True),
        )
        copyright_setting.locator(".select-container").click()
        console.locator(".select-container-dropdown:visible").get_by_text("隐藏", exact=True).click()
        console.get_by_role("dialog").get_by_role("button", name="保存", exact=True).click()
        console.wait_for_function("""async url => {
            const response = await fetch(url, {cache: 'no-store'});
            if (!response.ok) return false;
            const post = await response.json();
            return post.metadata.annotations?.['lightblog.run/blog-copyright'] === 'hide';
        }""", arg=resource)
        reload_published_article(".post-copyright", present=False)
        expect(visitor.locator(".post-copyright")).to_have_count(0)
        check_share()
        assert visitor.evaluate("window.GLOBAL_CONFIG_SITE.pageType") == "post"
        print("Article attribution: theme license, post editor overrides and hiding with stable share URL passed.", flush=True)
    finally:
        assert console.request.put(settings, data=previous).ok
