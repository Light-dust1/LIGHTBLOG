import { useEffect, useRef, useState } from "react";
import "./assistant.css";

export default function BlogAssistant({ site, avatar, articles, covers }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const feed = useRef(null);
  const [open,setOpen] = useState(false);
  const [mode,setMode] = useState("articles");
  const [query,setQuery] = useState("");
  const [messages,setMessages] = useState([]);
  useEffect(() => {
    if (!open) return;
    dialog.current.showModal();
    dialog.current.classList.add("is-open");
    document.body.classList.add("bai-app-open");
    input.current?.focus();
    return () => document.body.classList.remove("bai-app-open");
  },[open]);
  useEffect(() => { if (feed.current) feed.current.scrollTop = feed.current.scrollHeight; },[messages,mode]);
  function submit(e) {
    e.preventDefault();
    const text = query.trim();
    if (!text) return;
    const hits = articles.filter(article => article.label.toLocaleLowerCase().includes(text.toLocaleLowerCase()));
    setMessages(items => [...items,{text,hits}]);
    setQuery("");
  }
  return <div id="blog-ai-root">
    <button id="blog-ai-toggle" aria-expanded={open} aria-haspopup="dialog" onClick={() => setOpen(true)}>✦ 问问博客</button>
    <dialog ref={dialog} className="bai-overlay" aria-label="博客小精灵" onClose={() => {dialog.current.classList.remove("is-open");setOpen(false);}}>
      <button className="bai-backdrop" aria-label="关闭助手" onClick={() => dialog.current.close()}></button>
      <div className="bai-app">
        <aside className="bai-aside">
          <div className="bai-brand"><div className="bai-brand-mark"><img src={avatar} alt=""/></div><div className="bai-brand-text"><b>博客小精灵</b><span>{site}</span></div></div>
          <button className="bai-new-chat" onClick={() => {setMessages([]);setQuery("");setMode("articles");}}>＋ 新对话</button>
          <div className="bai-side-label">模式</div><div className="blog-ai-mode-tabs">
            {[["articles","找文章"],["gallery","画集"]].map(([id,label]) => <button type="button" key={id} className={"blog-ai-mode-tab"+(mode===id?" is-active":"")} aria-pressed={mode===id} onClick={() => setMode(id)}>{label}</button>)}
          </div>
          <div className="bai-side-label">当前页面</div><div className="bai-context-card"><b>首页</b><p>{site}</p></div>
        </aside>
        <div className="bai-main"><header className="bai-topbar"><div><h2>✦ 博客小精灵</h2><p>{mode==="articles" ? "按标题查找本站最近发布的文章" : "选择封面查看原图"}</p></div><span className="bai-topbar-spacer"/><button className="bai-win-close" aria-label="关闭窗口" onClick={() => dialog.current.close()}>✕</button></header>
          <div className="bai-body" ref={feed}><div id="blog-ai-messages" aria-live="polite">
            {mode==="gallery" ? covers.map(c=><a className="assistant-cover" key={c.index} href={c.src}><img src={c.src} alt={c.label}/>{c.label}</a>) : <>
              <div className="bai-msg bot"><span className="bai-msg-bubble">输入标题关键词，即可查找本站文章。</span></div>
              {messages.map(({text,hits},i)=><div key={i}><div className="bai-msg user"><span className="bai-msg-bubble">{text}</span></div><div className="bai-msg bot"><div className="bai-msg-bubble">{hits.length ? hits.map(a=><p key={a.href}><a href={a.href}>{a.label} ↗</a></p>) : "没有找到匹配的近期文章。"}</div></div></div>)}
            </>}
          </div></div>
          {mode==="articles" && <form className="bai-composer" onSubmit={submit}><div className="bai-composer-shell">
            <textarea ref={input} id="blog-ai-input" placeholder="输入标题关键词…" maxLength={2000} value={query} rows={1} onChange={e=>setQuery(e.target.value)}
              onKeyDown={e=>{if(e.key==="Enter" && !e.shiftKey && !e.nativeEvent.isComposing){e.preventDefault();e.currentTarget.form.requestSubmit();}}}/>
            <button id="blog-ai-send" disabled={!query.trim()}>发送</button></div>
            <div className="bai-composer-hint"><span>Enter 发送 · Shift+Enter 换行</span><span>{query.length} / 2000</span></div></form>}
        </div>
      </div>
    </dialog>
  </div>;
}
