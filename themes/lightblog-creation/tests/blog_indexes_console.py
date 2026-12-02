"""Verify Halo's published data, archive periods, nested categories and numbered pagination."""
import json
import os
import re
from urllib.parse import urljoin, urlsplit
from urllib.request import urlopen

from playwright.sync_api import expect
from compare_related import compare


def compare_reference_counts(request, base, reference, publish):
    with urlopen(reference, timeout=15) as response:
        blog = response.read().decode("utf-8")
    links = re.findall(r'<a class="article-title" href="(/20[^"]+)"', blog)[:10]
    assert len(links) == 10, reference
    for index, link in enumerate(links):
        with urlopen(urljoin(reference, link), timeout=15) as response:
            html = response.read().decode("utf-8")
        article = re.search(r'<article[^>]+id="article-container"[^>]*>(.*?)</article>', html, re.S)
        metrics = re.search(r'class="word-count">([^<]+)</span>.*?阅读时长:</span><span>([^<]+)</span>', html, re.S)
        assert article and metrics, link
        name = f"index-meta-reference-{index}"
        publish("post", "Post", "posts", name, name, body=article[1], allowComment=False)
        local = request.get(base + "/archives/" + name)
        assert local.ok, (link, local.status)
        actual = re.search(r'class="word-count">([^<]+)</span>.*?class="reading-time">([^<]+)</span>', local.text(), re.S)
        assert actual and actual.groups() == metrics.groups(), (link, actual.groups() if actual else None, metrics.groups())
    print(f"Blog post metadata: rendered counts and reading times matched {len(links)} live articles.", flush=True)


def verify_related_preview_parameter(visitor, url):
    def preview_markup(route):
        response = route.fetch()
        html, count = re.subn(r'(data-posts-api="[^"?]+)"', r'\1?preview-theme=qa-description-preview"',
                               response.text(), count=1)
        assert response.ok and count == 1
        route.fulfill(response=response, body=html)

    visitor.route(url, preview_markup)
    try:
        with visitor.expect_response(lambda response: response.ok and
                                     urlsplit(response.url).path.endswith("/tags/index-all/posts")):
            assert visitor.goto(url).ok
        expect(visitor.locator(".relatedPosts-list a")).to_have_count(6)
    finally:
        visitor.unroute(url, preview_markup)


def verify_blog_indexes(console, visitor, base, publish, category):
    api = console.context.request
    canonical = visitor.locator('head link[rel="canonical"]')
    structured = visitor.locator('head script[type="application/ld+json"]')
    content = base + "/apis/content.halo.run/v1alpha1/"
    settings = base + "/apis/console.api.halo.run/v1alpha1/systemconfigs/post"
    original = api.get(settings).json()
    assert api.put(settings, data={**original, "archivePageSize": 2, "categoryPageSize": 2,
                                   "tagPageSize": 2, "postPageSize": 2}).ok
    category("index-empty", "空分类")
    parent = {"apiVersion": "content.halo.run/v1alpha1", "kind": "Category", "metadata": {"name": "index-parent"},
              "spec": {"slug": "index-parent", "displayName": "索引父分类", "priority": 0}}
    assert api.post(content + "categories", data=parent).ok
    child = {"apiVersion": parent["apiVersion"], "kind": "Category", "metadata": {"name": "index-child"},
             "spec": {"slug": "index-child", "displayName": "索引子分类", "parent": "index-parent", "priority": 0}}
    assert api.post(content + "categories", data=child).ok
    for key, label in [("index-all", "常用标签"), ("index-one", "低频标签"), ("index-pair", "专题标签")]:
        tag = {"apiVersion": "content.halo.run/v1alpha1", "kind": "Tag", "metadata": {"name": key},
               "spec": {"slug": key, "displayName": label}}
        assert api.post(content + "tags", data=tag).ok
    dates = ["2019-09-15", "2020-01-20", "2020-07-10", "2021-08-12", "2022-01-08", "2022-11-01", "2022-11-22"]
    descriptions = {1: "作者手填的简介 & <原样文字>", 5: "相邻文章的手填简介"}
    titles = []
    for i, date in enumerate(dates):
        title = "索引文章" + str(i + 1)
        titles.append(title)
        publish("post", "Post", "posts", "index-test-" + str(i), title,
                tags=["index-all"] + (["index-one"] if i == 0 else []) + (["index-pair"] if i in (1, 6) else []),
                categories=["index-child"],
                excerpt={"autoGenerate": i != 0 and i not in descriptions,
                         "raw": descriptions.get(i, "  " if i == 0 else "停用的旧简介")},
                cover="/themes/theme-lightblog-creation/assets/covers/01.webp" if i % 2 == 0 else "",
                publishTime=date + "T08:00:00Z")
    # The publish endpoint returns before the category controller updates its visible count.
    console.wait_for_function("""async ([url, expected]) =>
      (await (await fetch(url)).json()).status?.visiblePostCount === expected""",
                              arg=[content + "categories/index-child", len(titles)], polling=200)
    assert visitor.goto(base + "/categories").ok
    expect(canonical).to_have_attribute("href", base + "/categories")
    parent_link = visitor.locator(".category-lists").get_by_role("link", name="索引父分类", exact=True)
    branch = parent_link.locator("xpath=..")
    child = branch.locator(".category-list-child .category-list-link")
    expect(child).to_have_text("索引子分类")
    expect(branch.locator(".category-list-child .category-list-count")).to_have_text("7")
    child.click()
    timeline = visitor.locator("#category")
    expect(timeline.locator(".article-sort-title")).to_have_text("分类 - 索引子分类")
    expect(timeline.locator(".article-sort-item.year")).to_have_text(["2022"])
    expect(timeline.locator(".article-sort-item-title")).to_have_text(titles[-2:][::-1])
    nav = visitor.locator("#pagination")
    expect(nav.locator(".page-number")).to_have_text(["1", "2", "4"])
    expect(nav.locator(".space")).to_have_text("…")
    nav.get_by_role("link", name="下一页").click()
    expect(nav.locator(".current")).to_have_text("2")
    expect(canonical).to_have_attribute("href", base + "/categories/index-child/page/2")
    expect(timeline.locator(".article-sort-item.year")).to_have_text(["2022", "2021"])
    nav.get_by_role("link", name="4", exact=True).click()
    expect(timeline.locator(".article-sort-item-title")).to_have_text([titles[0]])
    expect(nav.get_by_role("link", name="下一页")).to_have_count(0)
    nav.get_by_role("link", name="1", exact=True).click()
    expect(nav.locator(".current")).to_have_text("1")
    link = timeline.locator(".article-sort-item-title").first
    link.click()
    expect(visitor.locator("h1.post-title")).to_have_text(titles[-1])
    neighbors = visitor.locator("#pagination.pagination-post")
    following = neighbors.locator("a").filter(has_text="下一篇")
    expect(following).to_contain_text(titles[-2])
    expect(following.locator(".info-2")).to_have_text(descriptions[5])
    recommended = visitor.locator(".relatedPosts-list a")
    expect(recommended).to_have_count(6)
    expect(recommended.first.locator(".info-item-2")).to_have_text(titles[1])
    expect(recommended.first.locator(".info-2")).to_have_text(descriptions[1])
    for i in (0, 4):
        without_description = recommended.filter(has=visitor.locator(".info-item-2", has_text=titles[i]))
        expect(without_description).to_have_class(re.compile(r"\bno-desc\b"))
        expect(without_description.locator(".info-2")).to_have_count(0)
    expect(recommended.first.locator("time")).to_have_text(dates[1])
    assert titles[-1] not in recommended.locator(".info-item-2").all_text_contents()
    if reference := os.getenv("LIGHTBLOG_COMPARE_BLOG_REFERENCE"):
        compare(visitor, reference)
    verify_related_preview_parameter(visitor, base + "/archives/index-test-6?qa-preview-endpoint=1")
    recommended.first.click()
    expect(visitor.locator("h1.post-title")).to_have_text(titles[1])
    expect(neighbors.locator("a").filter(has_text="上一篇")).to_contain_text(titles[2])
    expect(neighbors.locator("a").filter(has_text="下一篇")).to_contain_text(titles[0])
    expect(neighbors.locator("a.no-desc")).to_have_count(2)
    expect(neighbors.locator(".info-2")).to_have_count(0)
    visitor.goto(base + "/tags")
    expect(canonical).to_have_attribute("href", base + "/tags")
    cloud = visitor.locator(".tag-cloud-list")
    common = cloud.get_by_text("常用标签", exact=True)
    scarce = cloud.get_by_text("低频标签", exact=True)
    assert common.evaluate("e=>parseFloat(e.style.fontSize)") > scarce.evaluate("e=>parseFloat(e.style.fontSize)")
    states = cloud.locator("a").evaluate_all("links=>links.map(e=>[e.textContent,e.style.cssText])")
    visitor.reload()
    expect(cloud.locator("a").first).to_be_visible()
    assert cloud.locator("a").evaluate_all("links=>links.map(e=>[e.textContent,e.style.cssText])") == states
    common.click()
    expect(visitor.locator("#tag .article-sort-title")).to_have_text("标签 - 常用标签")
    visitor.goto(base + "/archives/2022")
    expect(canonical).to_have_attribute("href", base + "/archives/2022")
    expect(visitor.locator("#archive .article-sort-title")).to_have_text("全部文章 - 3")
    visitor.locator("#pagination .next").click()
    expect(visitor.locator("#archive .article-sort-item-title")).to_have_text([titles[4]])
    expect(canonical).to_have_attribute("href", base + "/archives/2022/page/2")
    expect(structured).to_have_count(0)
    expect(visitor.locator('head meta[property="og:type"]')).to_have_attribute("content", "website")
    expect(visitor.locator('head meta[property="og:url"]')).to_have_attribute("content", base + "/archives/2022/page/2")
    month = visitor.locator(".card-archive-list-link").filter(has_text="十一月 2022")
    expect(month.locator(".card-archive-list-count")).to_have_text("2")
    month.click()
    expect(visitor.locator("#archive .article-sort-title")).to_have_text("全部文章 - 2")
    expect(visitor.locator(".article-sort-item-title")).to_have_text(titles[-2:][::-1])
    expect(visitor.locator("#pagination")).to_have_count(0)
    visitor.goto(base + "/categories/index-empty")
    expect(visitor.locator("#category .empty-list")).to_be_visible()
    pinned = api.patch(content + "posts/index-test-1", headers={"Content-Type": "application/json-patch+json"},
                       data=[{"op": "add", "path": "/spec/pinned", "value": True}])
    assert pinned.ok, pinned.text()
    visitor.goto(base + "/?channel=blog&utm_source=qa")
    expect(canonical).to_have_attribute("href", base + "/?channel=blog")
    website = json.loads(structured.text_content())
    assert website == {"@context": "https://schema.org", "@type": "WebSite", "name": "Lottery QA",
                       "alternateName": [urlsplit(base).hostname], "url": base + "/?channel=blog"}, website
    expect(visitor).to_have_title("Lottery QA")
    expect(visitor.locator('head meta[property="og:title"]')).to_have_attribute("content", "Lottery QA")
    expect(visitor.locator('head meta[property="og:url"]')).to_have_attribute("content", base + "/?channel=blog")
    expect(visitor.locator('head meta[name="twitter:card"]')).to_have_attribute("content", "summary")
    expect(visitor.locator('head meta[name="theme-color"]')).to_have_attribute("content", "#ffffff")
    first_card = visitor.locator(".recent-post-item").first
    expect(first_card.locator(".sticky")).to_have_count(1)
    expect(first_card.locator(".article-title")).to_have_text(titles[1])
    expect(first_card.locator(".post_cover")).to_have_count(0)
    expect(first_card.locator(".article-meta__categories")).to_have_text("索引子分类")
    expect(first_card.locator(".article-meta__tags")).to_have_count(2)
    expect(first_card.locator(".content")).to_have_text(descriptions[1])
    expect(visitor.locator(".recent-post-item").nth(1).locator(".content")).to_have_count(0)
    recent = visitor.locator(".card-recent-post .aside-list-item")
    expect(recent).to_have_count(5)
    assert titles[1] not in recent.locator(".title").all_text_contents()
    for row in recent.all():
        title = row.locator(".title")
        expect(title).to_have_attribute("title", title.text_content())
        if row.locator(".thumbnail").count():
            expect(row.locator(".thumbnail")).to_have_attribute("href", title.get_attribute("href"))
            expect(row.locator(".thumbnail img")).to_have_js_property("loading", "auto")
    info = visitor.locator(".card-webinfo")
    expect(info.locator("#runtimeshow")).to_have_text(re.compile(r"^\d+ 天$"))
    expect(info.locator("#last-push-date")).to_have_text(re.compile(r"^(刚刚|\d+ 分钟前)$"))
    expect(info.locator("#busuanzi_value_site_pv")).to_have_text(re.compile(r"^\d+$"))
    words = info.locator("[data-blog-word-count]")
    expect(words).to_have_text(re.compile(r"^[1-9]\d*(?:\.\d+k|k)?$"))
    default_words = words.inner_text()
    year = visitor.evaluate("new Date().getFullYear()")
    footer = visitor.locator("#footer")
    expect(footer.locator(".copyright")).to_have_text(re.compile(rf"^©\s+{year} By "))
    assert footer.locator(".framework-info a").evaluate_all("links => links.every(link => !link.target)")

    console.goto(base + "/console/posts/editor?name=index-test-1")
    console.get_by_role("button", name="设置", exact=True).click()
    dialog = console.get_by_role("dialog")
    expect(dialog.locator('textarea[name="raw"]')).to_have_value(descriptions[1])
    dialog.locator('input[name="autoGenerate"]').check()
    dialog.get_by_role("button", name="保存", exact=True).click()
    visitor.wait_for_function("""async title => {
        const response = await fetch(location.href, {cache: 'no-store', headers: {Accept: 'text/html'}});
        if (!response.ok) return false;
        const page = new DOMParser().parseFromString(await response.text(), 'text/html');
        const first = page.querySelector('.recent-post-item');
        return first?.querySelector('.article-title')?.textContent.trim() === title && !first.querySelector('.content');
    }""", arg=titles[1], polling=250, timeout=12000)
    assert visitor.reload().ok
    expect(first_card.locator(".content")).to_have_count(0)
    print("Blog descriptions: authored homepage, adjacent and related snippets, blank and automatic excerpts, and editor toggle passed.", flush=True)

    console.goto(base + "/console/theme/settings/reader?theme=theme-lightblog-creation")
    console.locator("input[name=authorName]").fill("博客验收作者")
    console.locator("input[name=blogStartDate]").fill("2024-10-14")
    console.locator("input[name=blogStatsEndpoint]").fill("/qa-blog-stats")
    console.locator("input[name=blogAuthorDescription]").fill("博客独立简介")
    console.locator("input[name=followUrl]").fill("https://github.com/example/")
    console.locator("textarea[name=blogAnnouncement]").fill("访问我的新站点 ")
    console.locator("input[name=blogAnnouncementUrl]").fill("https://example.org/news")
    console.locator("input[name=blogAnnouncementLinkLabel]").fill("站点动态")
    console.locator("input[name=useBlogSocial]").check()
    add_social = console.get_by_role("button", name="添加博客社交链接", exact=True)
    social_group = add_social.locator("xpath=ancestor::fieldset[1]")
    for title, url in (("Github", "https://github.com/example/"), ("Email", "mailto:reader@example.invalid")):
        add_social.click()
        social_group.locator('input[name="title"]').last.fill(title)
        social_group.locator('input[name="href"]').last.fill(url)
    with console.expect_response(lambda res: res.request.method == "PUT" and "/themes/" in res.url) as saved:
        console.get_by_role("button", name="保存", exact=True).click()
    assert saved.value.ok
    visitor.route("**/qa-blog-stats", lambda route: route.fulfill(json={"wordCount": 78912, "uniqueVisitors": 42}))
    visitor.reload()
    expect(info.locator("#runtimeshow")).to_have_attribute("data-publishdate", "2024-10-14")
    expect(footer.locator(".copyright")).to_have_text(f"© 2024 - {year} By 博客验收作者")
    expect(visitor.locator(".card-info .author-info-name")).to_have_text("博客验收作者")
    author = visitor.locator(".card-info")
    expect(author.locator(".author-info-description")).to_have_text("博客独立简介")
    follow = author.get_by_role("link", name="Follow Me")
    expect(follow).to_have_attribute("href", "https://github.com/example/")
    expect(follow.locator(".fa-github")).to_have_count(1)
    socials = author.locator(".card-info-social-icons a")
    expect(socials).to_have_count(2)
    expect(socials.nth(0)).to_have_attribute("aria-label", "Github")
    expect(socials.nth(1)).to_have_attribute("href", "mailto:reader@example.invalid")
    expect(socials.nth(0).locator("i.fa-github")).to_have_css("color", "rgb(36, 41, 46)")
    expect(socials.nth(1).locator("i.fa-envelope")).to_have_css("color", "rgb(74, 125, 190)")
    assert follow.locator("i").evaluate("""async icon => {
        const style = getComputedStyle(icon, '::before');
        return (await document.fonts.load('400 14px ' + style.fontFamily, '\\uf09b')).length > 0;
    }""")
    announcement = visitor.locator(".announcement_content")
    expect(announcement).to_have_text("访问我的新站点 站点动态")
    announcement_link = announcement.get_by_role("link", name="站点动态")
    expect(announcement_link).to_have_attribute("href", "https://example.org/news")
    expect(announcement_link).to_have_css("color", "rgb(153, 169, 191)")
    viewport = visitor.viewport_size
    try:
        for width, card_width in ((390, 380), (800, 770), (1440, 289)):
            visitor.set_viewport_size({"width": width, "height": 860})
            assert visitor.reload(wait_until="domcontentloaded").ok
            expect(follow).to_be_visible()
            assert round(author.bounding_box()["width"]) == card_width, width
            button = follow.bounding_box()
            assert (round(button["width"]), round(button["height"])) == (card_width - 48, 35), (width, button)
            expect(follow).to_have_css("background-color", "rgb(73, 177, 245)")
            assert round(author.locator(".card-info-social-icons").bounding_box()["height"]) == 39, width
    finally:
        visitor.set_viewport_size(viewport)
        assert visitor.reload(wait_until="domcontentloaded").ok
    expect(info.locator("[data-blog-word-count]")).to_have_text("78.9k")
    expect(info.locator("#busuanzi_value_site_uv")).to_have_text("42")
    visitor.unroute("**/qa-blog-stats")
    visitor.route("**/qa-blog-stats", lambda route: route.fulfill(json={"uniqueVisitors": 43}))
    assert visitor.reload(wait_until="domcontentloaded").ok
    expect(info.locator("#busuanzi_value_site_uv")).to_have_text("43")
    expect(words).to_have_text(default_words)
    visitor.unroute("**/qa-blog-stats")
    print("Blog author card: independent description, GitHub and email icons, and linked announcement verified.", flush=True)
    visitor.locator("#pagination .next").click()
    expect(visitor.locator("#recent-posts")).to_be_visible()
    expect(visitor.locator("#pagination .current")).to_have_text("2")
    assert "channel=blog" in visitor.url and visitor.url.endswith("#content-inner")
    expect(canonical).to_have_attribute("href", base + "/page/2?channel=blog")
    expect(structured).to_have_count(0)
    for detail in ("/tags/index-all", "/categories/index-child"):
        visitor.goto(base + detail)
        expect(visitor.locator(".article-sort-item-title")).to_have_text(titles[-2:][::-1])
        expect(canonical).to_have_attribute("href", base + detail)
    assert api.put(settings, data=original).ok
    print("Blog indexes: archive, categories, tags, publication order, site information and pagination passed.", flush=True)

    body = '<p title="ignore > extra words">甲&amp; beta</p><!-- ignore this too --><p>東京테스트</p>'
    publish("post", "Post", "posts", "index-meta-count", "文章信息验收", body=body,
            categories=["index-parent", "index-child"], publishTime="2022-10-12T08:09:10Z")
    assert visitor.goto(base + "/archives/index-meta-count").ok
    meta = visitor.locator("#post-meta")
    expect(meta.locator(".word-count")).to_have_text("6")
    expect(meta.locator(".reading-time")).to_have_text("1分钟")
    date = meta.locator(".post-meta-date-created")
    expect(date).to_have_attribute("datetime", "2022-10-12T08:09:10.000Z")
    expect(date).to_have_attribute("title", "发表于 2022-10-12 16:09:10")
    group = meta.locator("span.post-meta-categories")
    expect(group.locator("a")).to_have_text(["索引父分类", "索引子分类"])
    expect(group.locator(".fa-angle-right")).to_have_count(1)
    print("Blog post metadata: HTML entities, mixed scripts, date titles and category separators verified.", flush=True)

    def save_priority(index, previous, value, check_validation=False):
        slug = f"index-test-{index}"
        assert console.goto(base + f"/console/posts/editor?name={slug}").ok
        console.get_by_role("button", name="设置", exact=True).click()
        dialog = console.get_by_role("dialog")
        priority = dialog.get_by_role("spinbutton", name="排序权重")
        expect(priority).to_have_value(str(previous))
        dialog.locator('input[name="pinned"]').check()
        save = dialog.get_by_role("button", name="保存", exact=True)
        if check_validation:
            priority.fill("1.5")
            save.click()
            priority_row = priority.locator("xpath=ancestor::*[contains(@class,'formkit-outer')][1]")
            expect(priority_row.locator(".formkit-message")).to_be_visible()
        priority.fill(str(value))
        with console.expect_response(lambda response: response.request.method == "PUT"
                                     and response.url == content + "posts/" + slug and response.ok) as saved:
            save.click()
        spec = saved.value.json()["spec"]
        assert spec["pinned"] is True and spec["priority"] == value, spec

    def check_order(indexes):
        assert visitor.goto(base + "/?channel=blog").ok
        cards = visitor.locator(".recent-post-item")
        viewport = visitor.viewport_size
        try:
            for width in (390, 1440):
                visitor.set_viewport_size({"width": width, "height": 860})
                for position, index in enumerate(indexes):
                    expect(cards.nth(position).locator(".article-title")).to_have_text(titles[index])
                    expect(cards.nth(position).locator(".sticky")).to_have_count(1)
                expect(cards.nth(len(indexes)).locator(".sticky")).to_have_count(0)
        finally:
            visitor.set_viewport_size(viewport)

    save_priority(1, 0, 666, check_validation=True)
    save_priority(0, 0, 123456)
    save_priority(2, 0, 123456)
    check_order((2, 0, 1))
    save_priority(0, 123456, 4)
    check_order((2, 1, 0))
    print("Blog priority: console validation and persistence, pinned order, and publication-date tie-break verified.", flush=True)
    if reference := os.getenv("LIGHTBLOG_COMPARE_BLOG_METADATA"):
        compare_reference_counts(visitor.request, base, reference, publish)
