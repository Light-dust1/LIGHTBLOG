"""Verify code blocks published in Halo render with Butterfly's syntax and controls."""
from html import escape

from playwright.sync_api import expect


def verify_blog_code(console, visitor, base, publish):
    source = 'const answer = 42;\n\nconst text = `第一行\n  第二行 <code>`;\n'
    unknown = '  <unknown>\n    保留缩进\n'
    publish("post", "Post", "posts", "blog-code-qa", "博客代码块验收", body=(
        f'<pre><code class="language-js">{escape(source)}</code></pre>'
        f'<pre><code class="language-unregistered">{escape(unknown)}</code></pre>'
        '<figure class="highlight plaintext"><table><tr><td class="gutter"><pre><span class="line">1</span><br></pre></td>'
        '<td class="code"><pre><span class="line">旧版代码块</span><br></pre></td></tr></table></figure>'
    ))
    assert visitor.goto(base + "/archives/blog-code-qa").ok
    blocks = visitor.locator("#article-container figure.highlight")
    expect(blocks).to_have_count(3)
    expect(blocks.locator(".highlight-tools")).to_have_count(3)
    js, fallback, previous = (blocks.nth(index) for index in range(3))
    expect(js.locator(".code-lang")).to_have_text("js")
    assert js.locator(".gutter .line").all_text_contents() == ["1", "2", "3", "4", "5"]
    assert js.locator(".code .line").all_text_contents() == source.split("\n")
    assert js.locator(".code .keyword").all_text_contents() == ["const", "const"]
    expect(js.locator(".code .number")).to_have_text("42")
    expect(js.locator(".code .line").nth(2).locator(".string")).to_have_text("`第一行")
    expect(js.locator(".code .line").nth(3).locator(".string")).to_have_text("第二行 <code>`")
    expect(fallback.locator(".code-lang")).to_have_text("plaintext")
    assert fallback.locator(".code .line").all_text_contents() == unknown.split("\n")
    expect(previous.locator(".code .line")).to_have_text("旧版代码块")

    visitor.evaluate("""Object.defineProperty(navigator, 'clipboard', {
        configurable: true, value: {writeText: async value => {window.qaCodeCopied = value;}}
    })""")
    js.locator(".expand").click()
    expect(js.locator(".highlight-tools")).to_have_class("highlight-tools closed")
    js.hover()
    js.locator(".copy-button").click()
    assert visitor.evaluate("window.qaCodeCopied") == source
    js.locator(".expand").click()
    expect(js.locator(".code .line").first).to_be_visible()
    print("Blog code: tokens, line numbers, multiline scopes, old blocks, folding and verbatim copy passed.", flush=True)
