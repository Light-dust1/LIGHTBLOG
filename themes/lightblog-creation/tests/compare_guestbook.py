"""Check the guest form against the reference, then exercise Halo pagination on local fixtures."""
import argparse
import json
from urllib.parse import parse_qs, urlsplit

from playwright.sync_api import expect, sync_playwright


def capture(page, url):
    page.goto(url, wait_until="domcontentloaded")
    nickname = page.get_by_placeholder("给自己取个名字吧")
    expect(nickname).to_be_disabled(timeout=30000)
    submit = page.get_by_role("button", name="暂停提交")
    expect(submit).to_be_disabled()
    textarea = page.locator("textarea:disabled")
    emoji = page.get_by_role("button", name="添加表情", exact=False)
    emoji.click()
    page.get_by_role("button", name="插入 ", exact=False).first.click()
    expect(textarea).not_to_have_value("")
    form = page.locator("form").filter(has=textarea)
    return [element.bounding_box() for element in (nickname, textarea, submit, form)]


def item(name):
    return {"metadata": {"name": name}, "spec": {"raw": name, "creationTime": "2026-01-01T00:00:00Z"},
            "owner": {"kind": "User", "displayName": "Sample reader"}}


def check_notes(page, url):
    def with_subject(route):
        response = route.fetch()
        html = response.text().replace("<main data-guestbook", '<main data-guestbook data-subject="qa-notes"')
        route.fulfill(response=response, body=html)

    page.route(url, with_subject)
    fail_once = True

    def comments(route):
        nonlocal fail_once
        uri = urlsplit(route.request.url)
        query = parse_qs(uri.query)
        if uri.path.endswith("/reply"):
            assert query["page"] == ["2"]
            data = {"items": [item("reply from next page")], "page": 2, "hasNext": False}
        elif query["page"] == ["1"]:
            assert query["name"] == ["qa-notes"]
            first = {**item("first note"), "replies": {"items": [item("first reply")], "page": 1, "hasNext": True}}
            data = {"items": [first], "hasNext": True}
        elif fail_once:
            fail_once = False
            route.fulfill(status=503, body="")
            return
        else:
            data = {"items": [item("next note")], "hasNext": False}
        route.fulfill(json=data)

    page.route("**/apis/api.halo.run/v1alpha1/comments**", comments)
    page.goto(url, wait_until="domcontentloaded")
    for name in ["first note", "first reply", "reply from next page"]:
        expect(page.get_by_text(name, exact=True)).to_be_visible()
    page.get_by_role("button", name="加载更多").click()
    page.get_by_role("button", name="重试").click()
    expect(page.get_by_text("next note", exact=True)).to_be_visible()
    expect(page.get_by_text("first note", exact=True)).to_have_count(1)


def main():
    args = argparse.ArgumentParser(description=__doc__)
    args.add_argument("local")
    args.add_argument("reference")
    urls = args.parse_args()
    passed = True
    with sync_playwright() as host:
        browser = host.chromium.launch(channel="msedge")
        for width in (390, 1440):
            page = browser.new_page(viewport={"width": width, "height": 860})
            reference = capture(page, urls.reference)
            local = capture(page, urls.local)
            delta = [(a, b) for a, b in zip(reference, local) if a != b]
            print(json.dumps({"width": width, "delta": delta}), flush=True)
            passed = passed and not delta
            check_notes(page, urls.local)
            page.close()
    return int(not passed)


if __name__ == "__main__":
    raise SystemExit(main())
