"""Compare the actual Waline composer and interactive preview with Butterfly's live Link page."""
import argparse

from playwright.sync_api import expect, sync_playwright


def measure(browser, url, width, reference):
    page = browser.new_page(viewport={"width": width, "height": 860}, locale="zh-CN")
    try:
        if reference:
            page.route("**/api/comment?**", lambda route: route.fulfill(
                headers={"access-control-allow-origin": "*"},
                json={"errno": 0, "data": {"count": 0, "totalPages": 0, "data": []}},
            ))
        else:
            def allow_guest_composer(route):
                response = route.fetch()
                html = response.text().replace('data-account-only="true"', 'data-account-only="false"', 1)
                route.fulfill(response=response, body=html)

            page.route(url, allow_guest_composer)
        assert page.goto(url, wait_until="domcontentloaded", timeout=30000).ok
        wrap = page.locator("#waline-wrap")
        wrap.scroll_into_view_if_needed()
        panel = wrap.locator(".wl-panel").first
        expect(panel).to_be_visible()
        expect(panel.locator(".wl-header label")).to_have_text(["昵称", "邮箱", "网址"])
        editor = panel.locator(".wl-editor")
        expect(editor).to_have_attribute("placeholder", "欢迎评论")
        page.evaluate("document.fonts.ready")
        layout = panel.evaluate("""panel => {
          const origin = panel.getBoundingClientRect();
          const selectors = '.wl-header,.wl-input,.wl-editor,.wl-footer,.wl-actions,.wl-info,.wl-btn';
          return [[origin.width, origin.height, getComputedStyle(panel).borderRadius].map(v => typeof v === 'number' ? Math.round(v) : v),
            ...[...panel.querySelectorAll(selectors)].map(node => {
              const r = node.getBoundingClientRect(), style = getComputedStyle(node);
              return [node.className, style.fontSize, style.color, style.backgroundColor,
                ...[r.x-origin.x, r.y-origin.y, r.width, r.height].map(Math.round)];
            })];
        }""")
        editor.fill("试试 **加粗**")
        panel.get_by_title("预览").click()
        expect(panel.locator(".wl-preview strong")).to_have_text("加粗")
        panel.get_by_title("预览").click()
        expect(editor).to_have_value("试试 **加粗**")
        heading = wrap.locator(".wl-sort")
        expect(heading.get_by_role("button")).to_have_text(["按正序", "按倒序", "按热度"])
        heading.get_by_role("button", name="按热度").click()
        expect(heading.locator(".active")).to_have_text("按热度")
        return layout
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        for width in (1440, 800, 390):
            reference = measure(browser, args.reference, width, True)
            local = measure(browser, args.local, width, False)
            assert reference == local, (width, [(a, b) for a, b in zip(reference, local) if a != b])
            print(width, "Waline composer layout, Markdown preview and sort controls matched", flush=True)
