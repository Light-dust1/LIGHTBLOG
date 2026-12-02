"""Install the ZIP and verify saved settings on a fresh, disposable loopback Halo instance."""
import argparse
import json
import secrets
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright
from profile_console import verify_profile
from exhibition_console import verify_exhibition
from access_console import verify_access
from owner_console import verify_owner_console
from audit_public_pages import collect
from compare_home import verify_home_cover_order, verify_initial_cover_recovery, verify_responsive_picker
from compare_reader import verify_blog_initial_appearance
from hexo_export_console import verify_hexo_bundle, verify_hexo_export
from compare_home_history import (
    verify_console_cover_history,
    verify_console_draw_history,
    verify_home_cancels_pending_navigation,
    verify_home_fragment,
    verify_route_scroll,
)


def verify(port, package, upgrade_from=None, audit_output=None, hexo_export=None):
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
        def upload(endpoint, source):
            console.evaluate("""() => {
                const input = document.createElement('input');
                input.type = 'file';
                input.id = 'release-archive';
                input.hidden = true;
                document.body.append(input);
            }""")
            archive = console.locator("#release-archive")
            try:
                archive.set_input_files(source.resolve())
                response = archive.evaluate("""async (input, url) => {
                    const data = new FormData();
                    data.append('file', input.files[0]);
                    const result = await fetch(url, {method: 'POST', body: data});
                    return {status: result.status, ok: result.ok, body: await result.text()};
                }""", endpoint)
            finally:
                archive.evaluate("input => input.remove()")
            assert response["ok"], (response["status"], response["body"])
            return json.loads(response["body"])

        installed = upload(api + "/install", upgrade_from or package)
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
        if upgrade_from:
            config = f"{api}/{name}/json-config"
            before = context.request.get(config)
            assert before.ok
            pages = base + "/apis/api.console.halo.run/v1alpha1/singlepages"
            migration_page = {"kind": "SinglePage", "apiVersion": "content.halo.run/v1alpha1",
                              "metadata": {"name": "upgrade-qa"},
                              "spec": {"title": "升级前发布的页面", "slug": "upgrade-qa",
                                       "publish": False, "deleted": False, "visible": "PUBLIC",
                                       "allowComment": True, "template": "page_profile.html",
                                       "pinned": False, "priority": 0,
                                       "excerpt": {"autoGenerate": True, "raw": ""}}}
            body = "<p>升级前保存的正文</p>"
            created = context.request.post(pages, data={"page": migration_page, "content": {
                "raw": body, "content": body, "rawType": "HTML"}})
            assert created.ok, created.text()
            assert context.request.put(pages + "/upgrade-qa/publish").ok
            visitor.goto(base + "/upgrade-qa")
            expect(visitor.get_by_text("升级前保存的正文", exact=True)).to_be_visible()
            upgraded = upload(f"{api}/{name}/upgrade", package)
            assert upgraded["spec"]["version"] != installed["spec"]["version"]
            console.reload()
            expect(probe).to_have_value("/qa-visitor-network")
            after = context.request.get(config)
            assert after.ok
            previous_config, current_config = before.json(), after.json()
            if "ownerApp" not in previous_config and "ownerApp" in current_config:
                previous_config["ownerApp"] = {"hostname": ""}
            assert current_config == previous_config
            visitor.goto(base + "/")
            def check_asset_version(files):
                for filename in files:
                    suffix = "/assets/" + filename
                    asset = visitor.locator(f'[href*="{suffix}"], [src*="{suffix}"]')
                    url = asset.get_attribute("href") or asset.get_attribute("src")
                    assert parse_qs(urlsplit(url).query) == {"v": [upgraded["spec"]["version"]]}, url
            check_asset_version(["creation.css", "journal.css", "home-motion.css", "journal.mjs", "home-motion.js"])
            expect(visitor.locator(".visitor-network-chip--address")).to_have_text("测试地区")
            visitor.locator(".source-arcade-lever button").click()
            expect(visitor.locator(".wallpaper-prize-card h3")).to_have_text(custom_title)
            visitor.goto(base + "/upgrade-qa")
            expect(visitor.get_by_text("升级前保存的正文", exact=True)).to_be_visible()
            check_asset_version(["home-motion.css", "personal.js", "seasonal.css"])
            print("Theme upgrade: settings and published content preserved, homepage and personal assets versioned once.", flush=True)
        assert console.locator('input[name="label1"], input[name="label3"]').evaluate_all(
            "inputs => inputs.map(input => input.name)") == ["label3", "label1"]
        verify_blog_initial_appearance(browser, base, local=True)
        verify_home_cover_order(browser, base + "/")
        verify_responsive_picker(browser, base + "/")
        verify_initial_cover_recovery(browser, base + "/", "hero-3.webp")
        print("Home covers: order, palette, responsive picker, competing selections, initial retry and reload fallback verified.", flush=True)
        for width in (390, 1440):
            verify_route_scroll(browser, base + "/", width)
            verify_home_fragment(browser, base + "/", width)
            verify_home_cancels_pending_navigation(browser, base + "/", width)
            verify_home_cancels_pending_navigation(browser, base + "/", width, action="nav-cover")
        verify_home_cancels_pending_navigation(browser, base + "/", 1440, action="draw")
        verify_home_cancels_pending_navigation(browser, base + "/", 1440, action="console-cover")
        verify_console_draw_history(browser, base + "/")
        verify_console_cover_history(browser, base + "/")
        print("Immersive navigation: route history returned to the top, kept the cover and player, and cancelled an obsolete page.",
              flush=True)
        verify_profile(console, visitor, base)
        if hexo_export is not None:
            verify_hexo = verify_hexo_bundle if isinstance(hexo_export, dict) else verify_hexo_export
            verify_hexo(console, visitor, base, hexo_export)
        verify_exhibition(console, visitor, base)
        verify_access(console, browser, base, f"{api}/{name}", password)
        verify_owner_console(console, browser, base)
        browser.close()
    if audit_output:
        audit_output.mkdir(parents=True, exist_ok=True)
        with ThreadPoolExecutor(max_workers=2) as pool:
            audits = [pool.submit(collect, base, "local", width, audit_output, require_healthy=True) for width in (390, 1440)]
            for audit in audits:
                audit.result()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("port", type=int)
    parser.add_argument("package", type=Path)
    parser.add_argument("--upgrade-from", type=Path)
    parser.add_argument("--audit-output", type=Path)
    parser.add_argument("--hexo-export", type=Path, help="JSON export of reference blog drafts or migration bundle")
    args = parser.parse_args()
    hexo_export = json.loads(args.hexo_export.read_text(encoding="utf-8-sig")) if args.hexo_export else None
    verify(args.port, args.package, args.upgrade_from, args.audit_output, hexo_export)
