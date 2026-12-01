import assert from "node:assert/strict";
import test from "node:test";
import { createImageLoader, readCoverPreference } from "../templates/assets/creation-covers.mjs";

const choices = [{ id: "1" }, { id: "2" }, { id: "3" }, { id: "4" }];

test("restores a valid selection and falls back to the default for an unknown selection", () => {
  assert.equal(readCoverPreference({ getItem: () => "3" }, choices), choices[2]);
  assert.equal(readCoverPreference({ getItem: () => "missing" }, choices), choices[0]);
  assert.equal(readCoverPreference(undefined, choices), choices[0]);
});

test("uses the default when the browser blocks storage", () => {
  const storage = { getItem() { throw new Error("blocked"); } };
  assert.equal(readCoverPreference(storage, choices), choices[0]);
});

test("does not resolve a cover before its pixels are available", async () => {
  let finishDecoding;
  let image;
  class DeferredImage {
    constructor() { image = this; }
    decode() { return new Promise((resolve) => { finishDecoding = resolve; }); }
  }

  const load = createImageLoader(DeferredImage);
  const pending = load("/cover.webp");
  let loaded = false;
  pending.then(() => { loaded = true; });
  assert.equal(load("/cover.webp"), pending);
  image.naturalWidth = 1920;
  const loadEvent = image.onload();
  await Promise.resolve();
  assert.equal(loaded, false);
  finishDecoding();
  await loadEvent;
  assert.equal(await pending, image);
});

test("evicts a failed load so the visitor can retry the same cover", async () => {
  let image;
  class RetriableImage {
    constructor() { image = this; }
    decode() { return Promise.reject(new Error("already loaded")); }
  }

  const load = createImageLoader(RetriableImage);
  const failed = load("/cover.webp");
  image.onerror();
  await assert.rejects(failed, /could not be loaded/);

  const retry = load("/cover.webp");
  assert.notEqual(retry, failed);
  image.naturalWidth = 540;
  await image.onload();
  assert.equal(await retry, image);
});
