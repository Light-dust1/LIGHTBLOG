export async function fetchLocalFeed(path, { base = location.href, signal, fetchImpl = fetch } = {}) {
  const endpoint = new URL(path, base);
  if (!["http:", "https:"].includes(endpoint.protocol) ||
      endpoint.origin !== new URL(base).origin || endpoint.username || endpoint.password) {
    throw new Error("The feed requires a same-origin URL");
  }
  const response = await fetchImpl(endpoint, {
    signal, credentials: "omit", redirect: "error", cache: "no-cache",
    headers: { Accept: "application/json" },
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("The feed is unavailable");
  }
  return { data: await response.json(), endpoint };
}
