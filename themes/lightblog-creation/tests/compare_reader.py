"""Compare Butterfly reading controls against the live site, using the active Halo preview."""
import argparse
import re
from urllib.parse import urljoin, urlsplit

from playwright.sync_api import expect, sync_playwright


BLOG = "https://bistutzyy.github.io/"


def appearance_at_body_start(page, url):
    """Read the setting before body styles or deferred scripts have run."""
    probe = """<script>window.blogInitialAppearance = {
      theme: document.documentElement.dataset.theme ?? null,
      asideHidden: document.documentElement.classList.contains('hide-aside'),
      color: document.querySelector('meta[name="theme-color"]')?.content ?? null,
      viewport: document.querySelector('meta[name="viewport"]').content,
    };</script>"""

    def instrument(route):
        response = route.fetch()
        assert response.ok, (url, response.status)
        html, count = re.subn(r"<body\b[^>]*>", lambda match: match[0] + probe,
                              response.text(), count=1, flags=re.IGNORECASE)
        assert count == 1, url
        route.fulfill(response=response, body=html)

    is_document = lambda request_url: request_url == url
    page.route(is_document, instrument)
    try:
        assert page.goto(url, wait_until="domcontentloaded").ok
        return page.evaluate("window.blogInitialAppearance")
    finally:
        page.unroute(is_document, instrument)


def verify_blog_initial_appearance(browser, base, local=False):
    prefix = "lightblog-butterfly:" if local else ""
    urls = [base + path for path in (("/?channel=blog", "/archives") if local else ("/", "/archives/"))]
    for width in (390, 1440):
        page = browser.new_page(viewport={"width": width, "height": 860})
        try:
            page.add_init_script("""(() => {
              const prefix = '%s';
              const expiry = Date.now() + 60000;
              localStorage.setItem(prefix + 'theme', JSON.stringify({value: 'dark', expiry}));
              localStorage.setItem(prefix + 'aside-status', JSON.stringify({value: 'hide', expiry}));
            })()""" % prefix)
            for url in urls:
                observed = appearance_at_body_start(page, url)
                expected = {"theme": "dark", "asideHidden": True, "color": "#0d0d0d",
                            "viewport": "width=device-width, initial-scale=1.0,viewport-fit=cover"}
                assert observed == expected, (width, url, observed)
            if local:
                observed = appearance_at_body_start(page, base + "/")
                assert observed == {"theme": None, "asideHidden": False, "color": None,
                                    "viewport": "width=device-width, initial-scale=1"}, observed
        finally:
            page.context.close()
    print("Blog appearance: mobile and desktop apply the saved theme and sidebar before body rendering.", flush=True)


def local_fixture(route):
    response = route.fetch()
    # Keep the real Halo shell. A long article exercises scrolling without changing published posts.
    part = '<p>' + ('这是一段阅读测试文字。' * 30) + '</p>'
    sections = '<h2>第一章</h2>' + part * 6 + '<h3>第一节</h3>' + part * 6
    sections += '<h2>第二章</h2>' + part * 6 + '<h2>第二章</h2>' + part * 8
    sections += '<pre><code class="language-js">const example = 1;</code></pre>'
    shell = response.text()
    assets = re.search(r'href="([^"]*/assets/)butterfly\.css(?:\?[^" ]*)?"', shell)[1]
    sections += f'<img src="{assets}immersive/hero-1.webp" alt="测试图片">'
    body, substitutions = re.subn(r'(<article[^>]* id="article-container"[^>]*>)[\s\S]*?</article>',
                                  lambda match: match[1] + sections + '</article>', shell, count=1)
    assert substitutions == 1
    route.fulfill(response=response, body=body)


def exercise(browser, url, width, local=False):
    context = browser.new_context(viewport={"width": width, "height": 860})
    page = context.new_page()
    page.set_default_timeout(12000)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    if local:
        page.route(lambda uri: urlsplit(uri).path == urlsplit(url).path, local_fixture)
    page.goto(url, wait_until="domcontentloaded")
    page.wait_for_function("window.btf?.getScrollPercent && window.translateFn")
    expect(page.locator("#article-container")).to_be_visible()
    links = page.locator("#card-toc .toc-link")
    assert links.count() == page.locator("#article-container :is(h1,h2,h3,h4,h5,h6)").count() > 1
    if local:
        assert [n.strip() for n in links.locator(".toc-number").all_text_contents()] == ["1.", "1.1.", "2.", "3."]
        assert len(set(links.evaluate_all("links => links.map(a => a.hash)"))) == 4
    expect(page.locator(".word-count")).to_have_text(re.compile(r"\d"))
    expect(page.locator(".post-share a.social-share-icon")).to_have_count(5)
    if local:
        expect(page.locator(".reading-time")).to_have_text(re.compile(r"^[1-9]\d*分钟$"))
        permalink = page.locator("#post-permalink").text_content()
        assert permalink.endswith(urlsplit(url).path) and "preview-theme" not in permalink
        assert page.locator(".social-share").get_attribute("data-url") == permalink
        expect(page.locator("figure.highlight .code-lang")).to_have_text("js")
        page.locator("figure.highlight .expand").click()
        expect(page.locator("figure.highlight .highlight-tools")).to_have_class(re.compile("closed"))
        page.locator("figure.highlight .expand").click()
        picture = page.locator("#article-container .medium-zoom-image")
        picture.evaluate("""el => el.addEventListener('medium-zoom:opened',
            () => el.dataset.zoomOpened = 'true', {once:true})""")
        picture.click()
        expect(picture).to_have_attribute("data-zoom-opened", "true")
        expect(page.locator(".medium-zoom-overlay")).to_be_visible()
        page.keyboard.press("Escape")
        expect(page.locator(".medium-zoom-overlay")).to_have_count(0)
        page.evaluate("window.scrollTo({top:0,behavior:'instant'})")
    page.wait_for_function("!document.getAnimations().some(a => a.effect?.target?.id==='content-inner' && a.playState==='running')")
    article_width = round(page.locator("#post").bounding_box()["width"])
    if width < 768:
        page.locator("#toggle-menu").click()
        expect(page.locator("#sidebar-menus")).to_have_class(re.compile(r"\bopen\b"))
        page.locator("#menu-mask").click(position={"x": 4, "y": 80})
        expect(page.locator("#sidebar-menus")).not_to_have_class(re.compile(r"\bopen\b"))
    page.evaluate("window.scrollTo({top:650,behavior:'instant'})")
    expect(page.locator("#rightside")).to_have_class(re.compile("rightside-show"))
    page.locator("#rightside-config").click()
    expect(page.locator("#rightside-config-hide")).to_have_class(re.compile("show"))
    if width > 900:
        page.locator("#hide-aside-btn").click()
        expect(page.locator("html")).to_have_class(re.compile("hide-aside"))
        page.locator("#hide-aside-btn").click()
        expect(page.locator("html")).not_to_have_class(re.compile("hide-aside"))
        page.locator("#readmode").click()
        expect(page.locator("body")).to_have_class(re.compile("read-mode"))
        page.locator(".exit-readmode").click()
        expect(page.locator("body")).not_to_have_class(re.compile("read-mode"))
    translate = page.locator("#translateLink")
    original = translate.text_content()
    translate.click()
    expect(translate).not_to_have_text(original)
    translate.click()
    page.locator("#darkmode").click()
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    page.reload(wait_until="domcontentloaded")
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    page.evaluate("window.scrollTo({top:650,behavior:'instant'})")
    expect(page.locator("#rightside")).to_have_class(re.compile("rightside-show"))
    if width < 768:
        page.locator("#mobile-toc-button").click()
        expect(page.locator("#card-toc")).to_have_class(re.compile("open"))
    target = page.locator("#card-toc ol.toc > li > a").nth(1)
    target.click()
    if width < 768:
        expect(page.locator("#card-toc")).not_to_have_class(re.compile("open"))
    expect(target).to_have_class(re.compile("active"))
    assert int(page.locator(".toc-percentage").text_content()) > 0
    assert int(page.locator("#go-up .scroll-percent").text_content()) > 0
    button = page.locator("#go-up").bounding_box()
    page.locator("#go-up").click()
    page.wait_for_function("window.scrollY < 2")
    if local:
        assert not errors, errors
    context.close()
    return article_width, round(button["width"]), round(button["height"])


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("post", help="Full URL of a local Halo article, including preview query if applicable")
    args = parser.parse_args()
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        verify_blog_initial_appearance(browser, BLOG.rstrip("/"))
        page = browser.new_page()
        page.goto(BLOG, wait_until="domcontentloaded")
        remote = urljoin(BLOG, page.locator(".article-title").first.get_attribute("href"))
        page.close()
        for width in (1440, 390):
            expected = exercise(browser, remote, width)
            observed = exercise(browser, args.post, width, local=True)
            assert expected == observed, (width, expected, observed)
            print(f"{width}px: navigation, theme, TOC, scroll controls passed; post/button dimensions {observed}", flush=True)
        browser.close()
