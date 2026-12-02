import { fetchLocalFeed } from "./localFeed.js";

export function readWatchlist(stage) {
  return Array.from(stage.querySelectorAll("[data-watch-entry]"), (item, index) => ({
    id: index,
    title: item.querySelector("h3").textContent.trim(),
    coverUrl: item.dataset.cover,
    watched: item.dataset.watched || "0",
    total: item.dataset.total || "—",
    latestEpisode: item.dataset.latest || null,
    linkUrl: item.dataset.url
  }));
}

function publicUrl(value, base) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol) && !url.username && !url.password ? url.href : "";
  } catch {
    return "";
  }
}

function episodeCount(value, fallback) {
  const count = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  return Number.isSafeInteger(count) && count >= 0 ? count : fallback;
}

export async function loadWatchlistFeed(path, options) {
  const { data, endpoint } = await fetchLocalFeed(path, options);
  const items = Array.isArray(data) ? data : data?.items;
  if (!Array.isArray(items)) throw new Error("Invalid watchlist feed");
  if (!items.length) return null;

  const ids = new Set();
  return items.map(item => {
    const id = typeof item?.id === "string" || Number.isSafeInteger(item?.id) ? String(item.id).trim() : "";
    const title = typeof item?.title === "string" ? item.title.trim() : "";
    if (!id || !title || ids.has(id)) throw new Error("Invalid watchlist entry");
    ids.add(id);
    return {
      id, title, coverUrl: publicUrl(item.coverUrl, endpoint), linkUrl: publicUrl(item.linkUrl, endpoint),
      watched: episodeCount(item.watched, 0), total: episodeCount(item.total, "—"),
      latestEpisode: episodeCount(item.latestEpisode, null),
    };
  });
}

export async function refreshWatchlist({ signal } = {}) {
  try {
    const response = await fetch(window.location.href, { cache: "no-cache", signal });
    if (!response.ok) return null;
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const stage = page.querySelector("[data-watchlist]");
    return stage ? readWatchlist(stage) : null;
  } catch {
    return null;
  }
}
