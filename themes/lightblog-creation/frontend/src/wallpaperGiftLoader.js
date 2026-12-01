export function httpUrl(value, base) {
  if (typeof value !== "string" || !value.trim()) return "";
  try {
    const url = new URL(value, base);
    return ["http:", "https:"].includes(url.protocol) ? url.href : "";
  } catch {
    return "";
  }
}

export function pickWallpaperPosterImage(wallpaper) {
  return wallpaper?.previewUrl || wallpaper?.url || "";
}

export async function loadWallpaperGift({ endpoint, base, apiOnly, pickFallback, signal, timeoutMs = 8000 }) {
  const unavailable = () => apiOnly ? {
    url: "", licenseNote: endpoint ? "外部图片接口暂无可用图片，可以稍后再试一次。" : "外部图片接口未配置。"
  } : pickFallback();
  const address = httpUrl(endpoint, base);
  if (!address || signal.aborted) return unavailable();
  const url = new URL(address);
  if (apiOnly) url.searchParams.set("source", "api");
  const controller = new AbortController();
  const abort = () => controller.abort();
  const timer = setTimeout(abort, timeoutMs);
  signal.addEventListener("abort", abort, { once: true });
  try {
    const response = await fetch(url, {
      headers: { Accept: "application/json" }, credentials: "omit", signal: controller.signal,
    });
    if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) return unavailable();
    const { item } = await response.json();
    const image = httpUrl(item?.url, response.url || address);
    if (!image) return unavailable();
    return {
      url: image, previewUrl: httpUrl(item.previewUrl, response.url || address) || image,
      album: item.source || "Gallery", label: item.author ? `Photo by ${item.author}` : "Gallery Gift",
      licenseNote: item.licenseNote || "",
    };
  } catch {
    return unavailable();
  } finally {
    clearTimeout(timer);
    signal.removeEventListener("abort", abort);
  }
}
