const markStart = "\uE000";
const markEnd = "\uE001";

function html(text) {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function snippet(text) {
  return {value: html(text).replaceAll(markStart, "<mark>").replaceAll(markEnd, "</mark>")};
}

function plain(text) {
  return text.replaceAll(markStart, "").replaceAll(markEnd, "");
}

function excerpt(text) {
  const first = text.indexOf(markStart);
  const start = Math.max(0, first - 36);
  const end = start + 130;
  let cut = text.slice(start, end);
  if (cut.lastIndexOf(markStart) > cut.lastIndexOf(markEnd)) cut += markEnd;
  return (start ? "…" : "") + cut + (end < text.length ? "…" : "");
}

export function postHit(post, origin, preview, bodyText) {
  if (!post.permalink || !post.title || post.type !== "post.content.halo.run") return null;
  let url;
  try {
    url = new URL(post.permalink, origin);
  } catch {
    return null;
  }
  if (url.origin !== origin || !["http:", "https:"].includes(url.protocol)) return null;
  if (preview) url.searchParams.set("preview-theme", preview);
  const title = post.title;
  const description = post.description || "";
  const content = bodyText(post.content || "");
  const summary = excerpt(content.includes(markStart) ? content : description || content);
  const hierarchy = {lvl0: "文章", lvl1: html(plain(title))};
  const formatted = {hierarchy: {lvl0: {value: hierarchy.lvl0}, lvl1: snippet(title)}, content: snippet(summary)};
  return {
    objectID: post.id, url: url.href, hierarchy,
    type: title.includes(markStart) || !summary ? "lvl1" : "content",
    content: html(plain(summary)), _snippetResult: formatted, _highlightResult: formatted,
  };
}

export function haloSearch(endpoint, origin, preview, bodyText) {
  return async ({requests}) => {
    const results = await Promise.all(requests.map(async request => {
      const query = (request.query || "").trim();
      const result = {index: request.indexName, hits: [], nbHits: 0};
      if (!query || request.hitsPerPage === 0) return result;
      const options = {
        method: "POST", credentials: "omit",
        headers: {"Content-Type": "application/json", Accept: "application/json"},
        body: JSON.stringify({
          keyword: query, limit: request.hitsPerPage || 20, includeTypes: ["post.content.halo.run"],
          highlightPreTag: markStart, highlightPostTag: markEnd,
        }),
      };
      let data;
      try {
        const response = await fetch(endpoint, options);
        if (!response.ok) throw new Error(String(response.status));
        data = await response.json();
      } catch (cause) {
        // This is the transport error DocSearch recognizes for its connection-error screen.
        const error = new Error("搜索暂时不可用", {cause});
        error.name = "RetryError";
        throw error;
      }
      result.hits = data.hits.map(post => postHit(post, origin, preview, bodyText)).filter(Boolean);
      result.nbHits = data.total;
      return result;
    }));
    return {results};
  };
}
