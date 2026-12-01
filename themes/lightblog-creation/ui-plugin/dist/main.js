(() => {
  const name = "theme-lightblog-creation";
  const { defineComponent, h, markRaw, onMounted, ref } = window.Vue;
  const { RouterLink } = window.VueRouter;
  const { IconBookRead } = window.HaloComponents;
  const { utils } = window.HaloUiShared;

  const settings = (group) => ({
    name: "ThemeSetting", params: { group }, query: { theme: name },
  });

  const contentDesk = defineComponent({
    name: "CreationContentDesk",
    setup() {
      const config = ref(null);
      const failed = ref(false);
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

      function channel(label, category, group = "collections") {
        if (!category) return link(label + " · 绑定分类", settings(group));
        return link(label, { name: "Posts", query: { category } });
      }

      return () => {
        const data = config.value;
        const can = (permission) => utils.permission.has([permission]);
        const resources = [
          ["独立页面", "SinglePages", "system:singlepages:view"],
          ["附件库", "Attachments", "system:attachments:view"],
          ["友链与导航菜单", "Menus", "system:menus:view"],
          ["留言审核", "Comments", "system:comments:view"],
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
          data && can("system:posts:view") && section("栏目文章", [
            link("全部文章", { name: "Posts" }),
            channel("成长记录", data.exhibition?.growth, "exhibition"),
            channel("项目", data.collections?.projects),
            channel("相册", data.collections?.albums),
            channel("碎语", data.collections?.notes),
            channel("视频与追番", data.collections?.videos),
          ]),
          resources.length > 0 && section("页面与资源", resources.map(([label, route]) => link(label, { name: route }))),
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
