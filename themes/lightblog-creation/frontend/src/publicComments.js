export const comments = "/apis/api.halo.run/v1alpha1/comments";
export const singlePage = {group: "content.halo.run", version: "v1alpha1", kind: "SinglePage"};

function commentText(spec) {
  if (spec.raw) return spec.raw;
  const template = document.createElement("template");
  template.innerHTML = spec.content || "";
  return template.content.textContent;
}

export function displayItem(record, parentId = 0) {
  const {spec, metadata} = record;
  const owner = record.owner || spec.owner;
  return {
    id: metadata.name,
    parentId,
    nickname: owner?.displayName || "访客",
    avatar: owner?.avatar,
    isLoginUser: owner?.kind === "User",
    isAdminUser: owner?.kind === "User" && (record.siteOwner ??
      (spec.owner?.annotations?.["content.halo.run/site-owner"] === "true")),
    ipRegion: record.ipRegion || metadata.annotations?.["content.halo.run/ip-region"] || "未知地区",
    content: commentText(spec),
    createdAt: spec.creationTime || metadata.creationTimestamp,
    status: spec.hidden ? "hidden" : spec.approved ? "visible" : "pending",
    replies: [],
  };
}

export function friendsThread(comment, replies) {
  const root = displayItem(comment);
  const byId = new Map(replies.map(reply => {
    const item = displayItem(reply, reply.spec.quoteReply || root.id);
    return [item.id, item];
  }));
  for (const item of byId.values()) {
    // An earlier reply may have been hidden or deleted by a moderator.
    const parent = byId.get(item.parentId) || root;
    parent.replies.push(item);
  }
  return root;
}

async function readPublic(url, signal) {
  const response = await fetch(url, {credentials: "omit", headers: {Accept: "application/json"}, signal});
  if (!response.ok) throw new Error("读取留言失败");
  return response.json();
}

export async function loadCommentThreads(subject, page, size, signal) {
  const query = new URLSearchParams({...singlePage, name: subject, page, size, withReplies: true, replySize: size, sort: "spec.creationTime,desc"});
  const result = await readPublic(comments + "?" + query, signal);
  const items = await Promise.all(result.items.map(async comment => {
    let batch = comment.replies;
    const replies = [...(batch?.items || [])];
    while (batch?.hasNext) {
      const next = new URLSearchParams({page: batch.page + 1, size});
      batch = await readPublic(comments + "/" + encodeURIComponent(comment.metadata.name) + "/reply?" + next, signal);
      replies.push(...batch.items);
    }
    return friendsThread(comment, replies);
  }));
  return {items, total: result.total, hasMore: result.hasNext};
}
