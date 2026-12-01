const comments = "/apis/api.halo.run/v1alpha1/comments";

async function readPage(url, signal) {
  const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Could not load public comments");
  return response.json();
}

function note(item) {
  const date = item.spec.creationTime || item.metadata.creationTimestamp;
  return {
    id: item.metadata.name,
    nickname: item.owner?.displayName || "访客",
    content: item.spec.raw || new DOMParser().parseFromString(item.spec.content || "", "text/html").body.textContent,
    createdAt: date ? new Date(date).toLocaleString("zh-CN") : "",
    isLoginUser: item.owner?.kind === "User"
  };
}

export async function loadGuestNotes(name, page, signal) {
  const query = new URLSearchParams({
    group: "content.halo.run", version: "v1alpha1", kind: "SinglePage", name,
    page, size: 20, withReplies: true, replySize: 20
  });
  const result = await readPage(comments + "?" + query, signal);
  const threads = await Promise.all(result.items.map(async item => {
    const items = [note(item), ...(item.replies?.items || []).map(note)];
    let replies = item.replies;
    while (replies?.hasNext) {
      const next = new URLSearchParams({ page: replies.page + 1, size: 20 });
      replies = await readPage(comments + "/" + encodeURIComponent(item.metadata.name) + "/reply?" + next, signal);
      items.push(...replies.items.map(note));
    }
    return items;
  }));
  return { items: threads.flat(), hasMore: result.hasNext };
}
