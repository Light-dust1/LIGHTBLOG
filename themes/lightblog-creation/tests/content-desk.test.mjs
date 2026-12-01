import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";

const source = await readFile(new URL("../ui-plugin/dist/main.js", import.meta.url), "utf8");

test("desk uses saved categories and respects content permissions", async () => {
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
    HaloUiShared: { utils: { permission: { has: ([permission]) => permission === "system:posts:view" } } },
    HaloApiClient: { consoleApiClient: { theme: { theme: { fetchThemeJsonConfig: async () => ({
      data: { exhibition: { growth: "changelog" }, collections: { albums: "albums" } },
    }) } } } },
  };
  vm.runInNewContext(source, { window });
  const route = window["theme:theme-lightblog-creation"].routes[0].route;
  assert.equal(route.path, "/creation-content");
  const render = route.component.setup();
  await mounted();
  const tree = JSON.stringify(render());
  assert.match(tree, /"category":"changelog"/);
  assert.match(tree, /"category":"albums"/);
  assert.doesNotMatch(tree, /"name":"Comments"/);
});
