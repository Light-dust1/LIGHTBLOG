import {flattenGuestbookThreads} from "./friendsApplicationThreads.js";
import {loadCommentThreads} from "./publicComments.js";

const archiveOffsetMs = 8 * 60 * 60 * 1000;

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

export async function loadGuestNotes(name, page, signal) {
  const result = await loadCommentThreads(name, page, 20, signal);
  const now = new Date();
  const items = flattenGuestbookThreads(result.items).map(item => ({
    ...item,
    createdAt: formatGuestbookTime(item.createdAt, now)
  }));
  return {items, hasMore: result.hasMore};
}
