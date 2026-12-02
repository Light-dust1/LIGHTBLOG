import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import {formatGuestbookTime, loadGuestbookViewer, loadGuestNotes, moderateGuestNote} from "../frontend/src/guestNotes.js";
import {displayItem} from "../frontend/src/publicComments.js";

test("guest notes use the reference server's UTC+8 calendar day and year", () => {
  const today = new Date("2026-12-31T16:10:00Z");
  assert.equal(formatGuestbookTime("2026-12-31T16:05:00Z", today), "今天 00:05");
  assert.equal(formatGuestbookTime("2026-12-31T15:59:00Z", today), "2026-12-31 23:59");
  assert.equal(formatGuestbookTime("2027-01-02T02:01:00+08:00", today), "01-02 02:01");
  assert.equal(formatGuestbookTime("旧时间", today), "旧时间");
});

test("guestbook flattens quoted children before siblings, including children from another page", async t => {
  const row = (name, quoteReply) => ({metadata: {name}, spec: {raw: name, quoteReply,
    ipAddress: "203.0.113.69", userAgent: "Test Agent"}});
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.credentials, "omit");
    if (url.includes("/root/reply")) return Response.json({items: [row("child", "first")]});
    assert.equal(new URL(url, "http://local.test").searchParams.get("sort"), "spec.creationTime,desc");
    const replies = {page: 1, hasNext: true, items: [row("first"), row("sibling")]};
    return Response.json({items: [{...row("root"), replies}], hasNext: false});
  });
  const result = await loadGuestNotes("book", 1);
  assert.deepEqual(result.items.map(i => i.id), ["root", "first", "child", "sibling"]);
  assert.ok(result.items.every(item => !("ipMasked" in item) && !("uaPrefix" in item) && !("userAgent" in item)));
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

test("guestbook grants review controls only to Halo comment managers", async t => {
  let account = "anonymousUser";
  let actions = ["system:comments:view"];
  const mock = t.mock.method(globalThis, "fetch", async (url, {credentials, cache}) => {
    assert.equal(credentials, "same-origin");
    assert.equal(cache, "no-store");
    if (url.endsWith("/permissions")) return Response.json({uiPermissions: actions});
    return Response.json({user: {metadata: {name: account}, spec: {displayName: "读者"}}});
  });
  assert.deepEqual(await loadGuestbookViewer(), {displayName: "", canManage: false});
  assert.equal(mock.mock.callCount(), 1);
  account = "reader";
  assert.deepEqual(await loadGuestbookViewer(), {displayName: "读者", canManage: false});
  actions = ["system:comments:manage"];
  assert.equal((await loadGuestbookViewer()).canManage, true);
  actions = ["*"];
  assert.equal((await loadGuestbookViewer()).canManage, true);
});

test("managed notes limit both roots and paginated replies to the selected guestbook", async t => {
  const subject = {group: "content.halo.run", version: "v1alpha1", kind: "SinglePage", name: "book"};
  const agent = "Guestbook QA 追番/1.0";
  const row = (id, fields) => ({metadata: {name: id}, spec: {raw: id, approved: true, ...fields}});
  t.mock.method(globalThis, "fetch", async (url, {credentials}) => {
    assert.equal(credentials, "same-origin");
    const path = new URL(url, "http://local.test");
    if (path.pathname.endsWith("/comments")) {
      assert.equal(path.searchParams.get("fieldSelector"), "spec.subjectRef=content.halo.run/SinglePage/book");
      return Response.json({items: [
        {comment: row("root", {subjectRef: subject, hidden: true, ipAddress: "203.0.113.69:47442", userAgent: agent})},
        {comment: row("foreign", {subjectRef: {...subject, name: "other-page"}})},
      ]});
    }
    assert.equal(path.searchParams.get("commentName"), "root");
    if (path.searchParams.get("page") === "1") return Response.json({hasNext: true, items: [
      {reply: row("first", {commentName: "root", approved: false, ipAddress: "[2001:db8::1]:443"})},
      {reply: row("foreign-reply", {commentName: "foreign"})},
    ]});
    return Response.json({items: [{reply: row("second", {commentName: "root", quoteReply: "first"})}]});
  });
  const notes = await loadGuestNotes("book", 1, undefined, true);
  assert.deepEqual(notes.items.map(({id, status, rootId}) => [id, status, rootId]), [
    ["root", "hidden", "root"], ["first", "pending", "root"], ["second", "visible", "root"],
  ]);
  const expected = createHash("sha256").update(`ua\0${agent}\0`).digest("hex").slice(0, 8);
  assert.deepEqual(notes.items.map(({ipMasked, uaPrefix}) => [ipMasked, uaPrefix]), [
    ["203.0.*.*", expected], ["ipv6:*", ""], ["", ""],
  ]);
  assert.ok(!JSON.stringify(notes).includes(agent));
});

test("moderation uses existing scoped comment and reply resources", async t => {
  const calls = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    calls.push({url, ...options});
    return new Response(null, {status: 204});
  });
  await moderateGuestNote({id: "root", parentId: 0}, "hide");
  await moderateGuestNote({id: "child", parentId: "root"}, "delete");
  await assert.rejects(moderateGuestNote({id: "other", parentId: 0}, "unknown"), /未知/);
  assert.deepEqual(calls.map(({url, method, credentials}) => [url, method, credentials]), [
    ["/apis/content.halo.run/v1alpha1/comments/root", "PATCH", "same-origin"],
    ["/apis/content.halo.run/v1alpha1/replies/child", "DELETE", "same-origin"],
  ]);
  assert.deepEqual(JSON.parse(calls[0].body), [{op: "add", path: "/spec/hidden", value: true}]);
  assert.equal(calls[1].body, undefined);
});
