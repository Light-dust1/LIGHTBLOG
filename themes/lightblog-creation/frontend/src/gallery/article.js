import {codeExample, escapeHTML, safeURL} from './detail.js';

const formatting = new Set('p strong b em i del s u code kbd sub sup mark blockquote ul ol li figure figcaption table caption thead tbody tr td th'.split(' '));
const omit = new Set('script style template noscript object iframe svg math form'.split(' '));

// Reconstruct editor content in the reader with only text, document formatting and media URLs.
export function articleSections(markup, permalink, summary) {
  const template = document.createElement('template');
  template.innerHTML = markup;
  const sections = [];
  let current = {title: '项目介绍', body: ''};
  let codeIndex = 0;
  function render(node) {
    if (node.nodeType === Node.TEXT_NODE) return escapeHTML(node.textContent);
    const tag = node.localName;
    if (!tag || omit.has(tag)) return '';
    if (tag === 'pre') return codeExample(node.textContent, codeIndex++);
    const children = () => Array.from(node.childNodes, render).join('');
    if (tag === 'a') {
      const url = safeURL(node.getAttribute('href'), permalink);
      return url ? `<a href="${escapeHTML(url)}" target="_blank" rel="noopener noreferrer">${children()}</a>` : children();
    }
    if (tag === 'img') {
      const url = safeURL(node.getAttribute('src'), permalink);
      return url ? `<img loading="lazy" src="${escapeHTML(url)}" alt="${escapeHTML(node.getAttribute('alt'))}">` : '';
    }
    if (tag === 'audio' || tag === 'video') {
      const source = node.getAttribute('src') || node.querySelector('source[src]')?.getAttribute('src');
      const url = safeURL(source, permalink);
      return url ? `<${tag} controls preload="none" src="${escapeHTML(url)}"></${tag}>` : '';
    }
    if (tag === 'br' || tag === 'hr') return `<${tag}>`;
    return formatting.has(tag) ? `<${tag}>${children()}</${tag}>` : children();
  }
  function append(node) {
    if (node.localName === 'div' || node.localName === 'section' || node.localName === 'article') {
      node.childNodes.forEach(append);
    } else if (/^h[1-6]$/.test(node.localName)) {
      if (current.body.trim() || sections.length || current.title !== '项目介绍') sections.push(current);
      current = {title: node.textContent.trim() || '项目介绍', body: ''};
    } else {
      current.body += render(node);
    }
  }
  template.content.childNodes.forEach(append);
  if (!sections.length && !current.body.trim()) current.body = `<p>${escapeHTML(summary)}</p>`;
  sections.push(current);
  return sections;
}

export async function loadArticle(project, signal) {
  const response = await fetch(project.endpoint, {signal, credentials: 'omit', headers: {Accept: 'application/json'}});
  if (!response.ok) throw new Error(String(response.status));
  const post = await response.json();
  const fields = post.metadata.annotations || {};
  const field = name => fields['lightblog.run/project-' + name];
  const url = name => safeURL(field(name), project.url);
  const demo = url('demo');
  return {...project, homepage: url('homepage'), source: url('source'), docs: url('docs'),
    license: field('license'), licenseUrl: url('license-url'), author: field('author') || project.author,
    publishedAt: (post.spec.publishTime || post.metadata.creationTimestamp || '').slice(0, 10),
    reviewedAt: field('reviewed-at')?.trim(), reviewScope: field('review-scope')?.trim(),
    coverCaption: field('cover-caption')?.trim(),
    demo: demo && {url: demo, label: field('demo-label') || '打开演示', note: field('demo-note'),
      kind: field('demo-kind') === 'video' ? 'video' : 'external'},
    sections: articleSections(post.content?.content || '', project.url, project.summary)};
}
