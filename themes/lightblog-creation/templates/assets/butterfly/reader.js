/* Adapt Halo editor markup to the input expected by the Butterfly article runtime. */
(() => {
  const article = document.getElementById("article-container");
  const isPost = Boolean(document.getElementById("post"));
  const friendCard = article?.querySelector(".flink-desc [data-blog-friend-card]");
  if (friendCard) {
    const reader = new URL(document.currentScript.src);
    const formatter = new URL("../friend-card.mjs", reader);
    formatter.search = reader.search;
    import(formatter.href)
      .then(({formatFriendCard}) => formatFriendCard(friendCard, document.baseURI))
      .catch(() => {}); // The published field text remains visible if the formatter cannot load.
  }
  for (const details of article?.querySelectorAll("details") || []) {
    const content = details.querySelector(':scope > [data-type="detailsContent"]');
    const summary = details.querySelector(":scope > summary");
    if (!content || !summary) continue;
    details.classList.add("toggle");
    summary.classList.add("toggle-button");
    content.classList.add("toggle-content");
  }
  for (const caption of article?.querySelectorAll('figure[data-content-type="image"] > figcaption') || []) {
    caption.classList.add("img-alt", "text-center");
  }
  if (typeof window.carouselinit === "function") {
    for (const carousel of article?.querySelectorAll(".carousel[id]") || []) {
      const { id } = carousel;
      const drag = document.getElementById(id + "-drag-container");
      const spin = document.getElementById(id + "-spin-container");
      const ground = document.getElementById(id + "-carousel-ground");
      if (document.getElementById(id) === carousel && carousel.contains(drag) &&
          drag.contains(spin) && drag.contains(ground) && spin.querySelector("img,video") &&
          !spin.style.animationName) {
        window.carouselinit(id);
      }
    }
  }
  const card = document.getElementById("card-toc");
  const headings = article?.querySelectorAll("h1,h2,h3,h4,h5,h6") || [];
  if (headings.length && card) {
    const stack = [{ level: 0, list: card.querySelector("ol.toc") }];
    const firstLevel = Number(headings[0].tagName.slice(1));
    const numbers = Array(6).fill(0);
    const oldIds = new Set([...document.querySelectorAll("[id]")].map(element => element.id));
    const olderAnchors = new Map();
    let emptySlugUsed = false;
    for (const heading of headings) {
      const text = [...heading.childNodes].map(child => child.nodeName === "A" &&
        /^\s*[^a-zA-Z0-9]\s*$/.test(child.textContent) ? "" : child.textContent).join("") || heading.textContent;
      const level = Number(heading.tagName.slice(1));
      if (!heading.hasAttribute("id") || (heading.id && document.getElementById(heading.id) !== heading)) {
        const oldBase = heading.textContent.trim().replace(/\s+/g, "-") || "section";
        let oldId = oldBase;
        let oldSuffix = 1;
        while (oldIds.has(oldId)) oldId = oldBase + "-" + oldSuffix++;
        oldIds.add(oldId);
        olderAnchors.set(oldId, heading);

        const base = butterflyHeadingSlug(heading.textContent.trim());
        let id = base;
        let suffix = 1;
        while (id ? document.getElementById(id) : emptySlugUsed) id = base + "-" + suffix++;
        if (!id) emptySlugUsed = true;
        heading.id = id;
      }
      const href = "#" + encodeURIComponent(heading.id);
      if (!heading.querySelector(":scope > a.headerlink")) {
        const permalink = document.createElement("a");
        permalink.className = "headerlink";
        permalink.href = href;
        permalink.title = text;
        heading.prepend(permalink);
      }
      while (stack.at(-1).level >= level) stack.pop();
      const parent = stack.at(-1);
      if (!parent.list) {
        parent.list = document.createElement("ol");
        parent.list.className = "toc-child";
        parent.item.append(parent.list);
      }
      const item = document.createElement("li");
      item.className = "toc-item toc-level-" + level;
      const link = document.createElement("a");
      link.className = "toc-link";
      if (heading.id) link.href = href;
      numbers.fill(0, level);
      if (heading.dataset.tocUnnumbered !== "true") {
        numbers[level - 1]++;
        const number = document.createElement("span");
        number.className = "toc-number";
        number.textContent = numbers.slice(firstLevel - 1, level).map(value => value + ".").join("");
        link.append(number, " ");
      }
      const label = document.createElement("span");
      label.className = "toc-text";
      label.textContent = text;
      link.append(label);
      item.append(link);
      parent.list.append(item);
      stack.push({ level, item });
    }
    card.hidden = false;
    document.getElementById("mobile-toc-button").hidden = false;
    if (olderAnchors.size) {
      const followOlderAnchor = () => {
        let id;
        try {
          id = decodeURIComponent(location.hash.slice(1));
        } catch {
          return;
        }
        if (!document.getElementById(id)) olderAnchors.get(id)?.scrollIntoView();
      };
      window.addEventListener("load", followOlderAnchor, { once: true });
      window.addEventListener("hashchange", followOlderAnchor);
    }
  }

  const codeBlocks = [...(article?.querySelectorAll("pre > code:only-child") || [])]
    .filter(code => !code.hasAttribute("data-blog-friend-sample") && !code.closest("figure.highlight"))
    .map(code => ({ code, text: code.textContent }));
  if (codeBlocks.length) {
    const formatter = new URL("../blog-code.js", document.currentScript.src);
    window.blogCodeReady = import(formatter.href)
      .then(({ formatCodeBlocks }) => formatCodeBlocks(codeBlocks))
      .catch(() => undefined);
  }

  window.GLOBAL_CONFIG = {
    root: "/",
    translate: { defaultEncoding: 1, translateDelay: 0, msgToTraditionalChinese: "繁", msgToSimplifiedChinese: "简" },
    highlight: { plugin: "highlight.js", highlightCopy: true, highlightLang: true },
    copy: { success: "复制成功", error: "复制错误", noSupport: "浏览器不支持" },
    relativeDate: { homepage: false, post: false },
    runtime: "天",
    dateSuffix: { just: "刚刚", min: "分钟前", hour: "小时前", day: "天前", month: "个月前" },
    lightbox: "medium_zoom",
    percent: { toc: true, rightside: true },
    infinitegrid: { js: new URL("infinitegrid/dist/infinitegrid.min.js", document.currentScript.src).href, buttonText: "加载更多" },
    Snackbar: {
      chs_to_cht: "已切换为繁体中文", cht_to_chs: "已切换为简体中文",
      day_to_night: "已切换为深色模式", night_to_day: "已切换为浅色模式",
      bgLight: "#49b1f5", bgDark: "#1f1f1f", position: "bottom-left"
    }
  };
  window.GLOBAL_CONFIG_SITE = {
    title: document.title,
    isHighlightShrink: false,
    isToc: Boolean(card && headings.length),
    pageType: isPost ? "post" : document.querySelector("[data-blog-notes]") ? "shuoshuo" :
      document.getElementById("recent-posts") ? "home" : "page"
  };
  if (!document.documentElement.hasAttribute("data-theme")) document.documentElement.dataset.theme = "light";
})();
