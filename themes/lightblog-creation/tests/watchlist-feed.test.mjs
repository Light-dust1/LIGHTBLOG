import assert from "node:assert/strict";
import test from "node:test";
import { loadWatchlistFeed } from "../frontend/src/watchlist.js";

const base = "https://blog.example.test/?channel=videos";
const path = "/api/v1/bangumi/list";
const item = { id: "s22504", title: " 卫宫家今天的饭 ", watched: 0, total: 13, latestEpisode: 13,
  coverUrl: "/api/v1/acg/image/s22504.jpg", linkUrl: "https://www.bilibili.com/bangumi/play/ss22504" };

test("reference feed preserves row order, episode numbers, and same-origin cover paths", async () => {
  const signal = new AbortController().signal;
  const rows = await loadWatchlistFeed(path, { base, signal, fetchImpl: async (url, options) => {
    assert.equal(url.href, "https://blog.example.test" + path);
    assert.equal(options.headers.Accept, "application/json");
    assert.equal(options.signal, signal);
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    return Response.json({ items: [item, { id: 2, title: "下一个", watched: "3", latestEpisode: "0" }] });
  } });
  assert.deepEqual(rows, [
    { ...item, title: "卫宫家今天的饭", coverUrl: "https://blog.example.test/api/v1/acg/image/s22504.jpg" },
    { id: "2", title: "下一个", watched: 3, latestEpisode: 0, total: "—", coverUrl: "", linkUrl: "" },
  ]);
});

test("empty feeds allow managed fallback and unsafe item URLs do not become links", async () => {
  const load = data => loadWatchlistFeed(path, { base, fetchImpl: async () => Response.json(data) });
  assert.equal(await load({ items: [] }), null);
  assert.equal(await load([]), null);
  const [safe] = await load([{ ...item, coverUrl: "data:text/html,hidden", linkUrl: "javascript:ignored" }]);
  assert.equal(safe.coverUrl, "");
  assert.equal(safe.linkUrl, "");
  await assert.rejects(load({ items: [item, item] }), /Invalid watchlist entry/);
  await assert.rejects(load({ items: [{ id: 1 }] }), /Invalid watchlist entry/);
  await assert.rejects(load({ items: {} }), /Invalid watchlist feed/);
  await assert.rejects(loadWatchlistFeed("https://other.example/list", { base, fetchImpl: assert.fail }), /same-origin/);
});
