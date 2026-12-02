import {configure, serverURL} from './transport.mjs';

const root = document.querySelector('#post-comment #waline-wrap[data-blog-comment]');

async function load() {
  const {init, haloUser, renderMarkdown} = await import('./waline-halo.mjs');
  const {commentKind, commentName, comments, userEndpoint, login, logout, profile, trackers, avatar} = root.dataset;
  const data = await fetch(userEndpoint, {headers: {Accept: 'application/json'}})
    .then(response => response.ok ? response.json() : null).catch(() => null);
  const account = data?.user;
  const user = account?.metadata?.name && account.metadata.name !== 'anonymousUser';
  if (user) {
    haloUser.value = {token: 'halo-session', display_name: account.spec.displayName || account.metadata.name,
      url: '', email: account.spec.email || '', avatar: account.spec.avatar || avatar};
  }
  const path = '/' + commentKind + '/' + commentName;
  configure({path, comments, login, logout, profile, trackers, avatar, user,
    subject: {group: 'content.halo.run', version: 'v1alpha1', kind: commentKind, name: commentName},
    markdown: raw => renderMarkdown(raw, {emojiMap: {}, highlighter: null, texRenderer: null}),
  });
  init({el: root, serverURL, path, dark: 'html[data-theme="dark"]', noRss: true,
    login: root.dataset.accountOnly === 'true' ? 'force' : 'enable',
    uploadImage: async () => { throw new Error('Halo 评论支持 Markdown 图片链接。请先上传图片，再粘贴其网址。'); },
    emoji: ['https://cdn.jsdelivr.net/npm/@waline/emojis@1.4.0/weibo']});
}

if (root) {
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    load().catch(() => { root.textContent = '评论组件暂时无法加载，请刷新后重试。'; });
  }, {rootMargin: '160px'});
  observer.observe(root);
}
