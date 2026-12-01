import assert from "node:assert/strict";
import test from "node:test";
import {formatGuestbookTime, loadGuestNotes} from "../frontend/src/guestNotes.js";
import {displayItem} from "../frontend/src/publicComments.js";

test("guest notes use the reference server's UTC+8 calendar day and year", () => {
  const today = new Date("2026-12-31T16:10:00Z");
  assert.equal(formatGuestbookTime("2026-12-31T16:05:00Z", today), "今天 00:05");
  assert.equal(formatGuestbookTime("2026-12-31T15:59:00Z", today), "2026-12-31 23:59");
  assert.equal(formatGuestbookTime("2027-01-02T02:01:00+08:00", today), "01-02 02:01");
  assert.equal(formatGuestbookTime("旧时间", today), "旧时间");
});

test("guestbook flattens quoted children before siblings, including children from another page", async t => {
  const row = (name, quoteReply) => ({metadata: {name}, spec: {raw: name, quoteReply}});
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.credentials, "omit");
    if (url.includes("/root/reply")) return Response.json({items: [row("child", "first")]});
    assert.equal(new URL(url, "http://local.test").searchParams.get("sort"), "spec.creationTime,desc");
    const replies = {page: 1, hasNext: true, items: [row("first"), row("sibling")]};
    return Response.json({items: [{...row("root"), replies}], hasNext: false});
  });
  const result = await loadGuestNotes("book", 1);
  assert.deepEqual(result.items.map(i => i.id), ["root", "first", "child", "sibling"]);
  assert.equal(result.hasMore, false);
});

test("guest and account badges use server author data on both list and create responses", () => {
  const item = {metadata: {name: "reply"}, spec: {raw: "hello", owner: {kind: "User",
    annotations: {"content.halo.run/site-owner": "true"}}}};
  assert.equal(displayItem(item).isAdminUser, true);
  assert.equal(displayItem({...item, siteOwner: false}).isAdminUser, false);
  assert.equal(displayItem({...item, owner: {kind: "Email", displayName: "站长"}, siteOwner: true}).isAdminUser, false);
  assert.equal(displayItem({...item, ipRegion: "浙江 杭州"}).ipRegion, "浙江 杭州");
});
