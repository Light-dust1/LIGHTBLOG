"""Compare the real public friends form without submitting anything to the reference site."""
import argparse
import json
import re
from concurrent.futures import ThreadPoolExecutor
from playwright.sync_api import expect, sync_playwright


def install_comments(page, url, local):
    timestamp = "2026-01-01T01:02:00Z"
    def message(i, name="友邻"):
        return {"id": i, "parentId": 0, "nickname": name, "content": "友链申请与留言", "createdAt": timestamp}
    roots = [message(i) for i in range(1, 8)]
    first = {**message(8), "parentId": 1}
    child = {**message(9), "parentId": 8}
    def halo(item, quote=None):
        return {"metadata": {"name": str(item["id"]), "creationTimestamp": timestamp},
                "spec": {"raw": item["content"], "quoteReply": quote},
                "owner": {"kind": "Email", "displayName": item["nickname"]}}
    if local:
        # Set only the fixture's subject on an otherwise unconfigured local preview.
        def bind(route):
            response = route.fetch()
            markup = re.sub(r'(<div data-friends-board)[^>]*>',
                            r'\1 data-subject="qa" data-enabled="true" data-guestbook="/?channel=guestbook">', response.text(), count=1)
            route.fulfill(response=response, body=markup)
        page.route(url, bind)
        records = [halo(item) for item in roots]
        records[0]["replies"] = {"items": [halo(first), halo(child, "8")], "hasNext": False}
        page.route("**/apis/api.halo.run/v1alpha1/comments?*", lambda route: route.fulfill(json={"items": records, "total": 7}))
    else:
        first["replies"] = [child]
        roots[0]["replies"] = [first]
        page.route("**/api/guestbook/messages?*channel=friends*", lambda route: route.fulfill(json={"items": roots, "total": 7}))


def measure(url, width, local):
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        page = browser.new_page(viewport={"width": width, "height": 860}, has_touch=width < 600)
        install_comments(page, url, local)
        page.goto(url, wait_until="domcontentloaded")
        board = page.locator("#friends-guestbook")
        board.wait_for()
        page.evaluate("document.fonts.ready")
        metrics = {}
        for selector in ["h2", "form", ".friends-comment-form-panel", ".friends-comment-form-note",
                         "input:first-of-type", "input[type=email]", "textarea", "button[type=submit]"]:
            metrics[selector] = board.locator(selector).first.evaluate("""e=>{
                const s=getComputedStyle(e),r=e.getBoundingClientRect(),b=e.closest('#friends-guestbook').getBoundingClientRect();
                return [Math.round(r.x-b.x),Math.round(r.y-b.y),Math.round(r.width),Math.round(r.height),
                        s.fontSize,s.lineHeight,s.borderRadius,s.padding,s.boxSizing,s.color,s.backgroundColor];
            }""")
        board.get_by_role("button", name="表情").first.click()
        picker = board.locator("button[aria-expanded=true]")
        panel = page.locator('[id="' + picker.get_attribute("aria-controls") + '"]')
        metrics["emoji columns"] = panel.locator(":scope > .grid").evaluate("e=>getComputedStyle(e).gridTemplateColumns.split(' ').length")
        panel.get_by_role("button").first.click()
        assert board.locator("textarea").first.input_value()
        picker.click()
        expect(board.locator("form")).to_contain_text("/500")
        cards = board.locator(".friends-comment-card")
        expect(cards).to_have_count(6)
        for selector in [".friends-comment-thread", ".friends-comment-avatar", ".friends-comment-card",
                         ".friends-comment-content", ".friends-comment-replies", ".friends-comment-reply-card",
                         ".friends-comments-more button"]:
            metrics[selector] = board.locator(selector).first.evaluate("""e=>{
                const s=getComputedStyle(e), rect=e.getBoundingClientRect();
                return [Math.round(rect.width),Math.round(rect.height),s.borderRadius,s.padding,s.color,s.backgroundColor];
            }""")
        board.locator(".friends-comments-more button").click()
        expect(cards).to_have_count(7)
        expect(board.locator(".friends-comment-reply-card")).to_have_count(2)
        cards.first.get_by_role("button", name="收起", exact=True).click()
        expect(board.locator(".friends-comment-reply-card")).to_have_count(0)
        cards.first.get_by_role("button", name="回复 2", exact=True).click()
        board.locator(".friends-comment-reply-card").last.get_by_role("button", name="回复这条留言").click()
        expect(board.locator(".friends-comment-reply-form").last.get_by_role("link", name="去登录")).to_be_visible()
        browser.close()
        return metrics


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local")
    parser.add_argument("reference")
    args = parser.parse_args()
    failures = []
    for width in (390, 800, 1440):
        with ThreadPoolExecutor(2) as pool:
            runs = [pool.submit(measure, url, width, local) for url, local in [(args.local, True), (args.reference, False)]]
            local, remote = [run.result() for run in runs]
        differences = {key: (local[key], value) for key, value in remote.items() if local[key] != value}
        print(json.dumps({"width": width, "differences": differences}, ensure_ascii=False), flush=True)
        if differences:
            failures.append(width)
    assert not failures, failures
