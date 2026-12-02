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

export function legacyTarget(path) {
  const slug = path.replace(/^\/+|\/+$/g, "");
  if (fixed.has(slug)) return {params: fixed.get(slug)};
  if (/^build\/gallery(?:\/|$)/.test(slug)) return {params: {channel: "glimmer"}};
  const patterns = [
    [/^(?:blog\/)?gallery\/anime\/([^/]+)$/, "blogAlbums", {channel: "blog", view: "gallery-group"}],
    [/^gallery\/([^/]+)$/, "albums", {channel: "glimmer"}],
    [/^about\/projects\/([^/]+)$/, "projects", {channel: "profile"}],
    [/^build\/post\/([^/]+)$/, "growth", {channel: "growth", view: "articles"}],
  ];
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

export function legacyFallback({home}, target, current) {
  return legacyHref(home, target?.params || {}, new URL(current));
}

export async function resolveLegacyRoute(data, target, current, {fetchImpl = fetch, signal} = {}) {
  const currentURL = new URL(current);
  const fallback = legacyFallback(data, target, current);
  if (!target?.kind) return fallback;
  if (target.kind === "albums" && builtinAlbums.has(target.id) && !data.albums) {
    return legacyHref(data.home, {channel: "album", album: target.id}, currentURL);
  }
  const category = target.kind === "blogAlbums" ? data.albums : data[target.kind];
  if (!category && target.kind !== "growth") return fallback;

  const endpoint = websiteURL(data.posts, currentURL);
  endpoint.searchParams.set("fieldSelector", "spec.slug=" + target.id);
  endpoint.searchParams.set("size", "10");
  const response = await fetchImpl(endpoint, {
    credentials: "omit", redirect: "error", signal, headers: {Accept: "application/json"},
  });
  if (!response.ok) throw new Error("Could not find post");
  const result = await response.json();
  const post = result.items.find(item => item.spec.slug === target.id &&
    (!category || item.spec.categories?.includes(category)));
  if (!post) return fallback;
  if (target.kind === "growth") {
    return legacyHref(data.home, {channel: "growth", view: "post", entry: post.metadata.name}, currentURL);
  }
  if (target.kind === "blogAlbums") {
    return legacyHref(data.home, {channel: "blog", view: "gallery-photo", entry: post.metadata.name}, currentURL);
  }
  const destination = legacyHref(post.status.permalink, {}, currentURL);
  return new URL(destination).pathname === currentURL.pathname ? fallback : destination;
}
