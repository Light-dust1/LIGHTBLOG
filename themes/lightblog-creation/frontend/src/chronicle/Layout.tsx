import { useLayoutEffect } from 'react';
import { ArrowLeft, ArrowUp, ArrowUpRight, Library, Languages } from 'lucide-react';
import { useI18n } from './I18nContext';
import {pageHref} from './routes';

export function ChronicleLayout({ view, entry, site, home, onClick, children }) {
  const { lang, toggleLang } = useI18n();
  const zh = lang === 'zh';

  useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.title = (zh ? '创造纪事 · 时光档案馆' : 'Chronicle · The Time Archive') + ' | ' + site;
  }, [view, entry, zh, site]);

  return (
    <div className="archive-site" onClick={onClick}>
      <a className="archive-skip" href="#archive-main">{zh ? '跳到正文' : 'Skip to content'}</a>
      <header className="archive-header">
        <a data-chronicle-link="" href={pageHref("home")} className="archive-brand" aria-label={zh ? '创造纪事首页' : 'Chronicle home'}>
          <span className="archive-brand-mark"><Library size={21} strokeWidth={1.5} /></span>
          <span><strong>{zh ? '创造纪事' : 'Chronicle'}</strong><small>{site} / ARCHIVE 03</small></span>
        </a>
        <nav aria-label={zh ? '档案馆导航' : 'Archive navigation'}>
          <a data-chronicle-link="" href={pageHref("home")} className={view === "home" ? "active" : undefined}
            aria-current={view === "home" ? "page" : undefined}>{zh ? '时光轴' : 'Timeline'}</a>
          <a data-chronicle-link="" href={pageHref("articles")} className={view === "articles" ? "active" : undefined}
            aria-current={view === "articles" ? "page" : undefined}>{zh ? '文章目录' : 'Articles'}</a>
          <a href={home} className="archive-home-link">{zh ? '返回主站' : 'Main site'}<ArrowUpRight size={14} /></a>
          <button className="archive-icon-button" onClick={toggleLang} type="button"
            title={zh ? 'Switch to English' : '切换到中文'} aria-label={zh ? 'Switch to English' : '切换到中文'}>
            <Languages size={18} />
          </button>
        </nav>
      </header>
      <main id="archive-main" tabIndex={-1}>{children}</main>
      <footer className="archive-footer">
        <div><a data-chronicle-link="" href={pageHref("home")} className="archive-footer-title">{zh ? '故事还在继续。' : 'Still becoming.'}</a>
          <p>{zh ? '把每一次小小的创造，留给未来回望。' : 'Keeping the little things we make, for the days ahead.'}</p>
        </div>
        <div className="archive-footer-links">
          <a href={home}><ArrowLeft size={15} />{site}</a>
          <button type="button" className="archive-icon-button"
            onClick={() => window.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' })}
            title={zh ? '回到顶部' : 'Back to top'} aria-label={zh ? '回到顶部' : 'Back to top'}><ArrowUp size={18} /></button>
        </div>
      </footer>
    </div>
  );
}
