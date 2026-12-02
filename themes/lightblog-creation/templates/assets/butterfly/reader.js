/* Adapt Halo editor markup to the input expected by the Butterfly article runtime. */
(() => {
  const article = document.getElementById("article-container");
  if (article) {
    const text = article.textContent;
    const chinese = /[\u4e00-\u9fa5]/g;
    const words = /[a-zA-Z0-9_\u0392-\u03c9\u0400-\u04ff]+|[\u4e00-\u9fff\u3400-\u4dbf\uf900-\ufaff\u3040-\u309f\uac00-\ud7af\u0400-\u04ff]+|[äÄåÅöÖ]+|\w+/g;
    const chars = (text.match(chinese) || []).length;
    const tokens = (text.replace(chinese, "").match(words) || []).length;
    const count = chars + tokens;
    document.querySelector("#post-meta .word-count").textContent = count < 1000 ? count : Math.round(count / 100) / 10 + "k";
    document.querySelector("#post-meta .reading-time").textContent = Math.max(1, Math.floor(chars / 350 + tokens / 160)) + "分钟";

    const link = document.getElementById("post-permalink");
    const canonical = new URL(link.getAttribute("href"), link.dataset.base).href;
    link.href = canonical;
    link.textContent = canonical;
    document.querySelector(".social-share").dataset.url = canonical;
  }
  const card = document.getElementById("card-toc");
  const headings = article?.querySelectorAll("h1,h2,h3,h4,h5,h6") || [];
  if (headings.length && card) {
    const root = { level: 0, list: card.querySelector("ol.toc"), prefix: "", count: 0 };
    const stack = [root];
    for (const heading of headings) {
      const text = heading.textContent.trim();
      const level = Number(heading.tagName.slice(1));
      if (!heading.id || document.getElementById(heading.id) !== heading) {
        const base = text.replace(/\s+/g, "-") || "section";
        let id = base;
        let suffix = 1;
        while (document.getElementById(id)) id = base + "-" + suffix++;
        heading.id = id;
      }
      while (stack.at(-1).level >= level) stack.pop();
      const parent = stack.at(-1);
      if (!parent.list) {
        parent.list = document.createElement("ol");
        parent.list.className = "toc-child";
        parent.item.append(parent.list);
      }
      const number = parent.prefix + (++parent.count) + ".";
      const item = document.createElement("li");
      item.className = "toc-item toc-level-" + level;
      const link = document.createElement("a");
      link.className = "toc-link";
      link.href = "#" + encodeURI(heading.id);
      const numberSpan = document.createElement("span");
      numberSpan.className = "toc-number";
      numberSpan.textContent = number + " ";
      const label = document.createElement("span");
      label.className = "toc-text";
      label.textContent = text;
      link.append(numberSpan, label);
      item.append(link);
      parent.list.append(item);
      stack.push({ level, item, prefix: number, count: 0 });
    }
    card.hidden = false;
    document.getElementById("mobile-toc-button").hidden = false;
  }

  for (const code of article?.querySelectorAll("pre > code:only-child") || []) {
    const pre = code.parentElement;
    if (pre.closest("figure.highlight")) continue;
    const figure = document.createElement("figure");
    const language = Array.from(code.classList).find(name => /^language-[\w+-]+$/.test(name));
    figure.className = "highlight " + (language?.slice(9) || "plain");
    const table = document.createElement("table");
    const cell = table.insertRow().insertCell();
    cell.className = "code";
    pre.replaceWith(figure);
    cell.append(pre);
    figure.append(table);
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
    pageType: article ? "post" : document.getElementById("recent-posts") ? "home" : "page"
  };
  if (!document.documentElement.hasAttribute("data-theme")) document.documentElement.dataset.theme = "light";
})();
