export async function measureClientNetwork(endpoint, {
  signal, base = location.href, fetchImpl = fetch, now = () => performance.now(),
} = {}) {
  const url = new URL(endpoint, base);
  if (url.origin !== new URL(base).origin) throw new Error("Network probe requires a same-origin endpoint");
  url.searchParams.set("ts", Date.now());
  const start = now();
  const response = await fetchImpl(url, {
    signal, credentials:"omit", cache:"no-store", headers:{ Accept:"application/json" },
  });
  if (!response.ok) throw new Error(`Network probe returned HTTP ${response.status}`);
  const data = await response.json();
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  const regionLabel = typeof data?.regionLabel === "string" && data.regionLabel.trim()
    ? data.regionLabel.trim() : (local ? "本地" : "访客");
  const ipMasked = typeof data?.ipMasked === "string" ? data.ipMasked.trim() : "";
  return {
    addressLabel:regionLabel === "访客" && ipMasked ? ipMasked : regionLabel,
    regionLabel, ipMasked, latencyMs:Math.max(0,Math.round(now() - start)),
  };
}
