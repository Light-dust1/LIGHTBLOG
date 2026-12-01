import assert from "node:assert/strict";
import test from "node:test";
import { httpUrl, loadWallpaperGift, pickWallpaperPosterImage } from "../frontend/src/wallpaperGiftLoader.js";

const base = "https://example.test/";
const fallback = { url: base + "cover.webp" };
const options = {
  endpoint: "/api/pool?album=summer", base, signal: new AbortController().signal, pickFallback: () => fallback,
};

test("API-only draw keeps endpoint parameters and resolves original and preview relative to the response", async t => {
  t.mock.method(globalThis, "fetch", async (url, request) => {
    assert.equal(url.search, "?album=summer&source=api");
    assert.equal(request.credentials, "omit");
    return Response.json({ item: { url: "original.webp", previewUrl: "tiny.webp", author: "A" } });
  });
  const gift = await loadWallpaperGift({ ...options, apiOnly: true });
  assert.equal(gift.url, base + "api/original.webp");
  assert.equal(pickWallpaperPosterImage(gift), base + "api/tiny.webp");
  assert.equal(gift.label, "Photo by A");
});

test("invalid sources and non-JSON responses fall back only for normal wallpaper numbers", async t => {
  const fetch = t.mock.method(globalThis, "fetch", async () => new Response("<html>offline</html>"));
  for (const endpoint of ["", "javascript:alert(1)", "/unavailable"]) {
    assert.deepEqual(await loadWallpaperGift({ ...options, endpoint }), fallback);
    assert.equal((await loadWallpaperGift({ ...options, endpoint, apiOnly: true })).url, "");
  }
  assert.equal(fetch.mock.callCount(), 2);
  assert.equal(httpUrl("data:text/html,test", base), "");
});

test("slow or aborted wallpaper requests release the draw and preserve normal fallback behavior", async t => {
  let aborted = 0;
  t.mock.method(globalThis, "fetch", (_url, {signal}) => new Promise((_resolve,reject) => {
    signal.addEventListener("abort", () => { aborted++; reject(signal.reason); }, { once: true });
  }));
  assert.deepEqual(await loadWallpaperGift({ ...options, timeoutMs: 5 }), fallback);
  const controller = new AbortController();
  const pending = loadWallpaperGift({ ...options, signal: controller.signal, apiOnly: true });
  controller.abort();
  assert.equal((await pending).url, "");
  assert.equal(aborted, 2);
});
