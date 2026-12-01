import { Fragment, useMemo } from "react";
import { useI18n } from "./I18nContext";
import { useCardRandom } from "./useCardRandom";

type Entry = {
  slug: string;
  href: string;
  title: string;
  date: string;
  summary: string;
  visits: number;
};

export function ArchiveTimeline({ entries }: { entries: Entry[] }) {
  const { t } = useI18n();
  const years = useMemo(() => {
    const groups = new Map<string, Entry[]>();
    for (const entry of entries) {
      const year = entry.date.slice(0, 4);
      if (!groups.has(year)) groups.set(year, []);
      groups.get(year)!.push(entry);
    }
    return [...groups];
  }, [entries]);
  useCardRandom([entries.length]);
  return <div className="page-main-inner page-art page-art--neat">
    <h1 className="page-title page-title--art">{t("archiveTitle")}</h1>
    <p className="page-lead">{t("archiveLead")}</p>
    <div className="archive-timeline">{years.map(([year, posts]) =>
      <Fragment key={year}>
        <div className="timeline-year"><span>{year}</span></div>
        {posts.map(entry => <div key={entry.slug} className="timeline-item">
          <a href={entry.href} className="timeline-card moment"><div className="row">
            <span className="timeline-date">{entry.date.slice(5)}</span>
            <span className="timeline-title">{entry.title}</span>
            <span className="timeline-tag">{t("tagDone")}</span>
          </div></a>
        </div>)}
      </Fragment>
    )}</div>
  </div>;
}

export function ArticleDirectory({ entries }: { entries: Entry[] }) {
  const { t } = useI18n();
  return <div className="page-main-inner">
    <h1 className="page-title">{t("articlesTitle")}</h1>
    <div className="article-list">{entries.map(entry =>
      <a key={entry.slug} href={entry.href} className="article-card">
        <h2>{entry.title}</h2><p className="excerpt">{entry.summary}</p>
        <div className="article-meta">
          <span>{entry.date}</span><span>{entry.visits} {t("metaReads")}</span>
        </div>
      </a>
    )}</div>
  </div>;
}
