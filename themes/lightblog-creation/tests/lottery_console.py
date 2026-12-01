"""Install the ZIP and verify saved settings on a fresh, disposable loopback Halo instance."""
import argparse
import secrets
from pathlib import Path

from playwright.sync_api import expect, sync_playwright
from profile_console import verify_profile
from exhibition_console import verify_exhibition


def verify(port, package):
    base = f"http://127.0.0.1:{port}"
    name = "theme-lightblog-creation"
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        context = browser.new_context(locale="zh-CN")
        console = context.new_page()
        console.goto(base + "/system/setup")
        if not console.locator("#siteTitle").is_visible():
            raise RuntimeError("This test requires a fresh, uninitialized Halo instance.")

        password = secrets.token_hex(16)
        fields = {"siteTitle": "Lottery QA", "externalUrl": base, "username": "lotteryqa",
                  "email": "lottery@example.invalid", "password": password, "confirmPassword": password}
        for key, value in fields.items():
            console.locator("#" + key).fill(value)
        console.locator("button[type=submit]").click()
        console.wait_for_url("**/login**")
        console.goto(base + "/console/")
        console.locator("input[name=username]").fill(fields["username"])
        console.locator("#plainPassword").fill(password)
        console.locator("button[type=submit]").click()
        console.wait_for_url("**/console/**")

        api = base + "/apis/api.console.halo.run/v1alpha1/themes"
        file = {"name": package.name, "mimeType": "application/zip", "buffer": package.read_bytes()}
        assert context.request.post(api + "/install", multipart={"file": file}).ok
        assert context.request.put(f"{api}/{name}/activation").ok
        console.goto(base + "/console/creation-content")
        console.get_by_role("link", name="首页抽取机").click()
        title = console.locator("input[name=title]").first
        custom_title = "Saved prize " + secrets.token_hex(3)
        title.fill(custom_title)
        endpoint = console.locator("input[name=wallpaperEndpoint]")
        endpoint.fill("/qa-wallpaper?pool=home")
        with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
            console.get_by_role("button", name="保存", exact=True).click()
        assert saved.value.ok
        console.reload()
        expect(title).to_have_value(custom_title)
        expect(endpoint).to_have_value("/qa-wallpaper?pool=home")

        visitor = browser.new_page()
        assert visitor.goto(base + "/").ok
        visitor.locator(".source-arcade-lever button").click()
        expect(visitor.locator(".wallpaper-prize-card h3")).to_have_text(custom_title)

        console.goto(base + "/console/creation-content")
        console.get_by_role("link", name="首屏与换景").click()
        probe = console.locator("input[name=networkEndpoint]")
        probe.fill("/qa-visitor-network")
        with console.expect_response(lambda r: r.request.method == "PUT" and "/themes/" in r.url) as saved:
            console.get_by_role("button", name="保存", exact=True).click()
        assert saved.value.ok
        console.reload()
        expect(probe).to_have_value("/qa-visitor-network")
        visitor.route("**/qa-visitor-network?*", lambda r: r.fulfill(json={"regionLabel":"测试地区"}))
        assert visitor.goto(base + "/").ok
        expect(visitor.locator(".visitor-network-chip--address")).to_have_text("测试地区")
        verify_profile(console, visitor, base)
        verify_exhibition(console, visitor, base)
        browser.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", type=int)
    parser.add_argument("package", type=Path)
    args = parser.parse_args()
    verify(args.port, args.package)
