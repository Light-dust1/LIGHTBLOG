import assert from "node:assert/strict";
import test from "node:test";
import {additionalCounts, readAdditionalStats} from "../templates/assets/butterfly/site-stats.js";

test("formats valid counts without replacing an unavailable metric with zero", () => {
  assert.deepEqual(additionalCounts({wordCount: 78912, uniqueVisitors: 0}), {words: "78.9k", visitors: "0"});
  assert.deepEqual(additionalCounts({wordCount: -1, uniqueVisitors: "3"}), {words: "—", visitors: "—"});
  assert.deepEqual(additionalCounts({wordCount: 110}), {words: "110", visitors: "—"});
});

test("optional statistics only use a public JSON request on the current origin", async () => {
  const base = "https://example.test/?channel=blog";
  const result = await readAdditionalStats("/stats.json", {base, fetchImpl: async (url, options) => {
    assert.equal(url.href, "https://example.test/stats.json");
    assert.equal(options.credentials, "omit");
    assert.equal(options.redirect, "error");
    return Response.json({wordCount: 700, uniqueVisitors: 9});
  }});
  assert.deepEqual(result, {words: "700", visitors: "9"});
  await assert.rejects(readAdditionalStats("https://other.test/stats", {base, fetchImpl: assert.fail}), /same-origin/);
  await assert.rejects(readAdditionalStats("/stats", {base, fetchImpl: async () => new Response("<html>")}), /unavailable/);
});
