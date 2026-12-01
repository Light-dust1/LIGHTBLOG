export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
export function renderProjectDetail(project) {
  const e = escapeHTML;
  const action = project.isGuide
    ? '<button type="button" class="text-action" data-guide-browse>浏览项目目录 →</button>'
    : `<a href="${e(project.url)}">阅读完整项目 ↗</a>`;
  return `<header class="reader-masthead"><div class="reader-file-label"><span>PROJECT FILE</span><span>${e(project.category)}</span></div>
    <div class="reader-overview"><div class="reader-lead"><h2 id="detail-title">${e(project.title)}</h2>
    <p class="detail-summary">${e(project.summary)}</p><div class="detail-links">${action}</div></div>
    <figure class="reader-preview"><img class="detail-cover" src="${e(project.cover)}" alt="" width="960" height="600"></figure></div>
    <dl class="reader-facts"><div><dt>作者</dt><dd>${e(project.author)}</dd></div><div><dt>栏目</dt><dd>${e(project.category)}</dd></div></dl></header>`;
}
