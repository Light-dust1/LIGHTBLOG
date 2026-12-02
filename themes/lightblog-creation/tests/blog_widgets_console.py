"""Exercise Halo editor blocks and Butterfly widgets in a published blog post."""
import json
import re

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


def tag_plugin_fixture(image, reference=False):
    slides = "".join(f'<img src="{image}" alt="相册样图 {index}">' for index in range(1, 4))
    carousel = ('<div id="test-carousel" class="carousel"><div id="test-carousel-drag-container" class="drag-container">'
                f'<div id="test-carousel-spin-container" class="spin-container">{slides}<p>旋转相册</p></div>'
                '<div id="test-carousel-carousel-ground" class="carousel-ground"></div></div></div>')
    if reference:
        carousel += '<script>carouselinit("test-carousel");</script>'
    return ('<p><span class="p red">重点检查</span> <mark class="hl-label blue">主题标签</mark></p>'
            '<div class="checkbox checked"><input type="checkbox" checked aria-label="已完成"><p>已完成的事项</p></div>'
            '<div class="tip info"><p>这里是提示。</p></div>'
            '<div class="timeline blue"><div class="timeline-item headline"><div class="timeline-item-title">'
            '<div class="item-circle"><p>搭建流程</p></div></div></div><div class="timeline-item">'
            '<div class="timeline-item-title"><div class="item-circle"><p>配置站点</p></div></div>'
            '<div class="timeline-item-content"><p>保存配置。</p></div></div></div>'
            '<div class="progress"><div class="progress-bar-animated progress-bar progress-bar-striped bg-blue"'
            ' style="width: 65%" aria-valuenow="65" aria-valuemin="0" aria-valuemax="100"><p>65%</p></div></div>'
            + carousel)


def verify_carousel(page, carousel):
    spin = carousel.locator(".spin-container")
    drag = carousel.locator(".drag-container")
    first = spin.locator("img").first
    expect(spin).to_have_css("animation-name", "spinRevert")
    expect(spin).to_have_css("animation-duration", "60s")
    expect(spin).to_have_css("width", "120px")
    expect(spin).to_have_css("height", "170px")
    expect(first).to_have_attribute("style", re.compile(r"rotateY\(0deg\) translateZ\(240px\)"))
    angle = 360 / spin.locator("img").count()
    expect(spin.locator("img").nth(1)).to_have_attribute("style", re.compile(rf"rotateY\({angle:g}deg\)"))
    carousel.scroll_into_view_if_needed()
    box = carousel.bounding_box()
    x, y = box["x"] + 20, box["y"] + 80
    page.mouse.move(x, y)
    page.mouse.down()
    page.mouse.move(x + 36, y + 12, steps=3)
    expect(drag).to_have_attribute("style", re.compile(r"rotateX\(-[\d.]+deg\) rotateY\([\d.]+deg\)"))
    page.mouse.up()
    page.mouse.wheel(0, -120)
    expect(first).to_have_attribute("style", re.compile(r"translateZ\((?!240px)[\d.]+px\)"))
    expect(spin).to_have_css("animation-play-state", "running")


def verify_media(page, article):
    media = article.locator('video[data-media-sample]')
    expect(media).to_have_count(3)
    page.wait_for_function("[...document.querySelectorAll('video[data-media-sample]')].every(video => video.videoWidth > 0)")
    for width in (390, 800, 1440):
        page.set_viewport_size({"width": width, "height": 860})
        samples = media.evaluate_all("""videos => videos.map(video => {
          const area = video.closest('#article-container').getBoundingClientRect();
          const box = video.getBoundingClientRect();
          return {width: box.width, height: video.height, available: area.width,
                  authored: video.width, offset: box.x + box.width / 2 - area.x - area.width / 2,
                  controls: video.controls};
        })""")
        for sample, height in zip(samples, (124, 360, 124), strict=True):
            assert abs(sample["width"] - min(sample["authored"], sample["available"])) < 1, sample
            assert abs(sample["offset"]) < 1 and sample["height"] == height and sample["controls"], sample
    video = media.first
    video.scroll_into_view_if_needed()
    video.evaluate("async el => {el.muted = true; await el.play()}")
    page.wait_for_function("document.querySelector('video[data-media-sample]').currentTime > 0.1")
    video.evaluate("el => el.pause()")
    assert video.evaluate("el => el.paused")
    card = article.get_by_role("link", name="仓库信息")
    expect(card).to_have_class("ghcard")
    expect(card).to_have_attribute("href", "https://github.com/example/demo")
    expect(card).to_have_attribute("target", "_blank")
    card.scroll_into_view_if_needed()
    assert card.locator("img").evaluate("image => image.decode().then(() => image.naturalWidth > 0)")


def verify_blog_widgets(console, visitor, base, publish):
    image = "/themes/theme-lightblog-creation/assets/covers/tide-avatar.webp"
    clip = "/themes/theme-lightblog-creation/assets/exhibits/feature-4.mp4"
    small_video = f'<video data-media-sample controls preload="metadata" width="220" height="124" src="{clip}"></video>'
    large_video = f'<video data-media-sample controls preload="metadata" width="640" height="360" src="{clip}"></video>'
    embed_card = ('<a class="ghcard" target="_blank" rel="noopener noreferrer" href="https://github.com/example/demo">'
                  f'<img src="{image}" alt="仓库信息"></a>')
    body = (widget_fixture(image) + tag_plugin_fixture(image) + embed_card +
            f'<figure data-content-type="video">{small_video}</figure>{large_video}<div class="video">{small_video}</div>')
    publish("post", "Post", "posts", "blog-widgets-qa", "博客正文组件验收", body=body)
    viewport = visitor.viewport_size
    visitor.set_viewport_size({"width": 390, "height": 860})
    assert visitor.goto(base + "/archives/blog-widgets-qa").ok
    article = visitor.locator("#article-container")
    caption = article.locator("figcaption")
    expect(caption).to_have_class("img-alt text-center")
    expect(caption).to_have_text("原稿图注")
    photo = article.locator('figure[data-content-type="image"]')
    expect(photo.locator("img")).to_have_class("medium-zoom-image")
    assert round(photo.bounding_box()["width"]) == round(article.bounding_box()["width"])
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
    expect(article.locator("span.p.red")).to_have_text("重点检查")
    expect(article.locator(".hl-label.blue")).to_have_text("主题标签")
    checked = article.get_by_role("checkbox", name="已完成")
    expect(checked).to_be_checked()
    expect(checked).to_have_css("appearance", "none")
    expect(article.locator(".tip.info")).to_have_text("这里是提示。")
    expect(article.locator(".timeline .timeline-item-content")).to_have_text("保存配置。")
    expect(article.locator(".progress-bar")).to_have_css("animation-name", "progress-bar-stripes")
    verify_carousel(visitor, article.locator(".carousel"))
    verify_media(visitor, article)
    visitor.set_viewport_size(viewport)
    print("Blog widgets: native blocks, inline tags, carousel, video layout and playback, and repository cards verified.", flush=True)
