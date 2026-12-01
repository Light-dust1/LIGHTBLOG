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

export async function refreshWatchlist() {
  try {
    const response = await fetch(window.location.href, { cache: "no-cache" });
    if (!response.ok) return null;
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const stage = page.querySelector("[data-watchlist]");
    return stage ? readWatchlist(stage) : null;
  } catch {
    return null;
  }
}
