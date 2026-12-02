import {flattenGuestbookThreads} from "./friendsApplicationThreads.js";
import {friendsThread, loadCommentThreads, singlePage} from "./publicComments.js";

const archiveOffsetMs = 8 * 60 * 60 * 1000;
const consoleApi = "/apis/api.console.halo.run/v1alpha1";
const resources = "/apis/content.halo.run/v1alpha1";
const userEndpoint = consoleApi + "/users/-";
const headers = { Accept: "application/json" };

async function readConsole(path, signal) {
  const response = await fetch(path, {credentials: "same-origin", cache: "no-store", headers, signal});
  if (!response.ok) throw new Error("读取留言管理信息失败");
  return response.json();
}

export async function loadGuestbookViewer(signal) {
  const user = (await readConsole(userEndpoint, signal).catch(() => null))?.user;
  const name = user?.metadata?.name;
  if (!name || name === "anonymousUser" || signal?.aborted) return {displayName: "", canManage: false};
  const permissions = await readConsole(userEndpoint + "/permissions", signal).catch(() => null);
  const actions = Array.isArray(permissions?.uiPermissions) ? permissions.uiPermissions : [];
  return {displayName: user?.spec?.displayName || name, canManage: actions.includes("*") || actions.includes("system:comments:manage")};
}

function matchingRecords(result, kind, matches) {
  return result.items.flatMap(row => {
    const record = row[kind];
    if (!record?.metadata?.name || record.metadata.deletionTimestamp || !matches(record.spec)) return [];
    return [{metadata: record.metadata, spec: record.spec, owner: row.owner}];
  });
}

async function managedThreads(name, page, size, signal) {
  const subject = {...singlePage, name};
  const query = new URLSearchParams({page, size, sort: "spec.creationTime,desc",
    fieldSelector: `spec.subjectRef=${subject.group}/${subject.kind}/${name}`});
  const result = await readConsole(consoleApi + "/comments?" + query, signal);
  const roots = matchingRecords(result, "comment", spec =>
    Object.entries(subject).every(([key, value]) => spec?.subjectRef?.[key] === value));
  const items = await Promise.all(roots.map(async root => {
    const commentName = root.metadata.name;
    const replies = [];
    const query = new URLSearchParams({commentName, size, sort: "spec.creationTime,asc", page: 1});
    let hasNext;
    do {
      const data = await readConsole(consoleApi + "/replies?" + query, signal);
      replies.push(...matchingRecords(data, "reply", spec => spec?.commentName === commentName));
      hasNext = data.hasNext;
      if (hasNext) query.set("page", Number(query.get("page")) + 1);
    } while (hasNext);
    return friendsThread(root, replies);
  }));
  return {items, hasMore: result.hasNext};
}

export async function moderateGuestNote(item, action, signal) {
  if (action !== "hide" && action !== "delete") throw new Error("未知的留言操作");
  const plural = item.parentId === 0 ? "comments" : "replies";
  const path = `${resources}/${plural}/${encodeURIComponent(item.id)}`;
  const hiding = action === "hide";
  const response = await fetch(path, {
    method: hiding ? "PATCH" : "DELETE", credentials: "same-origin", signal,
    headers: hiding ? {...headers, "Content-Type": "application/json-patch+json"} : headers,
    body: hiding ? JSON.stringify([{op: "add", path: "/spec/hidden", value: true}]) : undefined,
  });
  if (!response.ok) throw new Error("操作失败，请稍后重试。");
}

export function formatGuestbookTime(value, now = new Date()) {
  if (!value) return "";
  const timestamp = Date.parse(value);
  if (!Number.isFinite(timestamp)) return value;
  // The reference guestbook formats server timestamps in UTC+8 for all visitors.
  const date = new Date(timestamp + archiveOffsetMs).toISOString();
  const today = new Date(now.getTime() + archiveOffsetMs).toISOString();
  const time = date.slice(11, 16);
  if (date.slice(0, 10) === today.slice(0, 10)) return "今天 " + time;
  const start = date.slice(0, 4) === today.slice(0, 4) ? 5 : 0;
  return date.slice(start, 10) + " " + time;
}

export async function loadGuestNotes(name, page, signal, canManage = false) {
  const read = canManage ? managedThreads : loadCommentThreads;
  const result = await read(name, page, 20, signal);
  const now = new Date();
  const items = result.items.flatMap(root => flattenGuestbookThreads([root]).map(item => ({
    ...item,
    rootId: root.id,
    createdAt: formatGuestbookTime(item.createdAt, now)
  })));
  return {items, hasMore: result.hasMore};
}
