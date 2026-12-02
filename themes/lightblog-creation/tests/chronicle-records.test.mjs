import assert from "node:assert/strict";
import test from "node:test";
import {chronicleDate, localizedRecord, numberRecords} from "../frontend/src/chronicle/records.js";
import {readingMinutes} from "../frontend/src/chronicle/prose.js";

test("directory and reader metrics follow the Shanghai calendar and one reading rate", () => {
  assert.equal(chronicleDate("2025-12-31T15:59:59Z"), "2025-12-31");
  assert.equal(chronicleDate("2025-12-31T16:00:00Z"), "2026-01-01");
  assert.equal(chronicleDate(null), "");
  assert.deepEqual([0, 300, 301, 600, 601].map(readingMinutes), [1, 1, 2, 2, 3]);
});

test("record numbers follow publication dates and editorial slugs regardless of Halo list order", () => {
  const records = [
    {slug: "a", sortSlug: "release-b", date: "2026-10-20", kind: "design"},
    {slug: "b", sortSlug: "release-a", date: "2026-10-20", kind: "engineering"},
    {slug: "c", date: "2026-10-18", kind: "legacy"},
  ];
  assert.deepEqual(numberRecords([...records].reverse()).map(r => [r.slug, r.number, r.category]), [
    ["a", "03", "design"], ["b", "02", "engineering"], ["c", "01", "feature"],
  ]);
});

test("editorial copy stays separate from article titles and excerpts in both languages", () => {
  const original = {title: "原文", short: "短标题", summary: "摘要", note: "卡片导语", caption: "旧版"};
  const english = {title: "Full title", summary: "Excerpt", short: "Short", caption: "Old version"};
  const zh = localizedRecord(original, english, "zh");
  assert.deepEqual([zh.title, zh.shortTitle, zh.summary, zh.note, zh.shortEn], ["原文", "短标题", "摘要", "卡片导语", "Short"]);
  const en = localizedRecord(original, english, "en");
  assert.deepEqual([en.title, en.shortTitle, en.summary, en.note, en.caption, en.shortZh],
    ["Full title", "Short", "Excerpt", "Excerpt", "Old version", "短标题"]);
  assert.equal(localizedRecord(original, undefined, "en").note, "卡片导语");
});
