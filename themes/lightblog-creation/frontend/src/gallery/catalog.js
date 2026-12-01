const data = document.querySelector('#project-data').content;
export const projects = Array.from(data.querySelectorAll('a'), entry => ({
  id: entry.dataset.guide ? 'project-guide' : 'post-' + entry.dataset.id,
  isGuide: Boolean(entry.dataset.guide),
  title: entry.textContent.trim(),
  author: entry.dataset.author,
  category: entry.dataset.category,
  summary: entry.dataset.summary,
  cover: entry.dataset.cover,
  url: entry.href,
  tags: Array.from(entry.querySelectorAll("i"), tag => tag.dataset.name)
}));

export function filterProjects(items, query = '') {
  const term = query.trim().toLocaleLowerCase();
  return items.filter(item => !term || [item.title, item.summary, item.author, item.category, ...item.tags].join(' ').toLocaleLowerCase().includes(term));
}
export function projectPage(items, page = 0, size = 12) {
  const limit = Math.max(1, Math.floor(size) || 12);
  const pages = Math.ceil(items.length / limit);
  const current = Math.max(0, Math.min(Math.floor(page) || 0, Math.max(0, pages - 1)));
  return {items:items.slice(current * limit, (current + 1) * limit), page:current, pages, total:items.length};
}
