const root = document.querySelector('#post-comment #waline-wrap[data-blog-comment]');
const version = new URL(import.meta.url).search;
const loadAsset = name => import(new URL(name + version, import.meta.url));

async function load() {
  const [{init, haloUser, renderMarkdown}, {configure, serverURL}, {uploadCommentImage}] = await Promise.all([
    loadAsset('waline-halo.mjs'), loadAsset('transport.mjs'), loadAsset('attachment.mjs'),
  ]);
  const {commentKind, commentName, login, logout, profile, avatar} = root.dataset;
  // Halo adds the theme preview parameter to generated links. API bases only need their paths.
  const apiPath = name => new URL(root.dataset[name], location.href).pathname;
  const userEndpoint = apiPath('userEndpoint');
  const data = await fetch(userEndpoint, {headers: {Accept: 'application/json'}})
    .then(response => response.ok ? response.json() : null).catch(() => null);
  const account = data?.user;
  const user = Boolean(account?.metadata?.name && account.metadata.name !== 'anonymousUser');
  let canManage = false;
  let uploadEndpoint;
  if (user) {
    const permissions = await fetch(userEndpoint + '/permissions', {headers: {Accept: 'application/json'}})
      .then(response => response.ok ? response.json() : null).catch(() => null);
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
  configure({path, login, logout, profile, avatar, user, canManage,
    comments: apiPath('comments'), trackers: apiPath('trackers'),
    commentResources: apiPath('commentResources'), moderation: apiPath('moderation'),
    subject: {group: 'content.halo.run', version: 'v1alpha1', kind: commentKind, name: commentName},
    markdown: raw => renderMarkdown(raw, {emojiMap: {}, highlighter: null, texRenderer: null}),
  });
  init({el: root, serverURL, path, dark: 'html[data-theme="dark"]', noRss: true,
    login: root.dataset.accountOnly === 'true' ? 'force' : 'enable',
    imageUploader: file => uploadCommentImage(file, uploadEndpoint, user),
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
