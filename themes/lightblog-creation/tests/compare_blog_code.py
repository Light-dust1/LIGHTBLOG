"""Render the same live Butterfly code samples in the Halo article template."""
import argparse
import re
from html import escape
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def reference_article(page, address):
    assert page.goto(address, wait_until="domcontentloaded", timeout=30000).ok
    links = page.locator(".article-title")
    links.first.wait_for()
    post = page.locator('.article-title[href*="SQL"]').first.get_attribute("href", timeout=10000)
    return page.evaluate("(path) => new URL(path, location.href).href", post)


def snapshot(blocks):
    return blocks.evaluate_all("""blocks => blocks.map(figure => {
      const get = selector => [...figure.querySelectorAll(selector)];
      const line = get('.code .line');
      const tokens = get('.code .line span').map(value => [
        value.className, value.textContent, getComputedStyle(value).color,
      ]);
      return {
        language: figure.querySelector('.code-lang').textContent,
        lines: line.map(el => el.textContent),
        numbers: get('.gutter .line').map(el => el.textContent),
        tokens,
      };
    })""")


def local_fixture(route, snippets):
    response = route.fetch()
    html = response.text()
    sections = ''.join(
        f'<pre><code class="language-{escape(block["language"])}">'
        f'{escape(chr(10).join(block["lines"]))}</code></pre>'
        for block in snippets
    )
    body, matches = re.subn(r'(<article[^>]* id="article-container"[^>]*>)[\s\S]*?</article>',
                            lambda match: match[1] + sections + '</article>', html, count=1)
    assert matches == 1
    route.fulfill(response=response, body=body)


def verify(browser, local, reference, width):
    kwargs = {"viewport": {"width": width, "height": 860}, "locale": "zh-CN"}
    source = browser.new_page(**kwargs)
    current = browser.new_page(**kwargs)
    try:
        assert source.goto(reference, wait_until="domcontentloaded", timeout=30000).ok
        selected = source.locator("#article-container figure.highlight.sql")
        selected.nth(2).locator(".code-lang").wait_for(state="attached")
        expected = snapshot(selected)
        expected = expected[:3]
        assert len(expected) == 3 and all(block["tokens"] for block in expected)
        current.route(lambda url: urlsplit(url).path == urlsplit(local).path, lambda route: local_fixture(route, expected))
        assert current.goto(local, wait_until="domcontentloaded", timeout=30000).ok
        actual = current.locator("#article-container figure.highlight")
        expect(actual.locator(".highlight-tools")).to_have_count(3)
        assert snapshot(actual) == expected
        block = actual.first
        current.evaluate("""Object.defineProperty(navigator, 'clipboard', {
            configurable:true,value:{writeText:async value=>{window.qaCodeCopied=value;}}
        })""")
        block.hover()
        block.locator(".copy-button").click()
        assert current.evaluate("window.qaCodeCopied") == "\n".join(expected[0]["lines"])
        block.locator(".expand").click()
        expect(block.locator(".code pre")).to_be_hidden()
        block.locator(".expand").click()
        expect(block.locator(".code pre")).to_be_visible()
    finally:
        source.close()
        current.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference_home")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        lookup = browser.new_page()
        reference = reference_article(lookup, args.reference_home)
        lookup.close()
        for width in (390, 800, 1440):
            verify(browser, args.local, reference, width)
            print(f"{width}: the same source code, tokens, colors, line numbers, and toolbar interactions matched", flush=True)
