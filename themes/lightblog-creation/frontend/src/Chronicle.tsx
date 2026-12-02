import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ArrowDown, ArrowDownUp, ArrowRight, ArrowUpRight, Bookmark, Check, ChevronDown, FileText, Search, X } from 'lucide-react';
import { motion, useReducedMotion, useScroll } from 'motion/react';
import { createRoot } from "react-dom/client";

import { I18nProvider, useI18n } from "./chronicle/I18nContext";
import { ChronicleLayout } from "./chronicle/Layout";
import { ArticleDirectory, ArchiveTimeline } from "./chronicle/ListPages";
import { ChroniclePost } from "./chronicle/PostPage";
import {isPostName, pageHref, readChronicleRoute} from "./chronicle/routes";

import {categories, numberRecords, localizedRecord} from "./chronicle/records";
import {RecordSnapshot, ReadingTime} from "./chronicle/RecordMedia";

const data = document.querySelector<HTMLTemplateElement>("#chronicle-data");
const content = data.content;
const originals = numberRecords(Array.from(content.querySelectorAll("a")).map(node => ({
  ...node.dataset,
  slug: node.dataset.id,
  href: pageHref("post", node.dataset.id),
  translation: node.dataset.translation,
  visits: Number(node.dataset.visits || 0),
  title: node.querySelector("span").textContent,
  summary: node.dataset.summary || "",
  date: node.dataset.date || "",
  tags: [...node.querySelectorAll("i")].map(tag => tag.dataset.name),
})));
const translationIds = [...new Set(originals.map(entry => entry.translation).filter(isPostName))];

function HomePage({entries: chronicleEntries, waitingForTranslations}) {
  const { lang } = useI18n();
  const zh = lang === 'zh';
  const languageIndex = zh ? 0 : 1;
  const reducedMotion = useReducedMotion();
  const [category, setCategory] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [oldestFirst, setOldestFirst] = useState(false);
  const [activeSlug, setActiveSlug] = useState(chronicleEntries[0]?.slug ?? '');
  const timelineRef = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({ target: timelineRef, offset: ['start center', 'end center'] });
  const visible = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    const items = chronicleEntries.filter(entry => (category === 'all' || entry.category === category)
      && (!search || [entry.titleZh, entry.titleEn, entry.shortZh, entry.shortEn, entry.excerptZh, entry.excerptEn, entry.date, ...entry.tags].join(' ').toLocaleLowerCase().includes(search)));
    return oldestFirst ? items.reverse() : items;
  }, [chronicleEntries, category, query, oldestFirst]);

  useEffect(() => {
    const records = timelineRef.current?.querySelectorAll<HTMLElement>('[data-record]');
    setActiveSlug(visible[0]?.slug ?? '');
    const observer = new IntersectionObserver(entries => {
      const entry = entries.find(item => item.isIntersecting);
      if (entry) setActiveSlug((entry.target as HTMLElement).dataset.record ?? '');
    }, { rootMargin: '-16% 0px -55% 0px' });
    records?.forEach(record => observer.observe(record));
    return () => observer.disconnect();
  }, [visible]);

  function jumpTo(slug: string) {
    setActiveSlug(slug);
    document.getElementById(slug)?.scrollIntoView({ behavior: reducedMotion ? 'instant' : 'smooth', block: 'start' });
  }

  const firstDate = chronicleEntries.at(-1)?.date ?? '';
  const lastDate = chronicleEntries[0]?.date ?? '';
  const activeEntry = visible.find(entry => entry.slug === activeSlug) ?? visible[0];

  return (
    <div className="chronicle" hidden={waitingForTranslations}>
      <section className="chronicle-intro" aria-labelledby="chronicle-title">
        <div className="chronicle-kicker"><span className="archive-status-dot" />THE TIME ARCHIVE<span className="chronicle-issue">VOL. 03 / {data.dataset.site}</span></div>
        <div className="chronicle-intro-line">
          <div><p className="chronicle-overline">{zh ? '一座小站的生长切片' : 'A small website, a growing story'}</p>
            <h1 id="chronicle-title">{zh ? '创造纪事' : 'The Chronicle'}<span className="chronicle-title-dot">.</span></h1>
          </div>
          <div className="chronicle-intro-copy"><span className="chronicle-script">Every little step.</span>
            <p>{zh ? <>从一个想法，到一处可以停留的地方。<br />那些试过的、改过的、终于实现的，都在这里。</> : <>From an idea to a place to stay.<br />The experiments, revisions, and things that finally worked.</>}</p>
            <a href="#records">{zh ? '翻开档案' : 'Open the archive'}<ArrowDown size={16} /></a>
          </div>
        </div>
        <div className="chronicle-colophon">
          <span><strong>{String(chronicleEntries.length).padStart(2, '0')}</strong>{zh ? '篇成长记录' : 'growth records'}</span>
          <span><FileText size={15} />{zh ? '始于' : 'Since'} {firstDate.replaceAll('-', '.')}</span>
          <span className="chronicle-colophon-last">{zh ? '最近一页' : 'Latest entry'}<time dateTime={lastDate}>{lastDate.replaceAll('-', '.')}</time></span>
          <span className="chronicle-ongoing"><span className="archive-status-dot" />{zh ? '未完待续' : 'Still in progress'}</span>
        </div>
      </section>

      <section id="records" className="chronicle-records" aria-label={zh ? '成长时间轴' : 'Growth timeline'}>
        <div className="chronicle-toolbar">
          <div className="chronicle-filters" role="group" aria-label={zh ? '记录分类' : 'Filter records'}>
            {categories.map(item => <button key={item.id} type="button" aria-pressed={category === item.id}
              onClick={() => setCategory(item.id)}>{item.label[languageIndex]}<span>{chronicleEntries.filter(entry => item.id === 'all' || entry.category === item.id).length}</span></button>)}
          </div>
          <div className="chronicle-tools">
            <label className="chronicle-search"><Search size={16} /><input type="search" value={query}
              onChange={event => setQuery(event.target.value)} placeholder={zh ? '查找记录' : 'Find a record'}
              aria-label={zh ? '搜索时间轴记录' : 'Search timeline records'} />
              {query && <button className="archive-icon-button" type="button" onClick={() => setQuery('')}
                title={zh ? '清空搜索' : 'Clear search'} aria-label={zh ? '清空搜索' : 'Clear search'}><X size={14} /></button>}
            </label>
            <button className="archive-icon-button" type="button" onClick={() => setOldestFirst(value => !value)}
              aria-pressed={oldestFirst} title={zh ? (oldestFirst ? '当前最早优先，切换为最新优先' : '当前最新优先，切换为最早优先') : (oldestFirst ? 'Oldest first; switch to newest' : 'Newest first; switch to oldest')}
              aria-label={zh ? '切换时间排序' : 'Reverse chronological order'}><ArrowDownUp size={17} /></button>
          </div>
        </div>

        <p className="archive-sr-only" aria-live="polite">{zh ? `共 ${visible.length} 条记录` : `${visible.length} records`}</p>
        <div className="chronicle-body">
          <div className="chronicle-timeline" ref={timelineRef}>
            {visible.length > 0 && <div className="chronicle-track" aria-hidden="true"><motion.div style={{ scaleY: scrollYProgress }} /></div>}
            {visible.map((entry, index) => {
              const active = activeSlug === entry.slug;
              const categoryLabel = categories.find(item => item.id === entry.category)?.label[languageIndex];
              return (
                <article key={entry.slug} id={entry.slug} data-record={entry.slug}
                  className={`chronicle-record chronicle-record--${entry.category} ${active ? 'is-current' : ''}`}>
                  <div className="record-date"><span className="record-year">{entry.date.slice(0, 4)}</span>
                    <time dateTime={entry.date}>{entry.date.slice(5).replace('-', '.')}</time>
                    <span className="record-number">NO. {entry.number}</span>
                  </div>
                  <span className="record-point" aria-hidden="true"><span /></span>
                  <motion.div className="record-content" initial={false}
                    whileInView={reducedMotion ? {} : { y: [12, 0] }}
                    viewport={{ once: true, amount: 0.12 }} transition={{ duration: 0.5 }}>
                    <div className="record-eyebrow"><span>{categoryLabel}</span><span className="record-file-id">ARCHIVE / {entry.number}</span>
                      {index === 0 && !oldestFirst && category === 'all' && !query && <span className="record-latest">{zh ? '最新一页' : 'LATEST'}</span>}
                    </div>
                    <h2><a data-chronicle-link="" href={entry.href}>{entry.shortTitle}</a></h2>
                    <p className="record-summary">{entry.note}</p>
                    {entry.snapshot && <RecordSnapshot entry={entry} />}
                    <ul className="record-tags" aria-label={zh ? '涉及主题' : 'Topics'}>{entry.tags.map(tag => <li key={tag}>{tag}</li>)}</ul>
                    <details className="record-notes">
                      <summary><Bookmark size={14} />{zh ? '这一页的笔记' : 'Notes from this page'}<ChevronDown size={14} /></summary>
                      <p>{entry.summary}</p>
                    </details>
                    <div className="record-bottom"><span><Check size={13} />{zh ? '已收录' : 'Archived'}<ReadingTime name={entry.slug} base={data.dataset.posts} zh={zh} /></span>
                      <a data-chronicle-link="" href={entry.href}>{zh ? '阅读完整记录' : 'Read the full story'}<ArrowUpRight size={16} /></a>
                    </div>
                  </motion.div>
                </article>
              );
            })}
            {visible.length === 0 && <div className="chronicle-empty"><Search size={28} /><h2>{zh ? '还没有这一页' : 'No matching records'}</h2>
              <p>{zh ? '换一个关键词，或回到全部记录。' : 'Try another keyword or return to all records.'}</p>
              <button type="button" onClick={() => { setCategory('all'); setQuery(''); }}>{zh ? '查看全部记录' : 'Show all records'}<ArrowRight size={16} /></button>
            </div>}
            {visible.length > 0 && <div className="chronicle-end"><span /><p>{zh ? (oldestFirst ? '下一页，还在慢慢写。' : '故事，从这里开始。') : (oldestFirst ? 'The next page is still being written.' : 'This is where it began.')}</p><small>TO BE CONTINUED</small></div>}
          </div>
          <aside className="chronicle-index" aria-label={zh ? '档案索引' : 'Archive index'}>
            <div className="chronicle-index-top"><Bookmark size={16} /><span>{zh ? '阅览索引' : 'READING INDEX'}</span><span>{String(visible.length).padStart(2, '0')}</span></div>
            <p className="chronicle-index-date">{activeEntry?.date.slice(0, 4) ?? '—'}<span>/ {activeEntry?.date.slice(5, 7) ?? '—'}</span></p>
            <div className="chronicle-index-links">{visible.map(entry => <button key={entry.slug} type="button"
              aria-current={activeSlug === entry.slug ? 'location' : undefined} onClick={() => jumpTo(entry.slug)}>
              <span>{entry.number}</span><span>{entry.shortTitle}</span>
            </button>)}</div>
            <div className="chronicle-index-foot"><span>{zh ? '收集微小的进步' : 'Collecting little steps'}</span><span>EST. {firstDate.slice(0, 4)}</span></div>
            <div className="chronicle-marginalia"><span className="chronicle-marginalia-mark">“</span>
              <p>{zh ? '不急着抵达，\n也别忘了记录。' : 'Take your time.\nKeep a little record.'}</p>
              <span>— {zh ? '写在页边' : 'A margin note'}</span>
            </div>
          </aside>
        </div>
      </section>
    </div>
  );
}

function ChroniclePages({view}) {
  const {lang} = useI18n();
  const [translations, setTranslations] = useState(null);
  const needsTranslations = view === "home" || lang === "en";
  useEffect(() => {
    if (!needsTranslations || !translationIds.length) {
      setTranslations(null);
      return;
    }
    const abort = new AbortController();
    const timeout = window.setTimeout(() => abort.abort(), 8000);
    let active = true;
    const items = new Map();
    async function loadTranslations() {
      for (let i = 0; i < translationIds.length && !abort.signal.aborted; i += 32) {
        const batch = translationIds.slice(i, i + 32);
        const url = new URL(data.dataset.posts, location.origin);
        url.searchParams.set("fieldSelector", "metadata.name=(" + batch.join(",") + ")");
        url.searchParams.set("size", String(batch.length));
        try {
          const response = await fetch(url, {signal: abort.signal, credentials: "omit", cache: "no-store"});
          if (!response.ok) continue;
          const batchResult = await response.json();
          for (const post of batchResult.items) {
            const fields = post.metadata.annotations || {};
            items.set(post.metadata.name, {
              title: post.spec.title, summary: post.status.excerpt,
              short: fields["lightblog.run/chronicle-short"], note: fields["lightblog.run/chronicle-note"],
              alt: fields["lightblog.run/chronicle-alt"], caption: fields["lightblog.run/chronicle-caption"],
              quote: fields["lightblog.run/chronicle-quote"], credit: fields["lightblog.run/chronicle-credit"]
            });
          }
        } catch {
          // A failed batch leaves its original articles available.
        }
      }
      window.clearTimeout(timeout);
      if (active) setTranslations(items);
    }
    void loadTranslations();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      abort.abort();
    };
  }, [needsTranslations]);
  const entries = useMemo(() => originals.map(entry =>
    localizedRecord(entry, translations?.get(entry.translation), lang)), [lang, translations]);
  const waitingForTranslations = lang === "en" && translationIds.length > 0 && !translations;
  const placeholder = waitingForTranslations && <div className="archive-route-placeholder" aria-busy="true" />;
  if (view === "home") return <>{placeholder}
    <HomePage entries={entries} waitingForTranslations={waitingForTranslations} />
  </>;
  if (waitingForTranslations) return placeholder;
  return view === "archives" ? <ArchiveTimeline entries={entries} /> :
    <ArticleDirectory entries={entries} posts={data.dataset.posts} />;
}

function ChronicleApp() {
  const [route, setRoute] = useState(readChronicleRoute);
  useEffect(() => {
    const syncRoute = () => setRoute(readChronicleRoute());
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = "manual";
    window.addEventListener("popstate", syncRoute);
    window.addEventListener("hashchange", syncRoute);
    return () => {
      history.scrollRestoration = previousRestoration;
      window.removeEventListener("popstate", syncRoute);
      window.removeEventListener("hashchange", syncRoute);
    };
  }, []);

  function followLink(event: MouseEvent) {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (!(event.target instanceof Element)) return;
    const link = event.target.closest<HTMLAnchorElement>("a[data-chronicle-link]");
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname !== location.pathname) return;
    event.preventDefault();
    if (url.href === location.href) return;
    history.pushState(null, "", url);
    setRoute(readChronicleRoute(url.href));
  }

  return <ChronicleLayout view={route.view} entry={route.entry} site={data.dataset.site} home={data.dataset.home} onClick={followLink}>
    {route.view === "post"
      ? <ChroniclePost key={route.entry} name={route.entry} hash={route.hash} posts={data.dataset.posts} category={data.dataset.category} />
      : <ChroniclePages view={route.view} />}
  </ChronicleLayout>;
}

createRoot(document.querySelector("#chronicle-root")).render(
  <I18nProvider><ChronicleApp /></I18nProvider>
);
