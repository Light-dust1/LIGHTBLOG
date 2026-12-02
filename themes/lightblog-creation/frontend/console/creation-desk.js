import { legacyTarget } from "../src/legacyRoutes.js";

(() => {
  const name = "theme-lightblog-creation";
  const { defineComponent, h, markRaw, onMounted, ref } = window.Vue;
  const { RouterLink } = window.VueRouter;
  const { IconBookRead } = window.HaloComponents;
  const { utils } = window.HaloUiShared;

  const legacyPages = {
    about: "关于我", bili: "视频与追番", friends: "友链", guestbook: "留言",
    glimmer: "浮光集", gallery: "相册旧入口", moments: "碎语旧入口", projects: "奇想馆",
    blog: "日常博客", link: "博客友链", shuoshuo: "博客说说", bangumis: "博客追番",
    "bangumis/index.html": "博客追番旧入口", "blog/gallery": "博客相册",
    "blog/gallery/anime": "博客动漫相册", "gallery/anime": "动漫相册旧入口",
    build: "创造纪事", "build/archives": "纪事归档", "build/articles": "纪事文章",
    "about/projects/opencheck": "OpenCheck", "showcase/opencheck.html": "OpenCheck 旧入口",
  };

  function parseLegacyPaths(value) {
    const entries = new Map();
    const invalid = [];
    value.split(/\r?\n/).forEach((line, index) => {
      const input = line.trim();
      if (!input) return;
      try {
        const path = input.split(/[?#]/, 1)[0];
        if (!path.startsWith("/") || /%2f|%5c/i.test(path)) throw new Error();
        const slug = decodeURIComponent(path.slice(1)).replace(/\/$/, "");
        const badSegment = slug.split("/").some(part => !part || part === "." || part === "..");
        if (badSegment || /[\\%?#\u0000-\u001f\u007f]/u.test(slug) || !legacyTarget(slug)) throw new Error();
        entries.set(slug, Object.hasOwn(legacyPages, slug) ? legacyPages[slug] : `旧链接 · /${slug}`);
      } catch {
        invalid.push(index + 1);
      }
    });
    return { entries: [...entries], invalid };
  }

  function pageName(slug) {
    if (Object.hasOwn(legacyPages, slug)) return "creation-legacy-" + slug.replaceAll(/[/.]/g, "-");
    // FNV-1a supplies a deterministic name for Unicode paths and repeat or concurrent imports.
    let hash = 0xcbf29ce484222325n;
    for (const byte of new TextEncoder().encode(slug)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
    return "creation-legacy-path-" + hash.toString(16).padStart(16, "0");
  }

  async function publishLegacyPages(entries, progress) {
    const pages = window.HaloApiClient.consoleApiClient.content.singlePage;
    const result = { created: [], kept: [], failed: [] };
    for (const [slug, title] of entries) {
      const path = "/" + slug;
      try {
        const { data } = await pages.listSinglePages({ fieldSelector: ["spec.slug=" + slug], size: 1 });
        if (data.items.length > 0) {
          result.kept.push(path);
          continue;
        }
        const requestPath = "/" + slug.split("/").map(encodeURIComponent).join("/");
        const response = await window.fetch(requestPath, {
          headers: { Accept: "text/html" }, cache: "no-store", redirect: "manual",
        });
        if (response.status !== 404) {
          const exists = response.ok || response.type === "opaqueredirect" || [401, 403, 405, 410].includes(response.status);
          result[exists ? "kept" : "failed"].push(path);
          continue;
        }
        await pages.draftSinglePage({ singlePageRequest: {
          page: {
            apiVersion: "content.halo.run/v1alpha1", kind: "SinglePage",
            metadata: { name: pageName(slug) },
            spec: {
              slug, title, template: "page_legacy_alias.html", visible: "PUBLIC",
              publish: true, deleted: false, allowComment: false,
              priority: 0, pinned: false, htmlMetas: [], excerpt: { autoGenerate: true, raw: "" },
            },
          },
          content: { rawType: "HTML", raw: "<p>旧链接跳转</p>", content: "<p>旧链接跳转</p>" },
        } });
        result.created.push(path);
      } catch {
        result.failed.push(path);
      } finally {
        progress();
      }
    }
    return result;
  }

  const settings = (group) => ({
    name: "ThemeSetting", params: { group }, query: { theme: name },
  });

  const contentDesk = defineComponent({
    name: "CreationContentDesk",
    setup() {
      const config = ref(null);
      const failed = ref(false);
      const batch = ref(null);
      const legacyResult = ref(null);
      const customPaths = ref("");

      async function publishLegacy(entries) {
        if (batch.value || entries.length === 0) return;
        batch.value = { total: entries.length, done: 0 };
        legacyResult.value = null;
        try {
          legacyResult.value = await publishLegacyPages(entries, () => batch.value.done++);
        } finally {
          batch.value = null;
        }
      }

      function legacyOutcome(result) {
        return h("div", { class: "space-y-2 text-sm", role: "status" }, [
          h("p", null, `已提交发布 ${result.created.length} 个，保留已有 ${result.kept.length} 个，失败 ${result.failed.length} 个。`),
          result.kept.length > 0 && h("details", null, [
            h("summary", null, "查看已占用的地址"), h("p", { class: "break-words" }, result.kept.join("、")),
          ]),
          result.failed.length > 0 && h("p", { class: "break-words" }, "失败地址：" + result.failed.join("、")),
        ]);
      }

      async function refresh() {
        failed.value = false;
        try {
          const { data } = await window.HaloApiClient.consoleApiClient.theme.theme.fetchThemeJsonConfig({ name });
          config.value = data;
        } catch {
          failed.value = true;
        }
      }
      onMounted(refresh);

      function link(label, to) {
        return h(RouterLink, { to, class: "text-sm text-primary underline underline-offset-4" }, () => label);
      }

      function section(title, items) {
        return h("section", { class: "rounded-lg border bg-white p-5" }, [
          h("h2", { class: "mb-4 text-base font-semibold" }, title),
          h("div", { class: "flex flex-wrap gap-4" }, items),
        ]);
      }

      function channel(label, category, canManagePosts, group = "collections") {
        if (!category) return link(label + " · 绑定分类", settings(group));
        return h("div", { class: "flex items-center gap-3 rounded-md border px-3 py-2" }, [
          link(label, { name: "Posts", query: { category } }),
          canManagePosts && link("新建" + label, { name: "PostEditor", query: { category } }),
        ]);
      }

      function legacyMigration() {
        const paths = parseLegacyPaths(customPaths.value);
        const buttonClass = "rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50";
        return section("旧链接迁移", [
          h("div", { class: "w-full space-y-3" }, [
            h("button", {
              type: "button", onClick: () => publishLegacy(Object.entries(legacyPages)),
              disabled: !!batch.value, class: buttonClass,
            }, "发布旧入口"),
            h("label", { class: "block space-y-2 text-sm" }, [
              h("span", null, "旧链接路径（每行一条）"),
              h("textarea", {
                class: "block w-full rounded border p-2 font-mono", rows: 4,
                value: customPaths.value, spellcheck: false, disabled: !!batch.value,
                placeholder: "/blog/2025/08/28/文章别名/\n/blog/categories/相册/\n/gallery/tide-portrait/",
                onInput: (event) => { customPaths.value = event.target.value; },
              }),
            ]),
            paths.invalid.length > 0 && h("p", { class: "break-words text-sm" },
              `以下行未识别，将跳过：${paths.invalid.join("、")}`),
            h("button", {
              type: "button", onClick: () => publishLegacy(paths.entries),
              disabled: !!batch.value || paths.entries.length === 0, class: buttonClass,
            }, `发布识别的路径 (${paths.entries.length})`),
            batch.value && h("p", { role: "status", class: "text-sm" },
              `正在检查和发布 · ${batch.value.done} / ${batch.value.total}`),
            legacyResult.value && legacyOutcome(legacyResult.value),
          ]),
        ]);
      }

      return () => {
        const data = config.value;
        const can = (permission) => utils.permission.has([permission]);
        const canManagePosts = can("system:posts:manage");
        const resources = [
          ["独立页面", "SinglePages", "system:singlepages:view"],
          ["附件库", "Attachments", "system:attachments:view"],
          ["友链与导航菜单", "Menus", "system:menus:view"],
          ["留言审核", "Comments", "system:comments:view"],
          ["用户与邮箱", "Users", "system:users:view"],
        ].filter(([, , permission]) => can(permission));

        return h("main", { class: "mx-auto grid max-w-5xl gap-4 p-5" }, [
          h("h1", { class: "text-xl font-semibold" }, "创世内容"),
          section("首页外观", [
            link("首屏与换景", settings("home")),
            link("展厅与信封", settings("exhibition")),
            link("首页抽取机", settings("lottery")),
            link("个人栏目设置", settings("collections")),
            h("a", { href: "/?preview-theme=" + name, target: "_blank", rel: "noopener", class: "text-sm underline" }, "预览网站 ↗"),
          ]),
          failed.value && h("button", { type: "button", onClick: refresh }, "栏目设置读取失败，点击重试"),
          can("system:posts:view") && section("文章管理", [
            canManagePosts && link("新建文章", { name: "PostEditor" }),
            link("全部文章", { name: "Posts" }),
            link("草稿箱", { name: "Posts", query: { status: "content.halo.run/published=false" } }),
          ]),
          data && can("system:posts:view") && section("栏目文章", [
            channel("成长记录", data.exhibition?.growth, canManagePosts, "exhibition"),
            channel("项目", data.collections?.projects, canManagePosts),
            channel("相册", data.collections?.albums, canManagePosts),
            channel("碎语", data.collections?.notes, canManagePosts),
            channel("视频与追番", data.collections?.videos, canManagePosts),
          ]),
          resources.length > 0 && section("页面与资源", resources.map(([label, route]) => link(label, { name: route }))),
          can("system:singlepages:manage") && legacyMigration(),
        ]);
      };
    },
  });

  window["theme:" + name] = {
    routes: [{
      parentName: "Root",
      route: {
        path: "/creation-content",
        name: "CreationContentDesk",
        component: contentDesk,
        meta: {
          title: "创世内容",
          searchable: true,
          permissions: ["system:themes:view"],
          menu: { name: "创世内容", group: "content", icon: markRaw(IconBookRead), priority: 8 },
        },
      },
    }],
  };
})();
