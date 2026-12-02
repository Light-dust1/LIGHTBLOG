"""Compare the live chronicle lists with the same editorial inputs in Halo."""
import argparse
import json
import re
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def read_directory(page, local=False):
    cards = page.locator(".article-list .article-card")
    expect(cards.first).to_be_visible()
    if local:
        for card in cards.all():
            card.scroll_into_view_if_needed()
            expect(card.locator(".article-meta span").nth(1)).to_have_text(re.compile(r"^\d+ "))
    return cards.evaluate_all("""cards => cards.map(card => {
        const url = new URL(card.href);
        return {id: url.searchParams.get('entry') || url.pathname.split('/').filter(Boolean).at(-1),
          title: card.querySelector('h2').textContent.trim(), summary: card.querySelector('.excerpt').textContent.trim(),
          meta: [...card.querySelectorAll('.article-meta span')].map(node => node.textContent.trim().replace(/ +/g,' '))};
    })""")


def read_archive(page):
    expect(page.locator(".timeline-card").first).to_be_visible()
    return page.locator(".archive-timeline > div").evaluate_all("""rows => rows.map(row => {
        const link = row.querySelector('a');
        if (!link) return [row.textContent.trim()];
        const url = new URL(link.href);
        return [url.searchParams.get('entry') || url.pathname.split('/').filter(Boolean).at(-1),
          ...[...row.querySelectorAll('.row span')].map(span => span.textContent.trim())];
    })""")


def bind_directory_fixture(page, originals, translations):
    seed = """const fixture = document.querySelector('#chronicle-data');
      fixture.content.replaceChildren();
      for (const row of INPUT) {
        const node = document.createElement('a');
        Object.assign(node.dataset, {id:row.id, sortSlug:row.id, translation:row.id+'-en', date:row.meta[0],
          summary:row.summary, visits:parseInt(row.meta[2],10)});
        const span = document.createElement('span');
        span.textContent = row.title;
        node.append(span);
        fixture.content.append(node);
      }
    """.replace("INPUT", json.dumps(originals))

    def module(route):
        response = route.fetch()
        route.fulfill(response=response, body=seed + response.text())

    page.route(re.compile(r"/assets/chronicle\.js(?:\?|$)"), module)
    page.route("**/api.content.halo.run/v1alpha1/posts?*", lambda route: route.fulfill(json={"items": [
        {"metadata": {"name": row["id"] + "-en"}, "spec": {"title": row["title"]},
         "status": {"excerpt": row["summary"]}} for row in translations]}))
    words = {row["id"]: int(row["meta"][1].split()[0]) for row in originals}
    page.route("**/api.content.halo.run/v1alpha1/posts/*", lambda route: route.fulfill(json={
        "content": {"content": "<p>" + "word " * words[urlsplit(route.request.url).path.split("/")[-1]] + "</p>"}}))


def set_language(page, lang):
    page.add_init_script(f"Math.random = () => 0.5; localStorage.setItem('siteLang', {json.dumps(lang)});")


def layout(page, selector, children):
    page.evaluate("document.fonts.ready")
    return page.locator(selector).first.evaluate("""(element, children) => {
        const origin = element.getBoundingClientRect();
        return [element, ...element.querySelectorAll(children)].map(node => {
          const r = node.getBoundingClientRect();
          return [r.x-origin.x, r.y-origin.y, r.width, r.height].map(Math.round);
        });
    }""", children)


def compare(browser, base, reference):
    def page_at(width):
        return browser.new_page(viewport={"width": width, "height": 860}, reduced_motion="reduce", locale="zh-CN")

    source_by_lang = {}
    for lang in ("zh", "en"):
        page = page_at(390)
        try:
            set_language(page, lang)
            assert page.goto(reference + "/articles", wait_until="domcontentloaded").ok
            source_by_lang[lang] = read_directory(page)
        finally:
            page.close()

    for width in (390, 800, 1440):
        for lang in ("zh", "en"):
            expected = source_by_lang[lang]
            local, source = page_at(width), page_at(width)
            try:
                set_language(source, lang)
                set_language(local, lang)
                bind_directory_fixture(local, source_by_lang["zh"], source_by_lang["en"])
                assert local.goto(base + "&view=articles", wait_until="domcontentloaded").ok
                expect(local.locator(".article-card h2").first).to_have_text(expected[0]["title"])
                current_page = '.archive-header nav a[aria-current="page"]'
                current_label = "文章目录" if lang == "zh" else "Articles"
                expect(local.locator(current_page)).to_have_text(current_label)
                actual = read_directory(local, local=True)
                for wanted, got in zip(expected, actual, strict=True):
                    assert (wanted["id"], wanted["title"], wanted["summary"]) == (got["id"], got["title"], got["summary"])
                    assert wanted["meta"][:3] == got["meta"][:3], (got["id"], wanted["meta"], got["meta"])
                    minute_text = wanted["meta"][3]
                    words = int(got["meta"][1].split()[0])
                    assert re.sub(r"\d+", str(max(1, (words + 299) // 300)), minute_text, count=1) == got["meta"][3]

                assert source.goto(reference + "/articles", wait_until="domcontentloaded").ok
                expect(source.locator(".article-card").first).to_be_visible()
                expect(source.locator(current_page)).to_have_text(current_label)
                card_layout = ".article-card", "h2, .excerpt, .article-meta"
                assert layout(source, *card_layout) == layout(local, *card_layout), (width, lang, "article card layout")
                assert source.goto(reference + "/archives", wait_until="domcontentloaded").ok
                assert local.goto(base + "&view=archives", wait_until="domcontentloaded").ok
                expect(local.locator(".timeline-title").first).to_have_text(expected[0]["title"])
                expect(source.locator(current_page)).to_have_count(0)
                expect(local.locator(current_page)).to_have_count(0)
                archive = read_archive(source)
                assert archive == read_archive(local), (width, lang, "archive order or labels differ")
                archive_layout = ".timeline-card", ".row, .timeline-date, .timeline-title, .timeline-tag"
                skin = re.compile(r"moment-skin--\w+")
                for page in (source, local):
                    expect(page.locator(".timeline-card").first).to_have_class(skin)
                expected_row, actual_row = layout(source, *archive_layout), layout(local, *archive_layout)
                assert expected_row == actual_row, (width, lang, expected_row, actual_row)
                print(f"{width}px {lang}: {len(actual)} directory cards, archive order and first-card layouts matched.", flush=True)
            finally:
                local.close()
                source.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("local", help="Halo chronicle URL with channel=growth")
    parser.add_argument("reference", help="Published chronicle base URL")
    args = parser.parse_args()
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(channel="msedge")
        try:
            compare(browser, args.local, args.reference.rstrip("/"))
        finally:
            browser.close()
