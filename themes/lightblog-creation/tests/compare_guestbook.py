"""Check the guest form against the reference, then exercise Halo pagination on local fixtures."""
import argparse
from datetime import datetime, timezone
from io import BytesIO
import json
from PIL import Image, ImageChops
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


def public_cards(browser, url, width, local):
    # Freeze the day, then render equal public records through the two different APIs.
    page = browser.new_page(viewport={"width": width, "height": 860}, timezone_id="America/New_York")
    page.clock.set_fixed_time(datetime(2026, 12, 1, 1, 0, tzinfo=timezone.utc))
    records = [
        ("访客甲", "第一条", "浙江 杭州", "2026-11-30T17:10:00Z", "今天 01:10", False, False),
        ("普通会员", "第一个回复", "本地", "2026-11-30T05:35:00Z", "11-30 13:35", True, False),
        ("站点作者", "接着回复", "天津", "2025-12-30T16:02:00Z", "2025-12-31 00:02", True, True),
        ("同名访客", "第二个回复", "未知地区", "2026-11-30T04:10:00Z", "11-30 12:10", False, False)]
    rows = []
    for i, (name, body, region, iso, date, signed, admin) in enumerate(records):
        if local:
            rows.append({"metadata": {"name": str(i + 1)}, "spec": {"raw": body, "creationTime": iso},
                         "owner": {"kind": "User" if signed else "Email", "displayName": name},
                         "ipRegion": region, "siteOwner": admin})
        else:
            rows.append({"id": i + 1, "nickname": name, "content": body, "ipRegion": region,
                         "createdAt": date, "isLoginUser": signed, "isAdminUser": admin})
    if local:
        def bind(route):
            response = route.fetch()
            route.fulfill(response=response, body=response.text().replace("<main data-guestbook",
                          '<main data-guestbook data-subject="qa-notes"'))
        page.route(url, bind)
        rows[2]["spec"]["quoteReply"] = "2"
        rows[0]["replies"] = {"items": [rows[1], rows[3], rows[2]], "hasNext": False}
        page.route("**/apis/api.halo.run/v1alpha1/comments?*", lambda r: r.fulfill(json={"items": rows[:1]}))
    else:
        rows[0]["replies"] = [rows[1], rows[3]]
        rows[1]["replies"] = [rows[2]]
        page.route("**/api/guestbook/messages?*", lambda r: r.fulfill(json={"items": rows[:1], "total": 1}))
    page.goto(url, wait_until="domcontentloaded")
    cards = page.locator("article").filter(has=page.locator("p.whitespace-pre-wrap"))
    expect(cards).to_have_count(len(records))
    page.evaluate("document.fonts.ready")
    result = []
    for i, (name, body, region, _, date, _, _) in enumerate(records):
        card = cards.nth(i)
        assert card.locator("p").nth(1).text_content() == body
        assert card.locator("p").last.text_content() == f"{name} · {region} · {date}"
        expect(card.locator("p").first.locator("span")).to_have_count(int(records[i][-1]))
        card.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        result.append(Image.open(BytesIO(card.screenshot(animations="disabled"))).convert("RGB"))
    page.close()
    return result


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
        for width in (390, 800, 1440):
            page = browser.new_page(viewport={"width": width, "height": 860})
            reference = capture(page, urls.reference)
            local = capture(page, urls.local)
            delta = [(a, b) for a, b in zip(reference, local) if a != b]
            print(json.dumps({"width": width, "delta": delta}), flush=True)
            passed = passed and not delta
            check_notes(page, urls.local)
            page.close()
            reference = public_cards(browser, urls.reference, width, False)
            local = public_cards(browser, urls.local, width, True)
            for i, (a, b) in enumerate(zip(reference, local, strict=True)):
                assert a.size == b.size, (width, i, a.size, b.size)
                assert not (bounds := ImageChops.difference(a, b).getbbox()), (width, i, bounds)
            print(width, "four guestbook cards matched", flush=True)
    return int(not passed)


if __name__ == "__main__":
    raise SystemExit(main())
