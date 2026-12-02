"""Compare Butterfly's navigation geometry and menu interactions against the reference blog."""
import argparse

from playwright.sync_api import expect, sync_playwright


def compare_at_width(browser, url, width):
    page = browser.new_page(viewport={"width": width, "height": 860}, locale="zh-CN")
    try:
        assert page.goto(url, wait_until="domcontentloaded", timeout=30000).ok
        nav = page.locator("#nav")
        expect(nav).to_have_class("hide-menu show" if width < 900 else "show")
        page.evaluate("document.fonts.ready")
        snapshot = page.evaluate("""() => {
          const nav = document.querySelector('#nav').getBoundingClientRect();
          const footer = document.querySelector('#footer').getBoundingClientRect();
          const headerSelectors = ['#menus', '#search-button', '#search-button .site-page',
              '#search-button i', '#toggle-menu', '#nav .menus_items', '#nav .menus_item'];
          const header = Object.fromEntries(headerSelectors.map(selector => {
            const el = document.querySelector(selector);
            const box = el.getBoundingClientRect();
            const display = getComputedStyle(el).display;
            const rect = box.width && box.height ? [box.x - nav.x, box.y - nav.y, box.width, box.height].map(Math.round) : null;
            return [selector, [rect, display]];
          }));
          const footerLines = ['.copyright', '.framework-info', '.footer_custom_text'].map(selector => {
            const box = document.querySelector(selector).getBoundingClientRect();
            return [box.y - footer.y, box.height].map(Math.round);
          });
          const links = selector => [...document.querySelectorAll(selector)].map(link => [
              link.textContent.trim(), link.querySelector('i').className]);
          return {header, footerHeight: Math.round(footer.height), footerLines,
            desktopLinks: links('#nav .menus_items a'), mobileLinks: links('#sidebar-menus .menus_items a')};
        }""")
        if width < 900:
            toggle = page.locator("#toggle-menu")
            sidebar = page.locator("#sidebar-menus")
            mask = page.locator("#menu-mask")
            expect(toggle).to_be_visible()
            toggle.click()
            expect(sidebar).to_have_class("open")
            expect(mask).to_be_visible()
            expect(sidebar.get_by_role("link", name="Link", exact=True)).to_be_in_viewport()
            mask.click(position={"x": 6, "y": 60})
            expect(sidebar).not_to_have_class("open")
            expect(mask).to_be_hidden()
            toggle.click()
            expect(sidebar).to_have_class("open")
            page.set_viewport_size({"width": 1440, "height": 860})
            expect(toggle).to_be_hidden()
            expect(sidebar).not_to_have_class("open")
        else:
            expect(page.locator("#toggle-menu")).to_be_hidden()
            expect(nav.get_by_role("link", name="Link", exact=True)).to_be_visible()
        return snapshot
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        for width in (390, 800, 1440):
            reference = compare_at_width(browser, args.reference, width)
            local = compare_at_width(browser, args.local, width)
            differences = {key: (reference[key], local[key]) for key in reference if reference[key] != local[key]}
            assert not differences, (width, differences)
            print(f"{width}: header geometry, menu entries, responsive interactions and footer layout matched", flush=True)
