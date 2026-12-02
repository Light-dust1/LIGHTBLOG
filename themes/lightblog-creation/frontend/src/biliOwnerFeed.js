import { getBiliVideoHref } from "./biliVideoModel.js";

const syncErrors = new Map([
  ["upstream_rejected", "B站投稿接口暂不可用"],
  ["network_error", "投稿同步网络暂不可用"],
  ["invalid_response", "投稿数据校验未通过"],
  ["cache_error", "投稿缓存暂不可用"],
]);

export function biliSyncNotice({ ready, sync }) {
  if (sync?.state === "error") {
    const reason = syncErrors.get(sync.reason) || "投稿同步暂未完成";
    return `${reason}，暂用${ready ? "上次同步" : "已收录"}视频`;
  }
  if (ready) return "";
  return sync?.state === "syncing" ? "正在同步投稿，暂用已收录视频" : "等待首次同步";
}

function videoCover(value, endpoint) {
  if (!value) return "";
  if (typeof value !== "string") throw new Error("Invalid Bilibili cover URL");
  const url = new URL(value, endpoint);
  const cachedCover = /^\/api\/v1\/acg\/image\/[A-Za-z0-9_.-]+$/.test(value) && !value.includes("..");
  const biliCover = url.protocol === "https:" && url.hostname.endsWith(".hdslb.com") &&
    !url.port && !url.username && !url.password;
  if (!cachedCover && !biliCover) throw new Error("Invalid Bilibili cover URL");
  return url.href;
}

const hasDate = (value) => typeof value === "string" && Number.isFinite(Date.parse(value));

function normalizeBiliFeed(data, endpoint, expectedProfile) {
  const uid = String(data?.owner?.uid ?? "");
  const configuredUid = /^https?:\/\/space\.bilibili\.com\/(\d+)(?:[/?#]|$)/.exec(expectedProfile)?.[1];
  if (!/^\d+$/.test(uid) || (configuredUid && uid !== configuredUid) ||
      typeof data.ready !== "boolean" || !Array.isArray(data.items) ||
      (data.ready ? !hasDate(data.syncedAt) : data.items.length > 0)) {
    throw new Error("Invalid Bilibili feed");
  }

  const seen = new Set();
  const items = data.items.map((item) => {
    if (!getBiliVideoHref(item?.bvid) || seen.has(item.bvid) ||
        typeof item.title !== "string" || !item.title.trim() || !hasDate(item.publishedAt)) {
      throw new Error("Invalid Bilibili video");
    }
    seen.add(item.bvid);
    return {
      bvid: item.bvid,
      title: item.title.trim(),
      description: typeof item.description === "string" ? item.description : "",
      cover: videoCover(item.cover, endpoint),
      publishedAt: new Date(item.publishedAt).toISOString(),
      duration: typeof item.duration === "string" ? item.duration : "",
    };
  });

  const sync = data.sync;
  const validSync = ["pending", "syncing", "ok", "error"].includes(sync?.state) &&
    (sync.attemptedAt === "" || hasDate(sync.attemptedAt)) &&
    (!sync.reason || syncErrors.has(sync.reason));
  return {
    ready: data.ready,
    sync: validSync ? sync : null,
    ownerName: typeof data.owner.name === "string" ? data.owner.name.trim() : "",
    ownerUrl: `https://space.bilibili.com/${uid}`,
    items,
  };
}

export async function loadBiliOwnerFeed(path, expectedProfile, {
  base = location.href, signal, fetchImpl = fetch,
} = {}) {
  const endpoint = new URL(path, base);
  if (!["http:", "https:"].includes(endpoint.protocol) ||
      endpoint.origin !== new URL(base).origin || endpoint.username || endpoint.password) {
    throw new Error("Bilibili feed requires a same-origin URL");
  }
  const response = await fetchImpl(endpoint, {
    signal, credentials: "omit", redirect: "error", cache: "no-cache",
    headers: { Accept: "application/json" },
  });
  if (!response.ok || !response.headers.get("content-type")?.includes("application/json")) {
    throw new Error("Bilibili feed is unavailable");
  }
  return normalizeBiliFeed(await response.json(), endpoint, expectedProfile);
}
