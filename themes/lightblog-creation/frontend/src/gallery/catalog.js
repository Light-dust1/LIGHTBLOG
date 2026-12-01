import {guide} from './guide.js';

const data = document.querySelector('#project-data').content;
const guideImages = data.querySelector('[data-guide]').dataset;
const articles = Array.from(data.querySelectorAll('[data-id]'), entry => ({
  id: 'post-' + entry.dataset.id,
  endpoint: entry.dataset.endpoint,
  title: entry.textContent.trim(),
  author: entry.dataset.author,
  category: entry.dataset.category,
  summary: entry.dataset.summary,
  cover: entry.dataset.cover,
  url: new URL(entry.getAttribute('href'), document.baseURI).href,
  tags: Array.from(entry.querySelectorAll("i"), tag => tag.dataset.name)
}));
export const projects = [{...guide, cover: guideImages.cover, preview: guideImages.preview}, ...articles];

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
