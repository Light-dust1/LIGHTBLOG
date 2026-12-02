function tieOrder(current, name) {
  let hash = 2166136261;
  for (const char of current + "/" + name) hash = Math.imul(hash ^ char.charCodeAt(0), 16777619);
  hash ^= hash >>> 16;
  return Math.imul(hash, 2246822507) >>> 0;
}

const publicationDay = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
});

export async function relatedPosts(current, tags, readPage) {
  const best = [];
  const keys = new Set(tags);
  for (const tag of keys) {
    let page = 1;
    let batch;
    do {
      batch = await readPage(tag, page++);
      for (const post of batch.items) {
        const name = post.metadata.name;
        if (name === current || best.some(item => item.name === name)) continue;
        const weight = [...new Set(post.spec.tags)].filter(key => keys.has(key)).length;
        if (!weight) continue;
        best.push({name, post, weight, tie: tieOrder(current, name)});
        best.sort((a, b) => b.weight - a.weight || b.tie - a.tie || a.name.localeCompare(b.name));
        if (best.length > 6) best.pop();
      }
    } while (batch.hasNext);
  }
  return best.map(item => item.post);
}

function card(root, post) {
  const node = root.querySelector("template").content.firstElementChild.cloneNode(true);
  const url = new URL(post.status.permalink, location.href);
  if (url.origin === location.origin) {
    const preview = new URL(location.href).searchParams.get("preview-theme");
    if (preview) url.searchParams.set("preview-theme", preview);
  }
  node.href = url.href;
  node.title = post.spec.title;
  node.querySelector(".info-item-2").textContent = post.spec.title;
  if (post.spec.cover) {
    const image = document.createElement("img");
    image.className = "cover";
    image.alt = "cover";
    image.addEventListener("error", () => { image.src = root.dataset.errorCover; }, {once: true});
    image.dataset.lazySrc = post.spec.cover;
    node.querySelector(".cover").replaceWith(image);
  }
  const time = node.querySelector("time");
  const date = new Date(post.spec.publishTime);
  if (Number.isFinite(date.getTime())) {
    const parts = Object.fromEntries(publicationDay.formatToParts(date).map(part => [part.type, part.value]));
    time.dateTime = date.toISOString();
    time.textContent = `${parts.year}-${parts.month}-${parts.day}`;
  }
  const excerpt = post.spec.excerpt;
  const description = excerpt?.autoGenerate === false ? excerpt.raw?.trim() : "";
  if (description) node.querySelector(".info-2 .info-item-1").textContent = description;
  else {
    node.classList.add("no-desc");
    node.querySelector(".info-2").remove();
  }
  return node;
}

async function fill(root) {
  const tags = [...root.querySelectorAll("[data-related-tag]")].map(tag => tag.dataset.relatedTag);
  const records = await relatedPosts(root.dataset.current, tags, async (tag, page) => {
    const url = new URL(root.dataset.postsApi, location.origin);
    url.pathname += encodeURIComponent(tag) + "/posts";
    url.search = new URLSearchParams({page, size: 100});
    const result = await fetch(url, {headers: {Accept: "application/json"}, credentials: "omit"});
    if (!result.ok) throw new Error("相关推荐加载失败");
    return result.json();
  });
  root.querySelector(".relatedPosts-list").replaceChildren(...records.map(post => card(root, post)));
  root.hidden = !records.length;
  window.lazyLoadInstance?.update(root);
}

if (typeof document !== "undefined") {
  const root = document.querySelector("[data-related-posts]");
  if (root) fill(root).catch(() => { root.hidden = true; });
}
