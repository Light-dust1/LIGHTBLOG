import test from "node:test";
import assert from "node:assert/strict";
import {friendsThread, loadFriendsPage, submitFriendsComment, submitFriendsReply} from "../frontend/src/haloFriends.js";
import {flattenThreadReplies, findFriendsThreadRootId, normalizeFriendsThreads} from "../frontend/src/friendsApplicationThreads.js";
import {buildFriendsApplicationPayload} from "../frontend/src/friendsApplicationContactForm.js";

function record(id, quoteReply) {
  return {metadata: {name: id, creationTimestamp: "2026-01-01"}, spec: {raw: id, quoteReply},
    owner: {kind: "User", displayName: "伙伴"}};
}

test("Halo string IDs preserve quoted nesting even when a child arrives before its parent", () => {
  const thread = friendsThread(record("uuid-root"), [
    record("uuid-child", "uuid-parent"), record("uuid-parent"), record("uuid-orphan", "removed"),
  ]);
  const threads = normalizeFriendsThreads([thread]);
  assert.equal(findFriendsThreadRootId(threads, "uuid-child"), "uuid-root");
  assert.equal(threads[0].replyCount, 3);
  assert.deepEqual(flattenThreadReplies(threads[0].replies).map(({id, depth}) => [id, depth]),
    [["uuid-parent", 1], ["uuid-child", 2], ["uuid-orphan", 1]]);
});

test("reply pagination is independent of root pagination", async (t) => {
  const addresses = [];
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(options.credentials, "omit");
    addresses.push(url);
    const root = {...record("root"), replies: {page: 1, hasNext: true, items: [record("reply-a")]}};
    const data = addresses.length === 1 ? {total: 7, items: [root]} : {items: [record("reply-b", "reply-a")]};
    return Response.json(data);
  });
  const {data} = await loadFriendsPage("friends", 1, 50);
  assert.equal(data.total, 7);
  assert.match(addresses[0], /kind=SinglePage&name=friends/);
  assert.match(addresses[1], /comments\/root\/reply\?page=2&size=50/);
  assert.equal(data.items[0].replies[0].replies[0].id, "reply-b");
});

test("validate contact details, keep private email out of the displayed content, honor moderation", async (t) => {
  const fields = {nickname: " 灯 ", contactEmail: " SAMPLE@example.invalid ", content: " <春>\n&你好 "};
  assert.equal(buildFriendsApplicationPayload({...fields, contactEmail: "invalid"}).ok, false);
  const {payload} = buildFriendsApplicationPayload(fields);
  t.mock.method(globalThis, "fetch", async (_, options) => {
    const request = JSON.parse(options.body);
    assert.equal(request.owner.email, "sample@example.invalid");
    assert.equal(request.owner.displayName, "灯");
    assert.equal(request.content, "<p>&lt;春&gt;<br>&amp;你好</p>");
    assert.deepEqual(request.subjectRef, {group: "content.halo.run", version: "v1alpha1", kind: "SinglePage", name: "friends"});
    return Response.json({spec: {approved: false}});
  });
  assert.deepEqual(await submitFriendsComment("friends", payload, {canComment: true}), {ok: true, data: {pending: true}});
});

test("missing subject, closed comments and guest restrictions never send a request", async (t) => {
  const send = t.mock.method(globalThis, "fetch");
  assert.equal((await loadFriendsPage("", 1, 6)).data.total, 0);
  assert.equal(submitFriendsComment("", {}, {canComment: true}).ok, false);
  assert.equal(submitFriendsComment("friends", {}, {canComment: false}).ok, false);
  assert.equal(submitFriendsComment("friends", {}, {canComment: true, accountOnly: true}).ok, false);
  assert.equal(submitFriendsReply("root", "child", "回复", false).ok, false);
  assert.equal(send.mock.callCount(), 0);
});
