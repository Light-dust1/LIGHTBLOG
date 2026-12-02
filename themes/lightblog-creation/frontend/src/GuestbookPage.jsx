import clsx from "clsx";
import { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import EmojiPicker from "./EmojiPicker";
import { appendEmojiToText } from "./emojiInput";
import { loadGuestbookViewer, loadGuestNotes, moderateGuestNote } from "./guestNotes";

const GUESTBOOK_MESSAGE_MAX_LENGTH = 300;
const cardTone = (item) => item.isAdminUser ? "admin" : item.isLoginUser ? "login" : "guest";

function GuestbookPage({ subject }) {
  const [viewer, setViewer] = useState(null);
  const [items, setItems] = useState([]);
  const [page, setPage] = useState(1);
  const [managedList, setManagedList] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [pending, setPending] = useState(Boolean(subject));
  const [content, setContent] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState("");
  const [moderating, setModerating] = useState(false);
  const [moderationError, setModerationError] = useState("");
  const operation = useRef(null);
  const canManage = viewer?.canManage === true;
  const canModerate = canManage && managedList;
  const displayName = viewer?.displayName;
  const loading = pending && items.length === 0;
  const loadingMore = pending && items.length > 0;
  const onPickEmoji = emoji => setContent(value => appendEmojiToText(value, emoji, GUESTBOOK_MESSAGE_MAX_LENGTH));

  useEffect(() => {
    const abort = new AbortController();
    let active = true;
    const timeout = setTimeout(() => abort.abort(), 5000);
    loadGuestbookViewer(abort.signal).then(result => {
      if (!active) return;
      // Public and moderation pages have different offsets when some notes are hidden.
      if (result.canManage) setPage(1);
      setViewer(result);
    }).finally(() => clearTimeout(timeout));
    return () => {
      active = false;
      clearTimeout(timeout);
      abort.abort();
      operation.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!subject) return;
    const abort = new AbortController();
    setPending(true);
    setError("");
    loadGuestNotes(subject, page, abort.signal, canManage).then(result => {
      if (abort.signal.aborted) return;
      setItems(previous => page === 1 ? result.items : [...previous, ...result.items]);
      setManagedList(canManage);
      setHasMore(result.hasMore);
    }).catch(() => {
      if (!abort.signal.aborted) {
        setError("加载留言失败，请重试。");
        setHasMore(false);
      }
    }).finally(() => {
      if (!abort.signal.aborted) setPending(false);
    });
    return () => abort.abort();
  }, [subject, page, attempt, canManage]);

  async function moderate(item, action) {
    if (!canModerate || operation.current || pending) return;
    if (action === "delete" && !window.confirm("确定删除这张小纸条？")) return;
    const abort = new AbortController();
    operation.current = abort;
    setModerating(true);
    setModerationError("");
    try {
      await moderateGuestNote(item, action, abort.signal);
      if (abort.signal.aborted) return;
      const isRoot = item.parentId === 0;
      setItems(previous => previous.filter(entry => isRoot ? entry.rootId !== item.id : entry.id !== item.id));
      // Deleting a root changes subsequent page offsets. Reload from the first page.
      if (isRoot && action === "delete") {
        setPage(1);
        setAttempt(value => value + 1);
      }
    } catch {
      if (!abort.signal.aborted) setModerationError("操作失败，请稍后重试。");
    } finally {
      operation.current = null;
      if (!abort.signal.aborted) setModerating(false);
    }
  }
  return (
    <section
      className="relative min-h-screen pb-28 pt-16 md:pt-20"
      style={{
        background:
          "linear-gradient(135deg, #FFF8E7 0%, #FFFDF5 45%, #EAF6FF 100%)",
      }}
    >
      <div className="relative mx-auto w-full max-w-[720px] px-4 md:px-6">
        <p className="text-[10px] font-semibold uppercase tracking-[0.35em] text-[#FF8FAB]">
          Guest Notes
        </p>
        <h1 className="mt-2 text-3xl font-black tracking-tight text-[#2B2B2B] md:text-4xl">
          <span className="text-[#FF8FAB]">✦</span> 留言小纸条
        </h1>
        <p className="mt-2 text-sm text-[#6B7280]">把想说的话贴在这里吧～</p>

        <form
          onSubmit={event => event.preventDefault()}
          className="relative z-20 mt-8 rounded-[20px] border border-[#F2E6C9] bg-white p-5 shadow-[0_12px_30px_rgba(255,143,171,0.12)] md:p-6"
        >
          {displayName ? (
            <p className="mb-3 text-sm font-semibold text-[#74C0FC]">
              以 {displayName} 身份留言
            </p>
          ) : (
            <>
              <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
                昵称
              </label>
              <input
                type="text"
                maxLength={12}
                defaultValue=""
                disabled
                placeholder="给自己取个名字吧"
                className="mb-4 w-full rounded-xl border border-[#F2E6C9] bg-[#FFFBF5] px-4 py-3 text-base text-[#2B2B2B] outline-none focus:border-[#FFD43B]"
              />
            </>
          )}
          <label className="mb-1 block text-xs font-semibold text-[#6B7280]">
            留言
          </label>
          <textarea
            value={content}
            readOnly
            maxLength={GUESTBOOK_MESSAGE_MAX_LENGTH}
            rows={4}
            required
            disabled
            placeholder="留言区暂时维护中，已暂停提交。"
            className="w-full resize-y rounded-xl border border-[#F2E6C9] bg-[#FFFBF5] px-4 py-3 text-base leading-relaxed text-[#2B2B2B] outline-none focus:border-[#FFD43B]"
          />
          <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs font-semibold text-[#8A7C74]">
              {content.length}/{GUESTBOOK_MESSAGE_MAX_LENGTH}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <EmojiPicker onPick={onPickEmoji} />
              <button
                type="submit"
                disabled
                className="inline-flex min-h-[44px] flex-1 items-center justify-center rounded-full border-2 border-[#FFD43B] bg-gradient-to-r from-[#FFFDF5] to-[#FFF8E7] px-6 py-3 text-sm font-bold text-[#2B2B2B] shadow-[0_8px_24px_rgba(255,212,59,0.25)] transition hover:border-[#FF8FAB] hover:shadow-[0_10px_28px_rgba(255,143,171,0.2)] disabled:opacity-60 sm:flex-none"
              >
                暂停提交
              </button>
            </div>
          </div>
          <p className="mt-3 text-sm font-semibold text-[#E67700]">
              留言区暂时维护中，已暂停提交。
          </p>
          {error && (
            <p className="mt-3 text-sm text-[#E67700]">{error} <button type="button" onClick={() => setAttempt(value => value + 1)}>重试</button></p>
          )}
        </form>

        <div className="mt-10 space-y-4">
          {moderationError && <p className="text-sm text-[#E67700]" role="alert">{moderationError}</p>}
          {loading && (
            <p className="text-sm text-[#6B7280]">加载留言中…</p>
          )}
          {!loading && !error && items.length === 0 && (
            <div className="rounded-[18px] border border-dashed border-[#F2E6C9] bg-white/80 px-4 py-10 text-center text-sm text-[#6B7280]">
              还没有留言，来贴第一张小纸条吧 ✦
            </div>
          )}
          {items.map((item) => {
            const tone = cardTone(item);
            const visible = item.status === "visible";
            const diagnostics = canModerate && [
              !visible && `状态: ${item.status}`,
              item.ipMasked && `IP ${item.ipMasked}`,
              item.uaPrefix && `UA ${item.uaPrefix}…`,
            ].filter(Boolean).join(" · ");
            return (
              <article
                key={item.id}
                data-guest-note={item.id}
                className={clsx(
                  "relative rounded-[18px] border p-5 shadow-[0_8px_24px_rgba(255,143,171,0.1)]",
                  tone === "guest" && "border-[#FFE066]/60 bg-[#FFF9DB]",
                  tone === "login" && "border-[#A5D8FF]/60 bg-[#E7F5FF]",
                  tone === "admin" && "border-[#FFC9C9]/70 bg-[#FFF0F6]"
                )}
              >
                {canModerate && (
                  <div className="absolute right-3 top-3 flex gap-2">
                    {visible && (
                      <button type="button" disabled={moderating || pending} onClick={() => moderate(item, "hide")}
                        className="rounded-lg border border-[#F2E6C9] bg-white/90 px-2 py-1 text-[10px] font-semibold text-[#6B7280] hover:text-[#FF8FAB]">隐藏</button>
                    )}
                    <button type="button" disabled={moderating || pending} onClick={() => moderate(item, "delete")}
                      className="rounded-lg border border-[#FFC9C9] bg-white/90 px-2 py-1 text-[10px] font-semibold text-[#C92A2A]">删除</button>
                  </div>
                )}
                <p className="pr-20 text-base font-bold text-[#2B2B2B]">
                  {item.nickname}
                  {item.isAdminUser && (
                    <span className="ml-2 text-xs font-normal text-[#FF8FAB]">
                      站长
                    </span>
                  )}
                </p>
                <p className="mt-3 whitespace-pre-wrap break-words text-[15px] leading-relaxed text-[#2B2B2B]">
                  {item.content}
                </p>
                <p className="mt-4 text-xs text-[#6B7280]">
                  {item.nickname} · {item.ipRegion || "未知地区"} · {item.createdAt}
                </p>
                {diagnostics && (
                  <p data-guest-note-diagnostics className={clsx("mt-2 text-[10px]",
                    visible ? "text-[#ADB5BD]" : "uppercase tracking-wider text-[#9775FA]")}>{diagnostics}</p>
                )}
              </article>
            );
          })}
        </div>

        {hasMore && !loading && (
          <button
            type="button"
            disabled={loadingMore || moderating || canManage !== managedList}
            onClick={() => setPage(current => current + 1)}
            className="mt-8 min-h-[44px] w-full rounded-full border border-[#F2E6C9] bg-white px-6 py-3 text-sm font-semibold text-[#2B2B2B] shadow-sm hover:border-[#74C0FC] disabled:opacity-60"
          >
            {loadingMore ? "加载中…" : "加载更多"}
          </button>
        )}
      </div>
    </section>
  );
};

export function mountView() {
  const host = document.querySelector("[data-guestbook]");
  if (!host) return;
  const root = createRoot(host);
  root.render(<GuestbookPage subject={host.dataset.subject} />);
  return () => root.unmount();
}
