import assert from "node:assert/strict";
import test from "node:test";
import {haloSearch, postHit} from "../frontend/src/haloPostSearch.js";

const origin = "https://example.org";
const doc = {type: "post.content.halo.run", permalink: "/posts/a?lang=zh#top", id: "a", title: "A"};
const identity = value => value;

test("search links preserve the current preview and reject cross-site and non-article records", () => {
  for (const permalink of ["//example.net/a", "data:text/plain,example", "https://["]) {
    assert.equal(postHit({...doc, permalink}, origin, "", identity), null);
  }
  assert.equal(postHit({...doc, type: "page"}, origin, "", identity), null);
  const hit = postHit(doc, origin, "preview", identity);
  assert.equal(hit.url, origin + "/posts/a?lang=zh&preview-theme=preview#top");
});

test("snippets escape stored markup and keep server-provided highlight boundaries", () => {
  const title = postHit({...doc, title: "a <img> & \uE000b\uE001"}, origin, "", identity);
  assert.equal(title.type, "lvl1");
  assert.equal(title._snippetResult.hierarchy.lvl1.value, "a &lt;img&gt; &amp; <mark>b</mark>");
  const hit = postHit({...doc, content: "a".repeat(210) + "\uE000b\uE001 <svg>"}, origin, "", identity);
  assert.equal(hit.type, "content");
  assert.match(hit._snippetResult.content.value, /^…a{36}<mark>b<\/mark> &lt;svg&gt;$/);
});

test("blank searches skip transport, real searches use anonymous public article queries", async t => {
  const stub = t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url, "/search");
    const data = JSON.parse(options.body);
    assert.equal(data.keyword, "word");
    assert.equal(data.limit, 10);
    assert.deepEqual(data.includeTypes, [doc.type]);
    assert.equal(options.credentials, "omit");
    return Response.json({total: 1, hits: [doc]});
  });
  const search = haloSearch("/search", origin, "", identity);
  const requests = [" ", " word "].map(query => ({query, hitsPerPage: 10, indexName: "posts"}));
  const {results} = await search({requests});
  assert.equal(stub.mock.callCount(), 1);
  assert.deepEqual(results[0], {index: "posts", hits: [], nbHits: 0});
  assert.equal(results[1].hits[0].objectID, doc.id);
  assert.equal(results[1].nbHits, 1);
});

test("HTTP and network failures trigger the DocSearch connection error state", async t => {
  const stub = t.mock.method(globalThis, "fetch", async () => new Response(null, {status: 503}));
  const search = haloSearch("/search", origin, "", identity);
  const request = {requests: [{indexName: "posts", query: "halo"}]};
  await assert.rejects(search(request), {name: "RetryError"});
  stub.mock.mockImplementation(async () => { throw new TypeError("network offline"); });
  await assert.rejects(search(request), {name: "RetryError"});
});
