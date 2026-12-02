import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { legacyTarget } from "../frontend/src/legacyRoutes.js";

const source = await readFile(new URL("../ui-plugin/dist/main.js", import.meta.url), "utf8");

function makeDesk({ permissions, singlePage, fetch }) {
  let mounted;
  const window = {
    Vue: {
      defineComponent: (options) => options,
      markRaw: (item) => item,
      ref: (value) => ({ value }),
      onMounted: (fn) => { mounted = fn; },
      h: (type, props, children) => ({ type, props, children }),
    },
    VueRouter: { RouterLink: "router-link" },
    HaloComponents: { IconBookRead: {} },
    fetch,
    HaloUiShared: { utils: { permission: { has: ([permission]) => permissions.includes(permission) } } },
    HaloApiClient: { consoleApiClient: {
      theme: { theme: { fetchThemeJsonConfig: async () => ({
        data: { exhibition: { growth: "changelog" }, collections: { albums: "albums" } },
      }) } },
      content: { singlePage },
    } },
  };
  vm.runInNewContext(source, { window, TextEncoder });
  const route = window["theme:theme-lightblog-creation"].routes[0].route;
  assert.equal(route.path, "/creation-content");
  const render = route.component.setup();
  return { render, mounted };
}

test("desk uses saved categories and respects content permissions", async () => {
  const { render, mounted } = makeDesk({ permissions: ["system:posts:view", "system:singlepages:view"] });
  await mounted();
  const tree = JSON.stringify(render());
  assert.match(tree, /"category":"changelog"/);
  assert.match(tree, /"category":"albums"/);
  assert.match(tree, /"status":"content\.halo\.run\/published=false"/);
  assert.doesNotMatch(tree, /"name":"PostEditor"/);
  assert.doesNotMatch(tree, /"name":"Users"/);
  assert.doesNotMatch(tree, /"name":"Comments"/);
  assert.doesNotMatch(tree, /发布旧入口/);
});

test("writers can open the native editor with the selected column category", async () => {
  const { render, mounted } = makeDesk({
    permissions: ["system:posts:view", "system:posts:manage", "system:users:view"],
  });
  await mounted();
  const tree = JSON.stringify(render());
  assert.match(tree, /"name":"PostEditor","query":\{"category":"albums"\}/);
  assert.match(tree, /"name":"PostEditor","query":\{"category":"changelog"\}/);
  assert.match(tree, /"name":"Users"/);
});

function findNode(node, predicate) {
  if (predicate(node)) return node;
  if (Array.isArray(node?.children)) {
    for (const child of node.children) {
      const match = findNode(child, predicate);
      if (match) return match;
    }
  }
}

function findButton(node, text = "发布旧入口") {
  return findNode(node, item => item?.type === "button" && typeof item.children === "string" && item.children.includes(text));
}

test("publishes missing recognized routes and can retry without modifying existing pages", async () => {
  const slugs = new Set(["about"]);
  const created = [];
  const probed = [];
  let failedOnce = false;
  const { render } = makeDesk({
    permissions: ["system:singlepages:manage"],
    singlePage: {
      async listSinglePages({ fieldSelector: [selector] }) {
        const slug = selector.slice("spec.slug=".length);
        assert.ok(legacyTarget(slug), slug);
        return { data: { items: slugs.has(slug) ? [{}] : [] } };
      },
      async draftSinglePage({ singlePageRequest: { page } }) {
        const { slug, template, visible, publish, allowComment } = page.spec;
        assert.equal(template, "page_legacy_alias.html");
        assert.equal(visible, "PUBLIC");
        assert.equal(publish, true);
        assert.equal(allowComment, false);
        assert.equal(slugs.has(slug), false);
        if (slug === "build/articles" && !failedOnce) {
          failedOnce = true;
          throw new Error("Temporary write failure");
        }
        created.push(slug);
        slugs.add(slug);
      },
    },
    async fetch(path, { redirect }) {
      assert.equal(redirect, "manual");
      probed.push(path);
      if (path === "/blog") return { status: 200, ok: true };
      if (path === "/link") return { status: 0, type: "opaqueredirect" };
      if (path === "/bili") return { status: 503 };
      return { status: 404 };
    },
  });
  const publish = findButton(render()).props.onClick;
  const pending = publish();
  assert.equal(findButton(render()).props.disabled, true);
  await publish();
  await pending;
  assert.ok(created.includes("gallery") && created.includes("projects"));
  assert.ok(!created.includes("app") && !probed.includes("/app"));
  assert.deepEqual(["about", "blog", "link", "bili", "build/articles"].filter(slug => created.includes(slug)), []);
  assert.ok(!probed.includes("/about"));
  assert.match(JSON.stringify(render()), /失败地址：\/bili、\/build\/articles/);

  const firstCount = created.length;
  await publish();
  assert.equal(created.length, firstCount + 1);
  assert.equal(created.at(-1), "build/articles");
  assert.match(JSON.stringify(render()), /已提交发布 1 个/);
});

test("bulk input publishes decoded historical paths without duplicates or external requests", async () => {
  const stored = new Map();
  const requested = [];
  const { render } = makeDesk({
    permissions: ["system:singlepages:manage"],
    singlePage: {
      async listSinglePages({ fieldSelector: [selector] }) {
        return { data: { items: stored.has(selector.slice("spec.slug=".length)) ? [{}] : [] } };
      },
      async draftSinglePage({ singlePageRequest: { page } }) {
        assert.match(page.metadata.name, /^creation-legacy-path-[0-9a-f]{16}$/);
        stored.set(page.spec.slug, page.metadata.name);
      },
    },
    async fetch(path) {
      requested.push(path);
      return { status: 404 };
    },
  });
  assert.equal(findButton(render(), "发布识别的路径").props.disabled, true);
  const field = findNode(render(), node => node?.type === "textarea");
  const title = encodeURIComponent("御坂美琴");
  field.props.onInput({ target: { value: [
    "/blog/2025/08/28/御坂美琴/?from=old#section",
    `/blog/2025/08/28/${title}`,
    "/gallery/tide-portrait/",
    "/blog/categories/相册/page/2/",
    "https://example.invalid/gallery/tide-portrait",
    "//example.invalid/gallery/tide-portrait",
    "/build/gallery/a/%2e%2e/main",
    "/build/gallery/%2fadmin",
    "/build/gallery/%00admin",
    "/blog/%E0%A4%A",
    "/unrelated",
  ].join("\r\n") } });

  assert.match(JSON.stringify(render()), /以下行未识别，将跳过：5、6、7、8、9、10、11/);
  const publish = findButton(render(), "发布识别的路径 (3)").props.onClick;
  await publish();
  assert.deepEqual(requested, [
    `/blog/2025/08/28/${title}`, "/gallery/tide-portrait", `/blog/categories/${encodeURIComponent("相册")}/page/2`,
  ]);
  assert.equal(new Set(stored.values()).size, 3);
  await publish();
  assert.equal(requested.length, 3);
  assert.match(JSON.stringify(render()), /已提交发布 0 个，保留已有 3 个，失败 0 个/);
});
