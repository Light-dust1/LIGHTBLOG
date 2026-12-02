(() => {
  // src/legacyRoutes.js
  var fixed = /* @__PURE__ */ new Map([
    ["about", { channel: "profile" }],
    ["bili", { channel: "videos" }],
    ["friends", { channel: "friends" }],
    ["guestbook", { channel: "guestbook" }],
    ["glimmer", { channel: "glimmer" }],
    ["gallery", { channel: "glimmer" }],
    ["moments", { channel: "glimmer" }],
    ["projects", { channel: "projects" }],
    ["blog", { channel: "blog" }],
    ["link", { channel: "blog", view: "links" }],
    ["shuoshuo", { channel: "blog", view: "notes" }],
    ["bangumis", { channel: "blog", view: "bangumi" }],
    ["bangumis/index.html", { channel: "blog", view: "bangumi" }],
    ["blog/gallery", { channel: "blog", view: "gallery" }],
    ["blog/gallery/anime", { channel: "blog", view: "gallery-group" }],
    ["gallery/anime", { channel: "blog", view: "gallery-group" }],
    ["build", { channel: "growth" }],
    ["build/archives", { channel: "growth", view: "archives" }],
    ["build/articles", { channel: "growth", view: "articles" }],
    ["about/projects/opencheck", { channel: "profile", project: "opencheck" }],
    ["showcase/opencheck.html", { channel: "profile", project: "opencheck" }]
  ]);
  var reserved = /* @__PURE__ */ new Set(["channel", "album", "project", "view", "entry"]);
  var builtinAlbums = /* @__PURE__ */ new Set(["tide-portrait", "festival", "atelier", "comet"]);
  var identifier = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;
  var blogSlug = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}\p{Pd}._]*$/u;
  var blogList = { channel: "blog" };
  var archiveLabels = ["year", "month", "day"].map((part) => "content.halo.run/archive-" + part);
  var datedPattern = /^(?:blog\/)?(\d{4})\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])\/([^/]+)(?:\/index\.html)?$/;
  var archiveSuffix = /^(?:\d{4}(?:\/(?:0[1-9]|1[0-2]))?(?:\/page\/[1-9]\d*)?|page\/[1-9]\d*)?$/;
  var paginationSuffix = /^page\/[1-9]\d*$/;
  var growthGallery = /^build\/gallery(?:\/|$)/;
  var patterns = [
    [/^(?:blog\/)?gallery\/anime\/([^/]+)$/, "blogAlbums", { channel: "blog", view: "gallery-group" }],
    [/^gallery\/([^/]+)$/, "albums", { channel: "glimmer" }],
    [/^about\/projects\/([^/]+)$/, "projects", { channel: "profile" }],
    [/^build\/post\/([^/]+)$/, "growth", { channel: "growth", view: "articles" }]
  ];
  var publicLegacyRoutes = {
    fixed: Object.fromEntries(fixed),
    builtInAlbums: [...builtinAlbums],
    reserved: [...reserved],
    identifier: identifier.source,
    blogSlug: blogSlug.source,
    dated: datedPattern.source,
    archiveSuffix: archiveSuffix.source,
    paginationSuffix: paginationSuffix.source,
    growthGallery: growthGallery.source,
    details: patterns.map(([pattern, kind, params]) => ({ pattern: pattern.source, kind, params }))
  };
  function legacyTarget(path) {
    const slug = path.replace(/^\/+|\/+$/g, "");
    if (slug === "app") return { kind: "management" };
    if (fixed.has(slug)) return { params: fixed.get(slug) };
    const dated = datedPattern.exec(slug);
    if (dated && blogSlug.test(dated[4])) {
      return { params: blogList, kind: "blogPost", id: dated[4], date: dated.slice(1, 4) };
    }
    if (slug === "blog/index.html") return { params: blogList };
    if (slug.startsWith("blog/")) {
      const [index, ...segments] = slug.slice(5).replace(/\/index\.html$/, "").split("/");
      const suffix = segments.join("/");
      if (index === "page" && /^[1-9]\d*$/.test(suffix)) {
        return { params: blogList, route: "home", suffix: [index, suffix] };
      }
      if (index === "archives" && archiveSuffix.test(suffix)) {
        return { params: {}, route: index, suffix: segments };
      }
      if ((index === "tags" || index === "categories") && (!suffix || blogSlug.test(segments[0]) && (segments.length === 1 || paginationSuffix.test(segments.slice(1).join("/"))))) {
        return { params: {}, route: index, suffix: segments };
      }
    }
    if (growthGallery.test(slug)) return { params: { channel: "glimmer" } };
    for (const [pattern, kind, params] of patterns) {
      const id = pattern.exec(slug)?.[1];
      if (id && identifier.test(id)) return { params, kind, id };
    }
    return null;
  }

  // console/creation-desk.js
  (() => {
    const name = "theme-lightblog-creation";
    const { defineComponent, h, markRaw, onMounted, ref } = window.Vue;
    const { RouterLink } = window.VueRouter;
    const { IconBookRead } = window.HaloComponents;
    const { utils } = window.HaloUiShared;
    const legacyPages = {
      about: "\u5173\u4E8E\u6211",
      bili: "\u89C6\u9891\u4E0E\u8FFD\u756A",
      friends: "\u53CB\u94FE",
      guestbook: "\u7559\u8A00",
      glimmer: "\u6D6E\u5149\u96C6",
      gallery: "\u76F8\u518C\u65E7\u5165\u53E3",
      moments: "\u788E\u8BED\u65E7\u5165\u53E3",
      projects: "\u5947\u60F3\u9986",
      blog: "\u65E5\u5E38\u535A\u5BA2",
      link: "\u535A\u5BA2\u53CB\u94FE",
      shuoshuo: "\u535A\u5BA2\u8BF4\u8BF4",
      bangumis: "\u535A\u5BA2\u8FFD\u756A",
      "bangumis/index.html": "\u535A\u5BA2\u8FFD\u756A\u65E7\u5165\u53E3",
      "blog/gallery": "\u535A\u5BA2\u76F8\u518C",
      "blog/gallery/anime": "\u535A\u5BA2\u52A8\u6F2B\u76F8\u518C",
      "gallery/anime": "\u52A8\u6F2B\u76F8\u518C\u65E7\u5165\u53E3",
      build: "\u521B\u9020\u7EAA\u4E8B",
      "build/archives": "\u7EAA\u4E8B\u5F52\u6863",
      "build/articles": "\u7EAA\u4E8B\u6587\u7AE0",
      "about/projects/opencheck": "OpenCheck",
      "showcase/opencheck.html": "OpenCheck \u65E7\u5165\u53E3"
    };
    function parseLegacyPaths(value) {
      const entries = /* @__PURE__ */ new Map();
      const invalid = [];
      value.split(/\r?\n/).forEach((line, index) => {
        const input = line.trim();
        if (!input) return;
        try {
          const path = input.split(/[?#]/, 1)[0];
          if (!path.startsWith("/") || /%2f|%5c/i.test(path)) throw new Error();
          const slug = decodeURIComponent(path.slice(1)).replace(/\/$/, "");
          const badSegment = slug.split("/").some((part) => !part || part === "." || part === "..");
          if (badSegment || /[\\%?#\u0000-\u001f\u007f]/u.test(slug) || !legacyTarget(slug)) throw new Error();
          entries.set(slug, Object.hasOwn(legacyPages, slug) ? legacyPages[slug] : `\u65E7\u94FE\u63A5 \xB7 /${slug}`);
        } catch {
          invalid.push(index + 1);
        }
      });
      return { entries: [...entries], invalid };
    }
    function pageName(slug) {
      if (Object.hasOwn(legacyPages, slug)) return "creation-legacy-" + slug.replaceAll(/[/.]/g, "-");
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
            headers: { Accept: "text/html" },
            cache: "no-store",
            redirect: "manual"
          });
          if (response.status !== 404) {
            const exists = response.ok || response.type === "opaqueredirect" || [401, 403, 405, 410].includes(response.status);
            result[exists ? "kept" : "failed"].push(path);
            continue;
          }
          await pages.draftSinglePage({ singlePageRequest: {
            page: {
              apiVersion: "content.halo.run/v1alpha1",
              kind: "SinglePage",
              metadata: { name: pageName(slug) },
              spec: {
                slug,
                title,
                template: "page_legacy_alias.html",
                visible: "PUBLIC",
                publish: true,
                deleted: false,
                allowComment: false,
                priority: 0,
                pinned: false,
                htmlMetas: [],
                excerpt: { autoGenerate: true, raw: "" }
              }
            },
            content: { rawType: "HTML", raw: "<p>\u65E7\u94FE\u63A5\u8DF3\u8F6C</p>", content: "<p>\u65E7\u94FE\u63A5\u8DF3\u8F6C</p>" }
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
      name: "ThemeSetting",
      params: { group },
      query: { theme: name }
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
            h("p", null, `\u5DF2\u63D0\u4EA4\u53D1\u5E03 ${result.created.length} \u4E2A\uFF0C\u4FDD\u7559\u5DF2\u6709 ${result.kept.length} \u4E2A\uFF0C\u5931\u8D25 ${result.failed.length} \u4E2A\u3002`),
            result.kept.length > 0 && h("details", null, [
              h("summary", null, "\u67E5\u770B\u5DF2\u5360\u7528\u7684\u5730\u5740"),
              h("p", { class: "break-words" }, result.kept.join("\u3001"))
            ]),
            result.failed.length > 0 && h("p", { class: "break-words" }, "\u5931\u8D25\u5730\u5740\uFF1A" + result.failed.join("\u3001"))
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
            h("div", { class: "flex flex-wrap gap-4" }, items)
          ]);
        }
        function channel(label, category, canManagePosts, group = "collections") {
          if (!category) return link(label + " \xB7 \u7ED1\u5B9A\u5206\u7C7B", settings(group));
          return h("div", { class: "flex items-center gap-3 rounded-md border px-3 py-2" }, [
            link(label, { name: "Posts", query: { category } }),
            canManagePosts && link("\u65B0\u5EFA" + label, { name: "PostEditor", query: { category } })
          ]);
        }
        function legacyMigration() {
          const paths = parseLegacyPaths(customPaths.value);
          const buttonClass = "rounded border px-3 py-1.5 text-sm font-medium disabled:opacity-50";
          return section("\u65E7\u94FE\u63A5\u8FC1\u79FB", [
            h("div", { class: "w-full space-y-3" }, [
              h("button", {
                type: "button",
                onClick: () => publishLegacy(Object.entries(legacyPages)),
                disabled: !!batch.value,
                class: buttonClass
              }, "\u53D1\u5E03\u65E7\u5165\u53E3"),
              h("label", { class: "block space-y-2 text-sm" }, [
                h("span", null, "\u65E7\u94FE\u63A5\u8DEF\u5F84\uFF08\u6BCF\u884C\u4E00\u6761\uFF09"),
                h("textarea", {
                  class: "block w-full rounded border p-2 font-mono",
                  rows: 4,
                  value: customPaths.value,
                  spellcheck: false,
                  disabled: !!batch.value,
                  placeholder: "/blog/2025/08/28/\u6587\u7AE0\u522B\u540D/\n/blog/categories/\u76F8\u518C/\n/gallery/tide-portrait/",
                  onInput: (event) => {
                    customPaths.value = event.target.value;
                  }
                })
              ]),
              paths.invalid.length > 0 && h(
                "p",
                { class: "break-words text-sm" },
                `\u4EE5\u4E0B\u884C\u672A\u8BC6\u522B\uFF0C\u5C06\u8DF3\u8FC7\uFF1A${paths.invalid.join("\u3001")}`
              ),
              h("button", {
                type: "button",
                onClick: () => publishLegacy(paths.entries),
                disabled: !!batch.value || paths.entries.length === 0,
                class: buttonClass
              }, `\u53D1\u5E03\u8BC6\u522B\u7684\u8DEF\u5F84 (${paths.entries.length})`),
              batch.value && h(
                "p",
                { role: "status", class: "text-sm" },
                `\u6B63\u5728\u68C0\u67E5\u548C\u53D1\u5E03 \xB7 ${batch.value.done} / ${batch.value.total}`
              ),
              legacyResult.value && legacyOutcome(legacyResult.value)
            ])
          ]);
        }
        return () => {
          const data = config.value;
          const can = (permission) => utils.permission.has([permission]);
          const canManagePosts = can("system:posts:manage");
          const resources = [
            ["\u72EC\u7ACB\u9875\u9762", "SinglePages", "system:singlepages:view"],
            ["\u9644\u4EF6\u5E93", "Attachments", "system:attachments:view"],
            ["\u53CB\u94FE\u4E0E\u5BFC\u822A\u83DC\u5355", "Menus", "system:menus:view"],
            ["\u7559\u8A00\u5BA1\u6838", "Comments", "system:comments:view"],
            ["\u7528\u6237\u4E0E\u90AE\u7BB1", "Users", "system:users:view"]
          ].filter(([, , permission]) => can(permission));
          return h("main", { class: "mx-auto grid max-w-5xl gap-4 p-5" }, [
            h("h1", { class: "text-xl font-semibold" }, "\u521B\u4E16\u5185\u5BB9"),
            section("\u9996\u9875\u5916\u89C2", [
              link("\u9996\u5C4F\u4E0E\u6362\u666F", settings("home")),
              link("\u5C55\u5385\u4E0E\u4FE1\u5C01", settings("exhibition")),
              link("\u9996\u9875\u62BD\u53D6\u673A", settings("lottery")),
              link("\u4E2A\u4EBA\u680F\u76EE\u8BBE\u7F6E", settings("collections")),
              h("a", { href: "/?preview-theme=" + name, target: "_blank", rel: "noopener", class: "text-sm underline" }, "\u9884\u89C8\u7F51\u7AD9 \u2197")
            ]),
            failed.value && h("button", { type: "button", onClick: refresh }, "\u680F\u76EE\u8BBE\u7F6E\u8BFB\u53D6\u5931\u8D25\uFF0C\u70B9\u51FB\u91CD\u8BD5"),
            can("system:posts:view") && section("\u6587\u7AE0\u7BA1\u7406", [
              canManagePosts && link("\u65B0\u5EFA\u6587\u7AE0", { name: "PostEditor" }),
              link("\u5168\u90E8\u6587\u7AE0", { name: "Posts" }),
              link("\u8349\u7A3F\u7BB1", { name: "Posts", query: { status: "content.halo.run/published=false" } })
            ]),
            data && can("system:posts:view") && section("\u680F\u76EE\u6587\u7AE0", [
              channel("\u6210\u957F\u8BB0\u5F55", data.exhibition?.growth, canManagePosts, "exhibition"),
              channel("\u9879\u76EE", data.collections?.projects, canManagePosts),
              channel("\u76F8\u518C", data.collections?.albums, canManagePosts),
              channel("\u788E\u8BED", data.collections?.notes, canManagePosts),
              channel("\u89C6\u9891\u4E0E\u8FFD\u756A", data.collections?.videos, canManagePosts)
            ]),
            resources.length > 0 && section("\u9875\u9762\u4E0E\u8D44\u6E90", resources.map(([label, route]) => link(label, { name: route }))),
            can("system:singlepages:manage") && legacyMigration()
          ]);
        };
      }
    });
    window["theme:" + name] = {
      routes: [{
        parentName: "Root",
        route: {
          path: "/creation-content",
          name: "CreationContentDesk",
          component: contentDesk,
          meta: {
            title: "\u521B\u4E16\u5185\u5BB9",
            searchable: true,
            permissions: ["system:themes:view"],
            menu: { name: "\u521B\u4E16\u5185\u5BB9", group: "content", icon: markRaw(IconBookRead), priority: 8 }
          }
        }
      }]
    };
  })();
})();
