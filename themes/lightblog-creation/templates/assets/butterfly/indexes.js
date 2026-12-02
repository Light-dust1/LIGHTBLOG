import {readAdditionalStats} from "./site-stats.js";

const info = document.querySelector(".card-webinfo[data-stats-endpoint]");
if (info?.dataset.statsEndpoint) {
  readAdditionalStats(info.dataset.statsEndpoint, {signal: AbortSignal.timeout(8000)})
    .then(({words, visitors}) => {
      if (words !== "—") info.querySelector("[data-blog-word-count]").textContent = words;
      info.querySelector("#busuanzi_value_site_uv").textContent = visitors;
    })
    .catch(() => {}); // Keep unavailable counts as dashes.
}

// Hexo chooses the cloud order and colours once, when it builds the site.
// A stable key gives Halo the same persistence across request-time renders.
function randomFor(key) {
  let state = 2166136261;
  for (const char of key) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function styleCloud(cloud) {
  const sidebar = cloud.classList.contains("card-tag-cloud");
  const entries = Array.from(cloud.children, link => {
    const random = randomFor((sidebar ? "aside:" : "page:") + link.dataset.key);
    const order = random();
    const channels = Array.from({length: 3}, () => Math.max(50, Math.floor(random() * 201)));
    return {link, count: Number(link.dataset.count) || 0, order, color: `rgb(${channels.join(", ")})`};
  });
  const sizes = [...new Set(entries.map(entry => entry.count))].sort((a, b) => a - b);
  const ranks = new Map(sizes.map((count, rank) => [count, rank]));
  for (const {link, count, color} of entries.sort((a, b) => a.order - b.order)) {
    const ratio = sizes.length > 1 ? ranks.get(count) / (sizes.length - 1) : 0;
    link.style.fontSize = Number(((sidebar ? 1.15 : 1.2) + 0.3 * ratio).toFixed(2)) + "em";
    link.style[sidebar ? "color" : "backgroundColor"] = color;
    cloud.append(link);
  }
}
document.querySelectorAll("[data-tag-cloud]").forEach(styleCloud);

function arrangeCategories(tree) {
  const sidebar = tree.dataset.categoryTree === "aside";
  function sortBranch(list) {
    const items = Array.from(list.children, item => {
      const link = item.firstElementChild;
      const name = (link.querySelector(".card-category-list-name") || link).textContent.trim();
      const children = item.querySelector(":scope > ul");
      if (children) {
        sortBranch(children);
        if (!children.children.length) children.remove();
      }
      return {item, name};
    });
    items.sort((a, b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const {item} of items) {
      if (Number(item.dataset.count) || item.querySelector("li")) list.append(item);
      else item.remove();
    }
  }
  sortBranch(tree);
  const items = [...tree.querySelectorAll("li")];
  if (sidebar) {
    const card = tree.closest(".card-categories");
    card.hidden = items.length === 0;
    card.querySelector(".card-more-btn").hidden = items.length <= 8;
    for (const item of items.slice(8)) item.remove();
    for (const list of tree.querySelectorAll("ul")) if (!list.children.length) list.remove();
  } else {
    tree.closest("#page").querySelector("[data-empty-categories]").hidden = items.length > 0;
  }
}
document.querySelectorAll("[data-category-tree]").forEach(arrangeCategories);

for (const image of document.querySelectorAll("img[data-error-cover], img[data-error-avatar]")) {
  const fallback = () => {
    image.removeAttribute("srcset");
    image.removeAttribute("sizes");
    image.src = image.dataset.errorAvatar ?? image.dataset.errorCover;
  };
  if (image.complete && !image.naturalWidth) fallback();
  else image.addEventListener("error", fallback, {once: true});
}
