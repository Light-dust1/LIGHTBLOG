"""Verify the installed theme's owner entry on separate HTTPS origins."""
from urllib.parse import urlsplit

from playwright.sync_api import expect

from access_console import sign_in


def verify_owner_app(context, owner, public, login):
    page = context.new_page()
    assert page.goto(owner + "/").ok and page.url == owner + "/app"
    expect(page.get_by_role("heading", name="站长工作台")).to_be_visible()
    expect(page.locator("body")).to_have_css("display", "grid")
    expect(page.locator('link[rel="manifest"]')).to_have_js_property("href", owner + "/manifest.webmanifest")
    page.wait_for_function("navigator.serviceWorker.controller !== null")
    assert page.evaluate("async () => (await navigator.serviceWorker.ready).scope") == owner + "/app"

    manifest = page.evaluate("""async () => {
      const response = await fetch('/manifest.webmanifest');
      const type = response.headers.get('Content-Type');
      if (!response.ok || !type?.startsWith('application/manifest+json')) {
        throw new Error(`Manifest response ${response.status}, ${type}`);
      }
      return response.json();
    }""")
    assert (manifest["start_url"], manifest["scope"], manifest["display"]) == ("/app", "/", "standalone")
    assert [item["url"] for item in manifest["shortcuts"]] == ["/guestbook", "/bili"]
    for icon in manifest["icons"]:
        size = int(icon["sizes"].split("x")[0])
        assert page.evaluate("""async src => {
          const response = await fetch(src);
          if (!response.ok || !response.headers.get('Content-Type').startsWith('image/png')) {
            throw new Error('Missing app icon');
          }
          const image = await createImageBitmap(await response.blob());
          return [image.width, image.height];
        }""", icon["src"]) == [size, size]

    devtools = context.new_cdp_session(page)
    checks = devtools.send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert not checks, checks
    page.set_viewport_size({"width": 390, "height": 860})
    context.set_offline(True)
    try:
        offline = page.reload()
        assert offline.ok and offline.from_service_worker
        expect(page.get_by_role("status")).to_contain_text("当前离线")
        expect(page.get_by_role("link", name="重新连接")).to_have_attribute("href", "/app")
        expect(page.locator("#login-form")).to_have_count(0)
        assert page.evaluate("caches.keys()") == []
    finally:
        context.set_offline(False)

    page.get_by_role("link", name="重新连接").click()
    page.get_by_role("link", name="打开创世内容管理台").click()
    expect(page.locator("#login-form")).to_be_visible()
    assert urlsplit(page.url).netloc == urlsplit(owner).netloc
    sign_in(page, *login)
    page.wait_for_url(owner + "/console/creation-content")
    expect(page.get_by_role("heading", name="创世内容", exact=True)).to_be_visible()

    for shortcut, channel, landmark in (("/guestbook", "guestbook", "form"), ("/bili", "videos", ".owner-videos")):
        assert page.goto(owner + shortcut).ok
        page.wait_for_url(owner + "/?channel=" + channel)
        expect(page.locator(landmark).first).to_be_visible()

    assert page.goto(public + "/app").ok
    expect(page.locator("#login-form")).to_be_visible()
    assert urlsplit(page.url).netloc == urlsplit(public).netloc
    expect(page.locator('link[rel="manifest"]')).to_have_count(0)
    assert page.evaluate("navigator.serviceWorker.getRegistrations().then(rows => rows.length)") == 0
    assert page.evaluate("fetch('/manifest.webmanifest').then(response => response.status)") == 404
    print("Owner app: installability, offline response, native login, both shortcuts, and public host isolation verified.",
          flush=True)
