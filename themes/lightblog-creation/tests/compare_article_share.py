"""Compare Butterfly's attribution styling, share controls and WeChat popup."""
import argparse
from urllib.parse import urljoin

from playwright.sync_api import expect, sync_playwright


def article(browser, home):
    page = browser.new_page()
    try:
        assert page.goto(home, wait_until="domcontentloaded", timeout=30000).ok
        return urljoin(home, page.locator(".article-title").first.get_attribute("href"))
    finally:
        page.close()


def measure(browser, url, width):
    page = browser.new_page(
        viewport={"width": width, "height": 860}, locale="zh-CN",
        has_touch=width == 390, is_mobile=width == 390,
    )
    try:
        assert page.goto(url, wait_until="domcontentloaded", timeout=30000).ok
        panel = page.locator(".post-share .social-share")
        icons = panel.locator(".social-share-icon")
        expect(icons).to_have_count(5)
        page.evaluate("document.fonts.ready")
        trigger = panel.locator(".icon-wechat")
        if width == 390:
            trigger.tap()
        else:
            trigger.hover()
        popup = trigger.locator(".wechat-qrcode")
        expect(popup).to_be_visible()
        assert popup.locator(".qrcode canvas").evaluate("""canvas => {
          const pixels = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
          return pixels.some((value, index) => index % 4 === 0 && value === 0) &&
                 pixels.some((value, index) => index % 4 === 0 && value === 255);
        }""")
        return panel.evaluate("""panel => {
          const size = node => {
            const bounds = node.getBoundingClientRect();
            return [bounds.width, bounds.height].map(Math.round);
          };
          const icons = [...panel.querySelectorAll('.social-share-icon')].map(icon => [
            icon.className, size(icon), icon.target,
            icon.classList.contains('icon-wechat') ? '' : new URL(icon.href).host,
          ]);
          const popup = panel.querySelector('.wechat-qrcode');
          const attribution = document.querySelector('.post-copyright');
          const style = getComputedStyle(attribution);
          const labels = [...attribution.querySelectorAll('.post-copyright-meta')].slice(0, 2)
            .map(label => [label.textContent.trim(), getComputedStyle(label).fontWeight, getComputedStyle(label).color]);
          return {icons, popup: size(popup), title: popup.querySelector('h4').textContent.trim(),
            attribution: [style.padding, style.borderWidth, style.borderRadius, labels]};
        }""")
    finally:
        page.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference_home")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        reference = article(browser, args.reference_home)
        for width in (390, 800, 1440):
            source = measure(browser, reference, width)
            local = measure(browser, args.local, width)
            assert source == local, (width, source, local)
            print(f"{width}: attribution styling, share links and WeChat QR interaction matched", flush=True)
