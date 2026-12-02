const root = document.querySelector('#post-comment:not([data-comment-manual]) #waline-wrap[data-blog-comment]');
const version = new URL(import.meta.url).search;
const loadAsset = name => import(new URL(name + version, import.meta.url));

export async function mountComment(root, {signal, returnTo} = {}) {
  const [{init, haloUser, renderMarkdown}, {configure}, {uploadCommentImage}] = await Promise.all([
    loadAsset('waline-halo.mjs'), loadAsset('transport.mjs'), loadAsset('attachment.mjs'),
  ]);
  const {commentKind, commentName, login, logout, profile, avatar} = root.dataset;
  // Halo adds the theme preview parameter to generated links. API bases only need their paths.
  const apiPath = name => new URL(root.dataset[name], location.href).pathname;
  const userEndpoint = apiPath('userEndpoint');
  signal?.throwIfAborted();
  const data = await fetch(userEndpoint, {headers: {Accept: 'application/json'}, signal})
    .then(response => response.ok ? response.json() : null).catch(() => null);
  signal?.throwIfAborted();
  const account = data?.user;
  const user = Boolean(account?.metadata?.name && account.metadata.name !== 'anonymousUser');
  let canManage = false;
  let uploadEndpoint;
  if (user) {
    const permissions = await fetch(userEndpoint + '/permissions', {headers: {Accept: 'application/json'}, signal})
      .then(response => response.ok ? response.json() : null).catch(() => null);
    signal?.throwIfAborted();
    const actions = new Set(permissions?.uiPermissions || []);
    const can = name => actions.has('*') || actions.has(name);
    canManage = can('system:comments:manage');
    uploadEndpoint = can('system:attachments:manage') ? apiPath('attachmentConsole') :
      can('uc:attachments:manage') ? apiPath('attachmentUc') : undefined;
    haloUser.value = {token: 'halo-session', display_name: account.spec.displayName || account.metadata.name,
      url: '', email: account.spec.email || '', avatar: account.spec.avatar || avatar,
      type: canManage ? 'administrator' : undefined};
  }
  const path = '/' + commentKind + '/' + commentName;
  const {serverURL, close} = configure({path, login, logout, profile, avatar, user, canManage, returnTo,
    comments: apiPath('comments'), trackers: apiPath('trackers'),
    commentResources: apiPath('commentResources'), moderation: apiPath('moderation'),
    subject: {group: 'content.halo.run', version: 'v1alpha1', kind: commentKind, name: commentName},
    markdown: raw => renderMarkdown(raw, {emojiMap: {}, highlighter: null, texRenderer: null}),
  });
  try {
    const panel = init({el: root, serverURL, path, dark: 'html[data-theme="dark"]', noRss: true,
      login: root.dataset.accountOnly === 'true' ? 'force' : 'enable',
      imageUploader: file => uploadCommentImage(file, uploadEndpoint, user),
      emoji: ['https://cdn.jsdelivr.net/npm/@waline/emojis@1.4.0/weibo']});
    signal?.addEventListener('abort', () => { panel.destroy(); close(); }, {once: true});
  } catch (error) {
    close();
    throw error;
  }
}

if (root) {
  const observer = new IntersectionObserver(entries => {
    if (!entries.some(entry => entry.isIntersecting)) return;
    observer.disconnect();
    mountComment(root).catch(() => { root.textContent = '评论组件暂时无法加载，请刷新后重试。'; });
  }, {rootMargin: '160px'});
  observer.observe(root);
}
