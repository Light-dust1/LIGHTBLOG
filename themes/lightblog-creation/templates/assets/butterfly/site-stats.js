const validCount = value => Number.isSafeInteger(value) && value >= 0;

export function additionalCounts(data) {
  const words = data?.wordCount;
  const visitors = data?.uniqueVisitors;
  return {
    words: validCount(words) ? (words < 1000 ? String(words) : Math.round(words / 100) / 10 + "k") : "—",
    visitors: validCount(visitors) ? String(visitors) : "—",
  };
}

export async function readAdditionalStats(path, {base = location.href, fetchImpl = fetch, signal} = {}) {
  const endpoint = new URL(path, base);
  if (!["https:", "http:"].includes(endpoint.protocol) || endpoint.origin !== new URL(base).origin ||
      endpoint.username || endpoint.password) throw new Error("Expected a same-origin statistics endpoint");
  const response = await fetchImpl(endpoint, {signal, credentials: "omit", redirect: "error", cache: "no-cache",
    headers: {Accept: "application/json"}});
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Statistics unavailable");
  }
  return additionalCounts(await response.json());
}
