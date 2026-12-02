"""Exercise Halo editor blocks and Butterfly widgets in a published blog post."""
import json

from playwright.sync_api import expect


def widget_fixture(image, reference=False, include_gallery=True):
    photo = f'<img src="{image}" width="640" height="180" alt="架构图">'
    figure = (photo + '<div class="img-alt text-center">原稿图注</div>' if reference else
              f'<figure data-content-type="image">{photo}<figcaption>原稿图注</figcaption></figure>')
    row = "<tr><th>字段</th><th>说明</th></tr>"
    value = "<tr><td>状态</td><td>宽窄屏均可阅读</td></tr>"
    table_style = 'style="width:1000px;min-width:1000px;table-layout:fixed"'
    if reference:
        table = f'<table {table_style}><thead>{row}</thead><tbody>{value}</tbody></table>'
    else:
        table = ('<div class="halo-table-wrapper" data-table-layout="fixed" style="overflow-x:auto;width:100%;max-width:100%;">'
                 f'<table {table_style} data-table-layout="fixed"><tbody>{row}{value}</tbody></table></div>')
    figures = json.dumps([{"url": image, "alt": "图库图片"}], ensure_ascii=False)
    gallery = ('<div class="gallery-container" data-button="true" data-type="data" data-limit="10" data-first="10">'
               f'<div class="gallery-items">{figures}</div></div>')
    details = ('<details class="toggle"><summary class="toggle-button">展开施工记录</summary><div class="toggle-content">' if reference else
               '<details class="details"><summary>展开施工记录</summary><div data-type="detailsContent">')
    tabs = ('<div class="tabs"><div class="nav-tabs"><button class="tab active" type="button">概览</button>'
            '<button class="tab" type="button">详情</button></div><div class="tab-contents">'
            '<div class="tab-item-content active"><p>第一段内容</p></div>'
            '<div class="tab-item-content"><p>第二段内容</p></div></div>'
            '<div class="tab-to-top"><button type="button" aria-label="scroll to top">↑</button></div></div>')
    return (figure + table + details + "<p>折叠正文</p>" + (gallery if include_gallery else "") + "</div></details>" +
            '<div class="note info flat"><p>参考主题提示块</p></div>' + tabs)


def verify_blog_widgets(console, visitor, base, publish):
    image = "/themes/theme-lightblog-creation/assets/covers/tide-avatar.webp"
    body = widget_fixture(image)
    publish("post", "Post", "posts", "blog-widgets-qa", "博客正文组件验收", body=body)
    viewport = visitor.viewport_size
    visitor.set_viewport_size({"width": 390, "height": 860})
    assert visitor.goto(base + "/archives/blog-widgets-qa").ok
    article = visitor.locator("#article-container")
    caption = article.locator("figcaption")
    expect(caption).to_have_class("img-alt text-center")
    expect(caption).to_have_text("原稿图注")
    expect(article.locator("figure img")).to_have_class("medium-zoom-image")
    assert round(article.locator("figure").bounding_box()["width"]) == round(article.bounding_box()["width"])
    wrapper = article.locator(".halo-table-wrapper")
    expect(wrapper.locator(":scope > table")).to_be_visible()
    expect(wrapper.locator(".table-wrap")).to_have_count(0)
    expect(wrapper).to_have_class("halo-table-wrapper table-wrap")
    assert wrapper.evaluate("e => e.scrollWidth > e.clientWidth")
    assert wrapper.evaluate("e => {e.scrollLeft=100;return e.scrollLeft}") > 0
    assert visitor.evaluate("document.documentElement.scrollWidth === innerWidth")
    detail = article.locator("details.toggle")
    expect(detail.get_by_text("折叠正文")).to_be_hidden()
    expect(detail.locator(".gallery-items img")).to_have_count(0)
    detail.locator("summary").press("Enter")
    expect(detail.get_by_text("折叠正文")).to_be_visible()
    expect(detail.locator(".gallery-items img.medium-zoom-image")).to_have_count(1)
    detail.locator("summary").press("Enter")
    expect(detail.get_by_text("折叠正文")).to_be_hidden()
    detail.locator("summary").press("Enter")
    expect(detail.locator(".gallery-items img")).to_have_count(1)
    tabs = article.locator(".tabs")
    expect(tabs.get_by_text("第一段内容")).to_be_visible()
    tabs.get_by_role("button", name="详情", exact=True).press("Enter")
    expect(tabs.get_by_text("第二段内容")).to_be_visible()
    expect(tabs.get_by_text("第一段内容")).to_be_hidden()
    visitor.set_viewport_size(viewport)
    print("Blog widgets: native caption, one scroll wrapper, disclosure gallery, and tab interactions verified.", flush=True)
