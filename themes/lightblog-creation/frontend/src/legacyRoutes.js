const fixed = new Map([
  ["about", {channel: "profile"}],
  ["bili", {channel: "videos"}],
  ["friends", {channel: "friends"}],
  ["guestbook", {channel: "guestbook"}],
  ["glimmer", {channel: "glimmer"}],
  ["gallery", {channel: "glimmer"}],
  ["moments", {channel: "glimmer"}],
  ["projects", {channel: "projects"}],
  ["blog", {channel: "blog"}],
  ["link", {channel: "blog", view: "links"}],
  ["shuoshuo", {channel: "blog", view: "notes"}],
  ["bangumis", {channel: "blog", view: "bangumi"}],
  ["bangumis/index.html", {channel: "blog", view: "bangumi"}],
  ["blog/gallery", {channel: "blog", view: "gallery"}],
  ["blog/gallery/anime", {channel: "blog", view: "gallery-group"}],
  ["gallery/anime", {channel: "blog", view: "gallery-group"}],
  ["build", {channel: "growth"}],
  ["build/archives", {channel: "growth", view: "archives"}],
  ["build/articles", {channel: "growth", view: "articles"}],
  ["about/projects/opencheck", {channel: "profile", project: "opencheck"}],
  ["showcase/opencheck.html", {channel: "profile", project: "opencheck"}],
]);
const reserved = new Set(["channel", "album", "project", "view", "entry"]);
const builtinAlbums = new Set(["tide-portrait", "festival", "atelier", "comet"]);
const identifier = /^[\p{L}\p{N}][\p{L}\p{N}._-]*$/u;
const blogSlug = /^[\p{L}\p{N}][\p{L}\p{M}\p{N}\p{Pd}._]*$/u;
const blogList = {channel: "blog"};
const archiveLabels = ["year", "month", "day"].map(part => "content.halo.run/archive-" + part);
const datedPattern = /^(?:blog\/)?(\d{4})\/(0[1-9]|1[0-2])\/(0[1-9]|[12]\d|3[01])\/([^/]+)(?:\/index\.html)?$/;
const archiveSuffix = /^(?:\d{4}(?:\/(?:0[1-9]|1[0-2]))?(?:\/page\/[1-9]\d*)?|page\/[1-9]\d*)?$/;
const paginationSuffix = /^page\/[1-9]\d*$/;
const growthGallery = /^build\/gallery(?:\/|$)/;
const patterns = [
  [/^(?:blog\/)?gallery\/anime\/([^/]+)$/, "blogAlbums", {channel: "blog", view: "gallery-group"}],
  [/^gallery\/([^/]+)$/, "albums", {channel: "glimmer"}],
  [/^about\/projects\/([^/]+)$/, "projects", {channel: "profile"}],
  [/^build\/post\/([^/]+)$/, "growth", {channel: "growth", view: "articles"}],
];

export const publicLegacyRoutes = {
  fixed: Object.fromEntries(fixed),
  builtInAlbums: [...builtinAlbums],
  reserved: [...reserved],
  identifier: identifier.source,
  blogSlug: blogSlug.source,
  dated: datedPattern.source,
  archiveSuffix: archiveSuffix.source,
  paginationSuffix: paginationSuffix.source,
  growthGallery: growthGallery.source,
  details: patterns.map(([pattern, kind, params]) => ({pattern: pattern.source, kind, params})),
};

export function legacyTarget(path) {
  const slug = path.replace(/^\/+|\/+$/g, "");
  if (slug === "app") return {kind: "management"};
  if (fixed.has(slug)) return {params: fixed.get(slug)};
  const dated = datedPattern.exec(slug);
  if (dated && blogSlug.test(dated[4])) {
    return {params: blogList, kind: "blogPost", id: dated[4], date: dated.slice(1, 4)};
  }
  if (slug === "blog/index.html") return {params: blogList};
  if (slug.startsWith("blog/")) {
    const [index, ...segments] = slug.slice(5).replace(/\/index\.html$/, "").split("/");
    const suffix = segments.join("/");
    if (index === "page" && /^[1-9]\d*$/.test(suffix)) {
      return {params: blogList, route: "home", suffix: [index, suffix]};
    }
    if (index === "archives" && archiveSuffix.test(suffix)) {
      return {params: {}, route: index, suffix: segments};
    }
    if ((index === "tags" || index === "categories") &&
      (!suffix || (blogSlug.test(segments[0]) && (segments.length === 1 || paginationSuffix.test(segments.slice(1).join("/")))))) {
      return {params: {}, route: index, suffix: segments};
    }
  }
  if (growthGallery.test(slug)) return {params: {channel: "glimmer"}};
  for (const [pattern, kind, params] of patterns) {
    const id = pattern.exec(slug)?.[1];
    if (id && identifier.test(id)) return {params, kind, id};
  }
  return null;
}

function websiteURL(path, current) {
  const url = new URL(path, current);
  if (url.origin !== current.origin || url.username || url.password) throw new Error("Invalid local URL");
  return url;
}

export function missingPageTarget(home, current) {
  try {
    const currentURL = new URL(current);
    const prefix = websiteURL(home, currentURL).pathname.replace(/\/?$/, "/");
    if (!currentURL.pathname.startsWith(prefix)) return null;
    const segments = currentURL.pathname.slice(prefix.length).split("/").map(decodeURIComponent);
    if (segments.some(segment => /[/\\]/.test(segment) || segment === "." || segment === "..")) return null;
    const target = legacyTarget(segments.join("/"));
    return target?.kind === "management" ? null : target;
  } catch {
    return null;
  }
}

function legacyHref(path, params, current) {
  const destination = websiteURL(path, current);
  const destinationKeys = new Set(destination.searchParams.keys());
  for (const [key, value] of current.searchParams) {
    if (!reserved.has(key) && !destinationKeys.has(key)) destination.searchParams.append(key, value);
  }
  for (const [key, value] of Object.entries(params)) destination.searchParams.set(key, value);
  destination.hash = current.hash || destination.hash;
  return destination.href;
}

function samePath(first, second) {
  return first.pathname.replace(/\/$/, "") === second.pathname.replace(/\/$/, "");
}

export function legacyFallback(data, target, current) {
  const currentURL = new URL(current);
  if (target?.kind === "management" && data.management) {
    return websiteURL(data.management, currentURL).href;
  }
  if (target?.route && data[target.route]) {
    const destination = websiteURL(data[target.route], currentURL);
    if (target.suffix.length) {
      destination.pathname = destination.pathname.replace(/\/$/, "") + "/" + target.suffix.map(encodeURIComponent).join("/");
    }
    if (!samePath(destination, currentURL)) {
      return legacyHref(destination.href, target.params, currentURL);
    }
  }
  return legacyHref(data.home, target?.params || {}, currentURL);
}

export async function resolveLegacyRoute(data, target, current, {fetchImpl = fetch, signal} = {}) {
  const currentURL = new URL(current);
  const fallback = legacyFallback(data, target, current);
  if (!target?.kind || target.kind === "management") return fallback;
  if (target.kind === "albums" && builtinAlbums.has(target.id) && !data.albums) {
    return legacyHref(data.home, {channel: "album", album: target.id}, currentURL);
  }
  const category = target.kind === "blogAlbums" ? data.albums : data[target.kind];
  if (!category && target.kind !== "growth" && target.kind !== "blogPost") return fallback;

  const endpoint = websiteURL(data.posts, currentURL);
  endpoint.searchParams.set("fieldSelector", "spec.slug=" + target.id);
  endpoint.searchParams.set("size", "10");
  const response = await fetchImpl(endpoint, {
    credentials: "omit", redirect: "error", signal, headers: {Accept: "application/json"},
  });
  if (!response.ok) throw new Error("Could not find post");
  const result = await response.json();
  const post = result.items.find(item => item.spec.slug === target.id &&
    (!category || item.spec.categories?.includes(category)) &&
    (!target.date || matchesDate(item.metadata, target.date)));
  if (!post) return fallback;
  if (target.kind === "growth") {
    return legacyHref(data.home, {channel: "growth", view: "post", entry: post.metadata.name}, currentURL);
  }
  if (target.kind === "blogAlbums") {
    return legacyHref(data.home, {channel: "blog", view: "gallery-photo", entry: post.metadata.name}, currentURL);
  }
  const destination = legacyHref(post.status.permalink, {}, currentURL);
  return samePath(new URL(destination), currentURL) ? fallback : destination;
}

function matchesDate(metadata, date) {
  const original = metadata?.annotations?.["lightblog.run/hexo-legacy-date"];
  return original ? original === date.join("-") :
    archiveLabels.every((label, index) => metadata?.labels?.[label] === date[index]);
}
