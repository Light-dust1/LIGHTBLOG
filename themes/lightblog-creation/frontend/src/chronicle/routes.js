export function pageHref(view, entry, current = window.location.href) {
  const url = new URL(current);
  url.hash = "";
  url.searchParams.delete("entry");
  if (view === "home") url.searchParams.delete("view");
  else url.searchParams.set("view", view);
  if (view === "post" && entry) url.searchParams.set("entry", entry);
  return url.href;
}

export function readChronicleRoute(current = window.location.href) {
  const url = new URL(current);
  const view = url.searchParams.get("view");
  return {
    view: ["archives", "articles", "post"].includes(view) ? view : "home",
    entry: view === "post" ? url.searchParams.get("entry") : null,
    hash: url.hash,
  };
}

export const isPostName = value => typeof value === "string" && /^[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(value);

export function postEndpoint(base, name) {
  if (!isPostName(name)) return null;
  const endpoint = new URL(base, window.location.origin);
  endpoint.pathname += "/" + encodeURIComponent(name);
  return endpoint.href;
}
