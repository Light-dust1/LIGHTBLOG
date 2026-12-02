"""Compare published Butterfly headings with their Halo editor equivalents."""
import argparse
import re
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright

TOC = "#card-toc .toc-link"
HEADINGS = "#article-container :is(h1,h2,h3,h4,h5,h6)"


def snapshot(page):
    return page.locator(TOC).evaluate_all("""links => links.map(link => ({
      id: link.hash && decodeURIComponent(link.hash.slice(1)),
      level: link.parentElement.className.match(/toc-level-(\\d)/)?.[1],
      number: link.querySelector('.toc-number')?.textContent.trim(),
      text: link.querySelector('.toc-text').textContent
    }))""")


def compare(browser, source, local, width):
    context = browser.new_context(viewport={"width": width, "height": 860}, locale="zh-CN")
    reference = context.new_page()
    target = context.new_page()
    try:
        assert reference.goto(source, wait_until="domcontentloaded").ok
        reference.locator(TOC).first.wait_for(state="attached")
        expected = snapshot(reference)
        paragraphs = '<p>这段正文用于核验当前目录位置。</p>' * 9
        native = reference.locator(HEADINGS).evaluate_all("""headings => headings.map(heading => {
          const copy = heading.cloneNode(true);
          if (copy.getAttribute('id') !== '') {
            copy.removeAttribute('id');
            copy.querySelector(':scope > .headerlink')?.remove();
          }
          copy.querySelectorAll('img').forEach(image => image.removeAttribute('src'));
          return copy.outerHTML;
        })""")
        assert len(native) == len(expected) > 4

        def replace_article(route):
            response = route.fetch()
            html, matches = re.subn(r'(<article[^>]* id="article-container"[^>]*>)[\s\S]*?</article>',
                                    lambda match: match[1] + paragraphs.join(native) + paragraphs + "</article>",
                                    response.text(), count=1)
            assert matches == 1
            route.fulfill(response=response, body=html)

        target.route(local, replace_article)
        errors = []
        target.on("pageerror", lambda error: errors.append(str(error)))
        assert target.goto(local, wait_until="domcontentloaded").ok
        expect(target.locator(TOC)).to_have_count(len(expected))
        actual = snapshot(target)
        assert actual == expected, (width, [(a, e) for a, e in zip(actual, expected) if a != e])
        assert not errors, errors
        clickables = [index for index, item in enumerate(expected) if item['id']]
        for index in (clickables[0], clickables[len(clickables)//2], clickables[-1]):
            heading = target.locator(HEADINGS).nth(index)
            heading.evaluate("el => window.scrollTo({top:btf.getEleTop(el) - 55, behavior:'instant'})")
            expect(target.locator(TOC).nth(index)).to_have_class(re.compile(r"\bactive\b"))
        print(f"{width}: {len(expected)} live headings, numbers and fragments matched; scroll selection passed", flush=True)
    finally:
        context.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference_home")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        home = browser.new_page()
        assert home.goto(args.reference_home, wait_until="domcontentloaded").ok
        posts = home.locator(".article-title").evaluate_all("links => links.map(link => link.getAttribute('href'))")
        home.close()
        for path in (posts[0], posts[2]):
            for width in (390, 800, 1440):
                compare(browser, urljoin(args.reference_home, path), args.local, width)
