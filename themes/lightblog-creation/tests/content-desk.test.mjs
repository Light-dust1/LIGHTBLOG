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
  vm.runInNewContext(source, { window });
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
  assert.doesNotMatch(tree, /"name":"Comments"/);
  assert.doesNotMatch(tree, /发布旧入口/);
});

function findButton(node) {
  if (node?.type === "button" && typeof node.children === "string" && node.children.includes("发布旧入口")) return node;
  if (Array.isArray(node?.children)) {
    for (const child of node.children) {
      const button = findButton(child);
      if (button) return button;
    }
  }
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
  assert.deepEqual(["about", "blog", "link", "bili", "build/articles"].filter(slug => created.includes(slug)), []);
  assert.ok(!probed.includes("/about"));
  assert.match(JSON.stringify(render()), /失败地址：\/bili、\/build\/articles/);

  const firstCount = created.length;
  await publish();
  assert.equal(created.length, firstCount + 1);
  assert.equal(created.at(-1), "build/articles");
  assert.match(JSON.stringify(render()), /已提交发布 1 个/);
});
