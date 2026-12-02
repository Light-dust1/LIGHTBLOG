"""Check the site total against public released snapshots in a fresh Halo instance."""
import re

from playwright.sync_api import expect


def verify_blog_word_counts(console, visitor, base, leave_public=False):
    api = console.context.request
    posts = base + "/apis/api.console.halo.run/v1alpha1/posts"
    url = base + "/?channel=blog"
    marker = "[data-blog-word-count]"

    def post(name, title, html, visible="PUBLIC", published=True):
        draft = {"apiVersion": "content.halo.run/v1alpha1", "kind": "Post", "metadata": {"name": name},
                 "spec": {"title": title, "slug": name, "deleted": False, "publish": False,
                          "visible": visible, "allowComment": False, "pinned": False, "priority": 0,
                          "categories": [], "tags": [], "htmlMetas": [],
                          "excerpt": {"autoGenerate": True, "raw": ""}}}
        content = {"raw": html, "content": html, "rawType": "HTML"}
        response = api.post(posts, data={"post": draft, "content": content})
        assert response.ok, response.text()
        if published:
            assert api.put(f"{posts}/{name}/publish").ok

    def check(expected):
        assert visitor.goto(url, wait_until="domcontentloaded").ok
        expect(visitor.locator(marker)).to_have_text(expected)

    assert visitor.goto(url, wait_until="domcontentloaded").ok
    baseline = int(visitor.locator(marker).inner_text())
    body = ('<p title="attribute > text">你好 &amp; 世界 alpha_beta 123</p>'
            '<!-- ignored --> <code>æ åä</code> 한글 カタカナ <p>данные Beta</p>')
    post("blog-word-count-public", "字数核验", body)
    for name, visible, published in (("draft", "PUBLIC", False), ("private", "PRIVATE", True),
                                     ("internal", "INTERNAL", True)):
        post("blog-word-count-" + name, "字数核验 " + name, "<p>不能计入公开总数</p>", visible, published)
    original = str(baseline + 11)
    check(original)

    # A signed-in owner can see their private content elsewhere, but the public statistic stays the same.
    response = api.get(url)
    assert response.ok and re.search(rf"data-blog-word-count[^>]*>{original}<", response.text())

    item = f"{posts}/blog-word-count-public"
    revised = "<p>中文 New release</p>"
    assert api.put(item + "/content", data={"raw": revised, "content": revised, "rawType": "HTML"}).ok
    check(original)
    assert api.put(item + "/publish").ok
    updated = str(baseline + 4)
    check(updated)

    post("blog-word-count-second", "搬迁字数核验", "<p>" + "字" * (1050 - baseline - 4) + "</p>")
    check("1.1k")

    def unpublish_and_check(endpoint, expected):
        assert api.put(endpoint + "/unpublish").ok
        visitor.wait_for_function("""async ([url, marker, expected]) => {
          const response = await fetch(url, {cache: 'no-store'});
          const page = new DOMParser().parseFromString(await response.text(), 'text/html');
          return page.querySelector(marker)?.textContent === expected;
        }""", arg=[url, marker, expected], polling=250)
        check(expected)

    unpublish_and_check(f"{posts}/blog-word-count-second", updated)
    if not leave_public:
        unpublish_and_check(item, str(baseline))
    print("Blog words: released snapshots, public visibility, republishing, aggregate rounding and withdrawal verified.",
          flush=True)
