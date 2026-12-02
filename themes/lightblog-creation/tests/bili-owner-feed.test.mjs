import assert from "node:assert/strict";
import test from "node:test";
import { biliSyncNotice, loadBiliOwnerFeed } from "../frontend/src/biliOwnerFeed.js";

const base = "https://blog.example.test/?channel=videos";
const path = "/api/v1/bili/videos";
const profile = "https://space.bilibili.com/42/video";
const date = "2026-11-02T00:00:00Z";
const item = {bvid: "BV1abcdefgh0", title: " Episode ", cover: "/api/v1/acg/image/episode.webp", publishedAt: date};
const ready = {owner: {uid: "42", name: " Example "}, ready: true, syncedAt: date, items: [item]};

test("a cached snapshot renders the matching account even when its latest synchronization failed", async () => {
  const signal = new AbortController().signal;
  const feed = await loadBiliOwnerFeed(path, profile, {base, signal, fetchImpl: async (url, options) => {
    assert.equal(url.href, "https://blog.example.test" + path);
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    return Response.json({...ready, sync: {state: "error", attemptedAt: date, reason: "upstream_rejected"}});
  }});
  assert.equal(feed.ownerName, "Example");
  assert.equal(feed.ownerUrl, "https://space.bilibili.com/42");
  assert.equal(feed.items[0].title, "Episode");
  assert.equal(feed.items[0].cover, "https://blog.example.test/api/v1/acg/image/episode.webp");
  assert.equal(biliSyncNotice(feed), "B站投稿接口暂不可用，暂用上次同步视频");
});

test("in-progress and unavailable feeds preserve the distinction between archived and synced videos", async () => {
  const pending = await loadBiliOwnerFeed(path, profile, {base, fetchImpl: async () => Response.json({
    ...ready, ready: false, items: [], sync: {state: "syncing", attemptedAt: date},
  })});
  assert.equal(biliSyncNotice(pending), "正在同步投稿，暂用已收录视频");
  assert.equal(biliSyncNotice({ready: false}), "等待首次同步");
  assert.equal(biliSyncNotice({ready: true}), "");
  assert.equal(biliSyncNotice({ready: false, sync: {state: "error", reason: "network_error"}}),
    "投稿同步网络暂不可用，暂用已收录视频");
});

test("reject foreign, malformed and partial feeds before replacing published videos", async () => {
  const api = (payload) => loadBiliOwnerFeed(path, profile, {base, fetchImpl: async () => Response.json(payload)});
  for (const wrong of [
    {...ready, owner: {uid: "49"}}, {...ready, syncedAt: ""}, {...ready, ready: false},
    {...ready, items: [item, item]}, {...ready, items: [{...item, cover: "https://foreign.example/cover"}]},
  ]) await assert.rejects(api(wrong), /Invalid Bilibili/);

  await assert.rejects(loadBiliOwnerFeed("https://foreign.example/feed", profile, {base, fetchImpl: assert.fail}),
    /same-origin/);
  await assert.rejects(loadBiliOwnerFeed(path, profile, {base, fetchImpl: async () => new Response("<html>")}),
    /unavailable/);
});
