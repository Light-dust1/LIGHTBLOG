export const categories = [
  {id: "all", label: ["全部记录", "All records"]},
  {id: "design", label: ["设计手记", "Design"]},
  {id: "feature", label: ["功能生长", "Features"]},
  {id: "engineering", label: ["幕后工程", "Engineering"]},
];

const chronicleCalendar = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Asia/Shanghai", year: "numeric", month: "2-digit", day: "2-digit",
});

export function chronicleDate(value) {
  const date = new Date(value);
  if (!value || !Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(chronicleCalendar.formatToParts(date).map(part => [part.type, part.value]));
  return [parts.year, parts.month, parts.day].join("-");
}

export function numberRecords(records) {
  return [...records].sort((a, b) => b.date.localeCompare(a.date) ||
    (b.sortSlug || b.slug).localeCompare(a.sortSlug || a.slug) || b.slug.localeCompare(a.slug))
    .map((entry, index) => ({
      ...entry,
      number: String(records.length - index).padStart(2, "0"),
      category: categories.some(item => item.id !== "all" && item.id === entry.kind) ? entry.kind : "feature"
    }));
}

export function localizedRecord(original, translated, lang) {
  const english = lang === "en" && translated;
  const title = english?.title || original.title;
  const summary = english?.summary || original.summary;
  return {
    ...original, title, summary,
    titleZh: original.title, titleEn: translated?.title,
    excerptZh: original.summary, excerptEn: translated?.summary,
    shortZh: original.short, shortEn: translated?.short,
    shortTitle: (english ? translated.short : original.short) || title,
    note: (english ? translated.note : original.note) || summary,
    alt: english?.alt || original.alt || title,
    caption: english?.caption || original.caption,
    quote: english?.quote || original.quote,
    credit: english?.credit || original.credit
  };
}
