"""Exercise heading fragments and the table of contents on a published article."""
import re
from urllib.parse import quote

from playwright.sync_api import expect


def verify_blog_toc(visitor, base, publish):
    paragraphs = "<p>正文用于核验目录跳转、滚动位置与当前章节。</p>" * 12
    body = ("<h2>第一节：Café &amp; C++ (v2)?</h2>" + paragraphs +
            '<h4 data-toc-unnumbered="true"><a href="#pinned">¶</a>跳级附注</h4>' + paragraphs +
            '<h4 id="pinned%#">自定义锚点</h4>' + paragraphs +
            '<details><summary>折叠记录</summary><div data-type="detailsContent"><h4>展开后可读</h4>' +
            paragraphs + "</div></details><h2>第一节：Café &amp; C++ (v2)?</h2>" + paragraphs)
    publish("post", "Post", "posts", "blog-toc-qa", "博客目录验收", body=body)
    url = base + "/archives/blog-toc-qa"
    viewport = visitor.viewport_size
    visitor.set_viewport_size({"width": 390, "height": 860})
    old_fragment = quote("第一节：Café-&-C++-(v2)?-1", safe="")
    assert visitor.goto(url + "#" + old_fragment).ok
    headings = visitor.locator("#article-container :is(h2,h4)")
    ids = headings.evaluate_all("nodes => nodes.map(node => node.id)")
    assert ids[0] == "第一节：Cafe-C-v2" and ids[-1] == "第一节：Cafe-C-v2-1", ids
    assert ids[2] == "pinned%#", ids
    expect(headings.last).to_be_in_viewport()
    toc = visitor.locator("#card-toc")
    assert [x.strip() for x in toc.locator(".toc-number").all_text_contents()] == ["1.", "1.0.1.", "1.0.2.", "2."]
    assert toc.locator(".toc-text").nth(1).text_content() == "跳级附注"
    visitor.goto("about:blank")
    assert visitor.goto(url + "#" + quote(ids[-1], safe="")).ok
    expect(headings.last).to_be_in_viewport()

    def select_from_toc(index, anchor):
        visitor.locator("#mobile-toc-button").click()
        toc.locator(".toc-link").nth(index).click()
        expect(toc).not_to_have_class(re.compile(r"\bopen\b"))
        expect(headings.nth(index)).to_be_in_viewport()
        expect(toc.locator("a.active")).to_have_attribute("href", "#" + quote(anchor, safe=""))

    select_from_toc(0, ids[0])
    select_from_toc(2, ids[2])
    select_from_toc(3, ids[3])
    expect(visitor.locator("#article-container details")).to_have_attribute("open", "")
    select_from_toc(4, ids[4])
    visitor.set_viewport_size(viewport)
    print("Blog TOC: numbering, old and new fragments, authored ID, and fold reflow verified.", flush=True)
