import assert from "node:assert/strict";
import test from "node:test";
import {legacyTarget, missingPageTarget, resolveLegacyRoute} from "../frontend/src/legacyRoutes.js";

const website = "https://blog.example.test";
const data = {home: "/", posts: "/theme/posts", growth: "chronicle", albums: "albums",
  archives: "/timeline", tags: "/topics", categories: "/sections"};

test("missing pages recover public old links relative to the deployed site", () => {
  const home = website + "/site/";
  for (const [path, slug] of [
    ["gallery/retired/", "gallery/retired"],
    ["about/projects/opencheck", "about/projects/opencheck"],
    ["2025/01/02/" + encodeURIComponent("中文旧文章") + "/index.html", "2025/01/02/中文旧文章/index.html"],
    ["blog/tags/example", "blog/tags/example"],
  ]) assert.deepEqual(missingPageTarget(home, home + path + "?view=other#section"), legacyTarget(slug));
  for (const path of ["app", "archives/unknown", "gallery/part%2Fother", "gallery/part%5Cother",
    "gallery/%E4", "gallery/%252F", "gallery//retired"]) assert.equal(missingPageTarget(home, home + path), null);
  assert.equal(missingPageTarget(home, website + "/gallery/retired"), null);
  assert.equal(missingPageTarget(home, "https://outside.example/site/gallery/retired"), null);
});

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

test("the optional owner bookmark opens the same-origin Halo console", async () => {
  const target = legacyTarget("/app/");
  const current = website + "/app?redirect_uri=https%3A%2F%2Foutside.example%2F#drafts";
  assert.equal(await resolveLegacyRoute({ ...data, management: "/console/creation-content" }, target, current,
    {fetchImpl: assert.fail}), website + "/console/creation-content");
  await assert.rejects(resolveLegacyRoute({ ...data, management: "https://outside.example/" }, target, current),
    /Invalid local/);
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

test("dated blog links match both public slug and Halo archive labels", async () => {
  const slug = "御坂美琴——角色随笔";
  const current = website + "/blog/2025/08/28/" + encodeURIComponent(slug) + "/?source=old#正文";
  const target = legacyTarget("blog/2025/08/28/" + slug + "/index.html");
  const item = (day, permalink) => ({spec: {slug}, metadata: {labels: {
    "content.halo.run/archive-year": "2025", "content.halo.run/archive-month": "08", "content.halo.run/archive-day": day,
  }}, status: {permalink}});
  const using = (...items) => ({fetchImpl: async endpoint => {
    assert.equal(endpoint.searchParams.get("fieldSelector"), "spec.slug=" + slug);
    return Response.json({items});
  }});
  assert.deepEqual(target, legacyTarget("/2025/08/28/" + slug + "/"));
  assert.equal(await resolveLegacyRoute(data, target, current, using(item("27", "/other-date"), item("28", "/published"))),
    website + "/published?source=old#" + encodeURIComponent("正文"));
  assert.equal(await resolveLegacyRoute(data, target, current, using(item("27", "/other-date"))),
    website + "/?source=old&channel=blog#" + encodeURIComponent("正文"));
  assert.equal(legacyTarget("blog/2025/13/28/" + slug), null);
  assert.equal(legacyTarget("blog/2025/08/28/invalid,slug"), null);
});

test("imported dated links preserve the source day across server time zones", async () => {
  const slug = "summer";
  const current = website + "/2025/08/28/summer?source=old#sunset";
  const using = {fetchImpl: async () => Response.json({items: [{
    spec: {slug}, metadata: {
      annotations: {"lightblog.run/hexo-legacy-date": "2025-08-28"},
      labels: {"content.halo.run/archive-year": "2025", "content.halo.run/archive-month": "08", "content.halo.run/archive-day": "27"},
    }, status: {permalink: "/archives/summer"},
  }]})};
  assert.equal(await resolveLegacyRoute(data, legacyTarget("2025/08/28/summer"), current, using),
    website + "/archives/summer?source=old#sunset");
  assert.equal(await resolveLegacyRoute(data, legacyTarget("2025/08/27/summer"), current, using),
    website + "/?source=old&channel=blog#sunset");
});

test("prefixed index paths preserve years, terms and pagination after a prefix change", async () => {
  const examples = {
    "blog/index.html": "/?preview-theme=creation&channel=blog",
    "blog/page/2/": "/page/2?preview-theme=creation&channel=blog",
    "blog/archives/": "/timeline?preview-theme=creation",
    "blog/archives/2025/08/page/3/index.html": "/timeline/2025/08/page/3?preview-theme=creation",
    "blog/archives/page/2": "/timeline/page/2?preview-theme=creation",
    "blog/categories/项目/page/2/": "/sections/" + encodeURIComponent("项目") + "/page/2?preview-theme=creation",
    "blog/tags/SQL/": "/topics/SQL?preview-theme=creation",
  };
  for (const [old, expected] of Object.entries(examples)) {
    const current = website + "/" + old + "?preview-theme=creation#content-inner";
    assert.equal(await resolveLegacyRoute(data, legacyTarget(old), current, {fetchImpl: assert.fail}),
      website + expected + "#content-inner");
  }
  assert.equal(legacyTarget("blog/archives/2025page/2"), null);
  assert.equal(legacyTarget("blog/tags/../page/2"), null);
});
