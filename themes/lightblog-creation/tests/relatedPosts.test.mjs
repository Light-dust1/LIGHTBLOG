import assert from "node:assert/strict";
import test from "node:test";
import {relatedPosts} from "../templates/assets/butterfly/related-posts.mjs";

test("related articles rank by shared tags before a stable tie, and inspect every tag page", async () => {
  const post = (name, tags) => ({metadata: {name}, spec: {tags}});
  const strong = post("two", ["a", "b"]);
  const current = post("current", ["a", "b"]);
  const singles = Array.from({length: 11}, (_, i) => post(String(i), ["a"]));
  const pages = [];
  const read = async (tag, page) => {
    pages.push([tag, page]);
    if (tag === "b") return {items: [strong, current]};
    return page === 1 ? {items: singles, hasNext: true} : {items: [current, strong]};
  };
  const result = await relatedPosts("current", ["a", "b", "a"], read);
  assert.equal(result.length, 6);
  assert.equal(result[0], strong);
  assert.equal(new Set(result.map(p => p.metadata.name)).size, 6);
  assert.ok(!result.includes(current));
  assert.deepEqual(pages, [["a", 1], ["a", 2], ["b", 1]]);
  assert.deepEqual(await relatedPosts("current", ["b", "a"], read), result);
  assert.deepEqual(await relatedPosts("current", [], read), []);
});
