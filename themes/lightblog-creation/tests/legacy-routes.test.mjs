import assert from "node:assert/strict";
import test from "node:test";
import {legacyTarget, resolveLegacyRoute} from "../frontend/src/legacyRoutes.js";

const website = "https://blog.example.test";
const data = {home: "/", posts: "/theme/posts", growth: "chronicle", albums: "albums"};

test("old listing paths keep preview and fragment while replacing stale page selectors", async () => {
  const current = website + "/build/articles/?preview-theme=creation&album=other&view=post&tag=a&tag=b#first";
  const next = await resolveLegacyRoute(data, legacyTarget("build/articles/"), current, {fetchImpl: assert.fail});
  assert.equal(next, website + "/?preview-theme=creation&tag=a&tag=b&channel=growth&view=articles#first");
  assert.deepEqual(legacyTarget("/build/gallery/archive"), {params: {channel: "glimmer"}});
  assert.deepEqual(legacyTarget("/link/"), {params: {channel: "blog", view: "links"}});
  assert.deepEqual(legacyTarget("/shuoshuo/"), {params: {channel: "blog", view: "notes"}});
  assert.deepEqual(legacyTarget("/bangumis/index.html"), {params: {channel: "blog", view: "bangumi"}});
  assert.deepEqual(legacyTarget("/gallery/anime/"), {params: {channel: "blog", view: "gallery-group"}});
  assert.equal(legacyTarget("/users"), null);
  assert.equal(legacyTarget("/build/post/a,b"), null);
});

test("old chronicle slugs resolve to the published resource name within the configured category", async () => {
  const current = website + "/build/post/first-record?source=old";
  const resolved = await resolveLegacyRoute(data, legacyTarget("build/post/first-record"), current, {
    fetchImpl: async (endpoint, options) => {
      assert.equal(endpoint.searchParams.get("fieldSelector"), "spec.slug=first-record");
      assert.equal(options.credentials, "omit");
      assert.equal(options.redirect, "error");
      return Response.json({items: [
        {metadata: {name: "wrong-category"}, spec: {slug: "first-record", categories: ["blog"]}},
        {metadata: {name: "native-id"}, spec: {slug: "first-record", categories: ["chronicle"]}},
      ]});
    },
  });
  assert.equal(resolved, website + "/?source=old&channel=growth&view=post&entry=native-id");
});

test("albums can resolve published Halo links and do not permit cross-site destinations", async () => {
  const current = website + "/gallery/example?preview-theme=creation";
  const target = legacyTarget("gallery/example");
  const using = permalink => ({fetchImpl: async () => Response.json({items: [
    {spec: {slug: "example", categories: ["albums"]}, status: {permalink}},
  ]})});
  assert.equal(await resolveLegacyRoute(data, target, current, using("/archives/example")),
    website + "/archives/example?preview-theme=creation");
  assert.equal(await resolveLegacyRoute(data, target, current, using("/gallery/example")),
    website + "/?preview-theme=creation&channel=glimmer");
  await assert.rejects(resolveLegacyRoute(data, target, current, using("https://outside.example/")), /Invalid local/);
  assert.equal(await resolveLegacyRoute(data, target, current, {fetchImpl: async () => Response.json({items: []})}),
    website + "/?preview-theme=creation&channel=glimmer");
});
