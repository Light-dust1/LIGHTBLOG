"""Verify the Halo editor, attribution and share payload for an actual published post."""
import json
from time import monotonic, sleep
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect


def reload_published_article(visitor, selector, present=True):
    deadline = monotonic() + 12
    while True:
        response = visitor.reload(wait_until="domcontentloaded", timeout=12000)
        if response and response.ok and visitor.locator("#article-container").count():
            if bool(visitor.locator(selector).count()) == present:
                return
        assert monotonic() < deadline, (visitor.url, response.status if response else None, selector, present)
        sleep(0.25)


def verify_blog_header(console, visitor, base, publish):
    slug = "blog-header-qa"
    title = "文章头图验收"
    canonical = base + "/archives/" + slug
    assets = "/themes/theme-lightblog-creation/assets/immersive/"
    cover = assets + "hero-1.webp"
    custom = assets + "hero-3.webp"
    publish("post", "Post", "posts", slug, title, cover=cover)

    def check_header(image):
        initial = visitor.viewport_size
        try:
            for width, banner_height in ((390, 360), (1440, 400)):
                visitor.set_viewport_size({"width": width, "height": 860})
                header = visitor.locator("#page-header")
                cover_image = header.locator(".blog-header-cover")
                if image:
                    expect(header.locator("#post-info h1")).to_have_text(title)
                    expect(cover_image).to_have_attribute("data-lazy-src", image)
                    visitor.wait_for_function("""path => {
                        const image = document.querySelector('#page-header .blog-header-cover');
                        return image?.currentSrc && new URL(image.currentSrc).pathname === path;
                    }""", arg=image)
                    assert cover_image.evaluate("async img => { await img.decode(); return img.naturalWidth > 0; }")
                else:
                    expect(cover_image).to_have_count(0)
                    expect(visitor.locator("#post > #post-info h1")).to_have_text(title)
                expect(header).to_have_css("height", f"{banner_height if image else 60}px")
                expect(visitor.locator("h1.post-title")).to_have_count(1)
                expect(visitor.locator('meta[property="og:image"]')).to_have_attribute("content", base + cover)
                expect(visitor.locator(".social-share")).to_have_attribute("data-image", base + cover)
        finally:
            visitor.set_viewport_size(initial)

    assert visitor.goto(canonical).ok
    check_header(cover)

    console.goto(base + "/console/posts/editor?name=" + slug)
    settings = console.get_by_role("button", name="设置", exact=True)
    settings.click()
    dialog = console.get_by_role("dialog")
    attachment = dialog.locator(".formkit-outer").filter(has=console.get_by_text("博客 · 独立头图", exact=True))
    attachment.get_by_role("button").click()
    console.get_by_text("输入链接", exact=True).click()
    console.locator("#custom-link-form input").fill(custom)
    console.locator(".w-96:has(#custom-link-form)").get_by_role("button", name="保存", exact=True).click()
    dialog.get_by_role("button", name="保存", exact=True).click()
    banner_selector = f'#page-header img.blog-header-cover:is([src="{custom}"],[data-lazy-src="{custom}"])'
    reload_published_article(visitor, banner_selector)
    check_header(custom)

    for option, image, selector in (
        ("隐藏头图", None, "#page-header.not-top-img"),
        ("显示头图", custom, banner_selector),
    ):
        settings.click()
        mode = dialog.locator(".formkit-outer").filter(has=console.get_by_text("博客 · 文章头图", exact=True))
        mode.locator(".select-container").click()
        console.locator(".select-container-dropdown:visible").get_by_text(option, exact=True).click()
        dialog.get_by_role("button", name="保存", exact=True).click()
        reload_published_article(visitor, selector)
        check_header(image)

    assert visitor.goto(base + "/?channel=blog").ok
    thumbnail = visitor.locator('.post_cover a[title="文章头图验收"] img')
    expect(thumbnail).to_have_attribute("data-lazy-src", cover)
    print("Article header: editor attachment, hide and restore, reference heights at both widths, and stable card and share images verified.", flush=True)


def verify_blog_dates(console, visitor, base, publish):
    slug = "blog-date-qa"
    published = "2026-05-17T14:00:00.000Z"
    modified = "2026-05-17T16:00:00.000Z"
    publish("post", "Post", "posts", slug, "文章日期验收", publishTime=published)
    assert visitor.goto(base + "/archives/" + slug).ok
    created = visitor.locator(".post-meta-date-created")
    updated = visitor.locator(".post-meta-date-updated")
    published_meta = visitor.locator('meta[property="article:published_time"]')
    modified_meta = visitor.locator('meta[property="article:modified_time"]')
    expect(created).to_have_text("2026-05-17")
    expect(created).to_have_attribute("title", "发表于 2026-05-17 22:00:00")
    expect(created).to_have_attribute("datetime", published)
    expect(published_meta).to_have_attribute("content", published)
    assert updated.get_attribute("datetime") == modified_meta.get_attribute("content")

    console.goto(base + "/console/posts/editor?name=" + slug)
    settings = console.get_by_role("button", name="设置", exact=True)
    dialog = console.get_by_role("dialog")
    date_field = dialog.locator('input[name="lightblog.run/blog-updated-date"]')
    selector = f'.post-meta-date-updated[datetime="{modified}"]'
    resource = base + "/apis/content.halo.run/v1alpha1/posts/" + slug

    def save_date(value):
        date_field.fill(value)
        with console.expect_response(lambda response: response.request.method == "PUT"
                                     and response.url == resource and response.ok) as saved:
            dialog.get_by_role("button", name="保存", exact=True).click()
        annotations = saved.value.json()["metadata"].get("annotations") or {}
        assert (annotations.get("lightblog.run/blog-updated-date") or "") == value

    settings.click()
    save_date("2026-05-18")
    reload_published_article(visitor, selector)
    viewport = visitor.viewport_size
    try:
        for width in (390, 1440):
            visitor.set_viewport_size({"width": width, "height": 860})
            expect(updated).to_be_visible()
            expect(updated).to_have_text("2026-05-18")
            expect(updated).to_have_attribute("title", "更新于 2026-05-18 00:00:00")
    finally:
        visitor.set_viewport_size(viewport)
    expect(modified_meta).to_have_attribute("content", modified)
    expect(published_meta).to_have_attribute("content", published)

    settings.click()
    expect(date_field).to_have_value("2026-05-18")
    save_date("")
    reload_published_article(visitor, selector, present=False)
    assert updated.get_attribute("datetime") == modified_meta.get_attribute("content")

    settings.click()
    expect(date_field).to_have_value("")
    save_date("2026-05-18")
    reload_published_article(visitor, selector)
    print("Article dates: authored date, Shanghai date and UTC metadata matched, and clearing restored the system date.", flush=True)


def verify_blog_article_share(console, visitor, base, publish):
    slug = "blog-share-qa"
    canonical = f"{base}/archives/{slug}"
    resource = base + "/apis/content.halo.run/v1alpha1/posts/" + slug
    body = "<h2>分享与版权</h2><p>包含公开分享摘要的文章。</p>"
    headline = '文章分享验收 & "引号" </script><script id="metadata-fixture">'
    summary = "Share preview: returning notes & archive"
    publish("post", "Post", "posts", slug, headline, body=body,
            tags=["index-all", "index-pair"],
            excerpt={"autoGenerate": False, "raw": summary},
            htmlMetas=[{"property": "og:title", "content": "站长指定的分享标题"},
                       {"name": "twitter:card", "content": "summary_large_image"}])
    settings = base + "/apis/api.console.halo.run/v1alpha1/themes/theme-lightblog-creation/json-config"
    previous = console.request.get(settings).json()

    def check_share(author=None):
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
        expect(visitor.locator('meta[property="og:description"]')).to_have_attribute("content", summary)
        expect(visitor.locator('meta[name="description"]')).to_have_attribute("content", summary)
        expect(visitor.locator('meta[name="twitter:card"]')).to_have_attribute("content", "summary_large_image")
        expect(visitor.locator('meta[name="twitter:card"]')).to_have_count(1)
        expect(visitor.locator('meta[name="twitter:image"]')).to_have_attribute("content", image)
        assert set(visitor.locator('meta[property="article:tag"]').evaluate_all("nodes => nodes.map(node => node.content)")) == {"常用标签", "专题标签"}
        schema = json.loads(visitor.locator('head script[type="application/ld+json"]').text_content())
        assert schema == {"@context": "https://schema.org", "@type": "BlogPosting", "headline": headline,
                          "url": canonical, "image": image,
                          "datePublished": visitor.locator(".post-meta-date-created").get_attribute("datetime"),
                          "dateModified": visitor.locator('meta[property="article:modified_time"]').get_attribute("content"),
                          "author": [author or {"@type": "Person",
                                                "name": visitor.locator(".post-copyright__author a").text_content(),
                                                "url": visitor.locator(".post-copyright__author a").evaluate("a => a.href")}]}
        expect(visitor.locator('meta[property="article:author"]')).to_have_attribute("content", schema["author"][0]["name"])
        expect(visitor.locator("#metadata-fixture")).to_have_count(0)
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
        reload_published_article(visitor, '.post-copyright__notice a[href="https://example.org/site-license"]')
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
        reload_published_article(visitor, '.post-copyright__author a[href="https://example.org/author"]')
        expect(visitor.get_by_role("link", name="单篇署名")).to_have_attribute("href", "https://example.org/author")
        expect(visitor.locator("#post-permalink")).to_have_attribute("href", "https://example.org/original")
        expect(visitor.locator(".post-copyright-custom")).to_have_text("仅限本站展示 第二行声明", use_inner_text=True)
        expect(visitor.get_by_role("link", name="站点测试许可")).to_have_count(0)
        author = {"@type": "Person", "name": "单篇署名", "url": "https://example.org/author"}
        check_share(author)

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
        reload_published_article(visitor, ".post-copyright", present=False)
        expect(visitor.locator(".post-copyright")).to_have_count(0)
        check_share(author)
        assert visitor.evaluate("window.GLOBAL_CONFIG_SITE.pageType") == "post"
        print("Article attribution: theme license, post editor overrides and hiding with stable share URL passed.", flush=True)
    finally:
        assert console.request.put(settings, data=previous).ok
    verify_blog_header(console, visitor, base, publish)
    verify_blog_dates(console, visitor, base, publish)
    verify_blog_site_cards(console, visitor, base)


def verify_blog_site_cards(console, visitor, base):
    api = console.context.request
    settings = base + "/apis/console.api.halo.run/v1alpha1/systemconfigs/"
    basic, seo = (api.get(settings + key).json() for key in ("basic", "seo"))
    subtitle, summary = "站点副标题验收", "验收站点的分享摘要"
    logo = "/themes/theme-lightblog-creation/assets/covers/tide-avatar.webp"
    url = base + "/?channel=blog"
    configured = {**basic, "subtitle": subtitle, "logo": logo, "language": "zh-CN"}
    try:
        assert api.put(settings + "basic", data=configured).ok
        assert api.put(settings + "seo", data={**seo, "description": summary}).ok
        visitor.wait_for_function("""async ({url, subtitle, summary}) => {
          const response = await fetch(url, {cache:'no-store'});
          if (!response.ok) return false;
          const html = new DOMParser().parseFromString(await response.text(), 'text/html');
          return html.title.endsWith(subtitle) && html.querySelector('meta[property="og:description"]')?.content === summary
            && html.querySelector('meta[name="description"]')?.content === summary;
        }""", arg={"url": url, "subtitle": subtitle, "summary": summary})
        for path, title in (("/?channel=blog", "Lottery QA"), ("/archives", "Archives"),
                            ("/categories", "categories"), ("/tags", "tags"), ("/?channel=blog&view=links", "link"),
                            ("/tags/index-all", "Lottery QA"), ("/categories/index-child", "Lottery QA")):
            assert visitor.goto(base + path, wait_until="domcontentloaded").ok
            tags = visitor.locator("head")
            expect(tags.locator('[property="og:title"]')).to_have_attribute("content", title)
            expect(tags.locator('[property="og:url"]')).to_have_attribute("content", base + path)
            expect(tags.locator('[property="og:locale"]')).to_have_attribute("content", "zh_CN")
            expect(tags.locator('[property="og:image"]')).to_have_attribute("content", base + logo)
            expect(tags.locator('[name="twitter:image"]')).to_have_attribute("content", base + logo)
            expect(tags.locator('[name="description"]')).to_have_attribute("content", summary)
            expect(tags.locator('[name="format-detection"]')).to_have_attribute("content", "telephone=no")
        for language, locale in (("en", "en_US"), ("es", "es_ES"), ("zh-TW", "zh_TW")):
            assert api.put(settings + "basic", data={**configured, "language": language}).ok
            visitor.wait_for_function("""async ([url, locale]) => {
              const response = await fetch(url, {cache:'no-store'});
              if (!response.ok) return false;
              const html = new DOMParser().parseFromString(await response.text(), 'text/html');
              return html.querySelector('meta[property="og:locale"]')?.content === locale;
            }""", arg=[url, locale])
    finally:
        assert api.put(settings + "basic", data=basic).ok
        assert api.put(settings + "seo", data=seo).ok
    print("Blog social cards: configured subtitle, description, locale and logo used across the blog and indexes.", flush=True)
