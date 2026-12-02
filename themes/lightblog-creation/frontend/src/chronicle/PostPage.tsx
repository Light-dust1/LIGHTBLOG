import {useEffect, useMemo, useRef, useState} from "react";
import {useI18n} from "./I18nContext";
import {pageHref, postEndpoint} from "./routes";
import {openProseFragment, prepareProse, readingMinutes} from "./prose";
import {chronicleDate} from "./records";

type PublicPost = {
  metadata: {name: string; annotations?: Record<string, string>; creationTimestamp: string};
  spec: {title: string; publishTime?: string; categories?: string[]};
  content?: {content: string};
  status: {permalink: string; lastModifyTime?: string};
  stats?: {visit?: number};
};

function usePost(posts: string, name: string | null | undefined, retry: number) {
  const endpoint = postEndpoint(posts, name);
  const [result, setResult] = useState<{endpoint: string; post?: PublicPost; failed?: boolean}>();
  useEffect(() => {
    if (!endpoint) return;
    const request = new AbortController();
    async function load() {
      try {
        const response = await fetch(endpoint, {
          signal: request.signal,
          credentials: "omit",
          cache: "no-store",
          headers: {Accept: "application/json"},
        });
        if ([401, 403, 404].includes(response.status)) {
          if (!request.signal.aborted) setResult({endpoint});
          return;
        }
        if (!response.ok) throw new Error(String(response.status));
        const post = await response.json();
        if (!request.signal.aborted) setResult({endpoint, post});
      } catch {
        if (!request.signal.aborted) setResult({endpoint, failed: true});
      }
    }
    load();
    return () => request.abort();
  }, [endpoint, retry]);
  return {loading: Boolean(endpoint && endpoint !== result?.endpoint), ...(endpoint === result?.endpoint ? result : {})};
}

function prepare(post?: PublicPost) {
  return post && prepareProse(post.content?.content || "", new URL(post.status.permalink, location.origin).href);
}

function Prose({body, lang, hash}: {body: DocumentFragment; lang: string; hash: string}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const root = ref.current!;
    root.replaceChildren(body.cloneNode(true));
    const timers = new Set<number>();
    const copy = lang === "zh" ? "复制" : "Copy";
    const codeBlocks: {pre: HTMLPreElement; code: HTMLElement}[] = [];
    let active = true;
    for (const pre of root.querySelectorAll("pre")) {
      const code = pre.querySelector("code");
      const text = (code || pre).textContent || "";
      if (code) codeBlocks.push({pre, code});
      const button = document.createElement("button");
      button.className = "code-copy-btn";
      button.type = "button";
      button.textContent = copy;
      let reset: number;
      button.onclick = async () => {
        try {
          await navigator.clipboard.writeText(text);
          button.textContent = lang === "zh" ? "已复制" : "Copied!";
        } catch {
          button.textContent = lang === "zh" ? "请选中代码复制" : "Select the code to copy";
        }
        if (!button.isConnected) return;
        window.clearTimeout(reset);
        timers.delete(reset);
        reset = window.setTimeout(() => { button.textContent = copy; timers.delete(reset); }, 2000);
        timers.add(reset);
      };
      pre.style.position = "relative";
      pre.append(button);
    }
    if (codeBlocks.length) {
      import("highlight.js").then(({default: hljs}) => {
        if (!active) return;
        for (const {pre, code} of codeBlocks) {
          hljs.highlightElement(code);
          const language = code.className;
          pre.classList.toggle("code-output",
            /language-(plaintext|text|output|none)\b/.test(language) || !/language-/.test(language));
        }
      }, () => { /* The article and copy controls remain available without highlighting. */ });
    }
    return () => {
      active = false;
      timers.forEach(id => window.clearTimeout(id));
    };
  }, [body, lang]);
  useEffect(() => { openProseFragment(ref.current!, hash); }, [body, lang, hash]);
  return <div ref={ref} className={"post-body prose i18n-" + lang} />;
}

export function ChroniclePost({name, posts, category, hash}: {name: string | null; posts: string; category?: string; hash: string}) {
  const {lang, t} = useI18n();
  const zh = lang === "zh";
  const [retry, setRetry] = useState(0);
  const result = usePost(posts, name, retry);
  const original = result.post && (!category || result.post.spec.categories?.includes(category)) ? result.post : undefined;
  const translation = original?.metadata.annotations?.["lightblog.run/chronicle-translation"];
  const english = usePost(posts, !zh && translation !== name ? translation : null, retry);
  const source = useMemo(() => prepare(original), [original]);
  const translated = useMemo(() => prepare(english.post), [english.post]);
  const back = <a className="post-back" data-chronicle-link="" href={pageHref("articles")}>← {t("navArticle")}</a>;
  if (result.loading || english.loading) return <div className="archive-route-placeholder" aria-busy="true" />;
  if (result.failed) return <div className="page-main-inner"><p className="page-lead">{zh ? "文章暂时无法读取。" : "The article could not be loaded."}</p>
    <button type="button" onClick={() => setRetry(n => n + 1)}>{zh ? "重试" : "Retry"}</button> {back}</div>;
  if (!original || !source) return <div className="page-main-inner"><p className="page-lead">{zh ? "未找到文章。" : "Post not found."}</p>{back}</div>;
  const date = chronicleDate(original.spec.publishTime || original.metadata.creationTimestamp);
  const modified = chronicleDate(original.status.lastModifyTime);
  return <article className="page-main-inner post-page">
    {back}
    <header className="post-header">
      <h1 className="post-title">{english.post?.spec.title || original.spec.title}</h1>
      <div className="post-meta article-meta">
        <span>{modified && modified > date ? date + " / 修改于 " + modified : date}</span>
        <span>{source.words} {t("metaWords")}</span><span>{original.stats?.visit ?? 0} {t("metaReads")}</span>
        <span>{t("metaMinutes")} {readingMinutes(source.words)} {t("metaMinSuffix")}</span>
      </div>
    </header>
    {english.failed && <p role="status">The translation could not be loaded. <button type="button" onClick={() => setRetry(n => n + 1)}>Retry</button></p>}
    <Prose body={(translated || source).fragment} lang={lang} hash={hash} />
  </article>;
}
