import assert from "node:assert/strict";
import test from "node:test";
import {isPostName, pageHref} from "../frontend/src/chronicle/routes.js";
import {countWords} from "../frontend/src/chronicle/prose.js";

test("chronicle entry links retain the channel, category or preview theme across views", () => {
  for (const base of ["https://example.org/?channel=growth&preview-theme=qa",
    "https://example.org/categories/build?preview-theme=qa"]) {
    const link = pageHref("post", "story-1", base + "#records");
    const target = new URL(link);
    assert.equal(target.pathname, new URL(base).pathname);
    assert.equal(target.searchParams.get("entry"), "story-1");
    assert.equal(target.searchParams.get("preview-theme"), "qa");
    assert.equal(target.hash, "");
    assert.equal(pageHref("home", undefined, link), base);
    assert.equal(pageHref("articles", undefined, link), base + "&view=articles");
  }
});

test("public post URLs use one valid resource name", () => {
  for (const name of [".", "..", "path/another", "", "word?query", null]) assert.equal(isPostName(name), false);
  assert.equal(isPostName("site-growth.2"), true);
});

test("reading metadata counts individual CJK characters and space-separated words", () => {
  assert.equal(countWords(""), 0);
  assert.equal(countWords("今天Halo2更新了，写下 release notes."), 10);
  assert.equal(countWords("One\nTwo  2026"), 3);
});
