import {comments, singlePage, displayItem, loadCommentThreads} from "./publicComments.js";
export {friendsThread} from "./publicComments.js";

export async function loadFriendsPage(subject, page, size, signal) {
  if (!subject) return {ok: true, data: {items: [], total: 0}};
  try {
    return {ok: true, data: await loadCommentThreads(subject, page, size, signal)};
  } catch {
    return {ok: false, data: {message: "加载留言失败，请刷新后重试。"}};
  }
}

function body(raw) {
  const encoded = raw.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return {raw, content: "<p>" + encoded.replace(/\r?\n/g, "<br>") + "</p>", allowNotification: true};
}

async function write(url, payload, parentId = 0) {
  try {
    const response = await fetch(url, {
      method: "POST", credentials: "same-origin",
      headers: {Accept: "application/json", "Content-Type": "application/json"},
      body: JSON.stringify(payload),
    });
    if (!response.ok) {
      const problem = await response.json().catch(() => ({}));
      const message = response.status === 429 ? "提交太频繁啦，稍后再来试试。" :
        problem.detail || (response.status === 403 ? "当前账户没有提交权限。" : "提交失败，请稍后重试。");
      return {ok: false, data: {message}};
    }
    const record = await response.json();
    if (!record.spec.approved || record.spec.hidden) return {ok: true, data: {pending: true}};
    return {ok: true, data: {item: displayItem(record, parentId)}};
  } catch {
    return {ok: false, data: {message: "无法连接到留言服务，请稍后重试。"}};
  }
}

export function submitFriendsComment(subject, draft, {canComment, accountOnly, user}) {
  if (!subject) return {ok: false, data: {message: "站长尚未绑定友链留言页面。"}};
  if (!canComment) return {ok: false, data: {message: "此页面已关闭评论。"}};
  if (accountOnly && !user) return {ok: false, data: {message: "站点仅允许登录用户提交留言。"}};
  const payload = {...body(draft.content), subjectRef: {...singlePage, name: subject}};
  const usesAccount = user && user.displayName === draft.nickname &&
    user.email?.trim().toLowerCase() === draft.contactEmail;
  if (!accountOnly && !usesAccount) {
    payload.owner = {email: draft.contactEmail, displayName: draft.nickname};
  }
  return write(comments, payload);
}

export function submitFriendsReply(rootId, parentId, raw, canComment) {
  if (!canComment) return {ok: false, data: {message: "此页面已关闭评论。"}};
  const payload = body(raw);
  if (rootId !== parentId) payload.quoteReply = parentId;
  return write(comments + "/" + encodeURIComponent(rootId) + "/reply", payload, parentId);
}
