const root = document.querySelector('#post-comment:not([data-comment-manual]) #waline-wrap[data-blog-comment]');
const version = new URL(import.meta.url).search;
const loadAsset = name => import(new URL(name + version, import.meta.url));

async function readIdentity(userEndpoint, signal) {
  const read = path => fetch(path, {headers: {Accept: 'application/json'}, signal})
    .then(response => response.ok ? response.json() : null).catch(() => null);
  const data = await read(userEndpoint);
  const account = data?.user;
  if (!account?.metadata?.name || account.metadata.name === 'anonymousUser') return {};
  const permissions = await read(userEndpoint + '/permissions');
  const actions = new Set(Array.isArray(permissions?.uiPermissions) ? permissions.uiPermissions : []);
  const can = name => actions.has('*') || actions.has(name);
  return {account, canManage: can('system:comments:manage'),
    attachment: can('system:attachments:manage') ? 'attachmentConsole' :
      can('uc:attachments:manage') ? 'attachmentUc' : undefined};
}

export async function mountComment(root, {signal, returnTo} = {}) {
  const [{init, haloUser, renderMarkdown, renderMath, MarkdownParser, mathExtensions},
    {configure}, {uploadCommentImage}, {createCommentMarkdown}] = await Promise.all([
    loadAsset('waline-halo.mjs'), loadAsset('transport.mjs'), loadAsset('attachment.mjs'), loadAsset('comment-markdown.mjs'),
  ]);
  const {commentKind, commentName, login, logout, profile, avatar} = root.dataset;
  // Halo adds the theme preview parameter to generated links. API bases only need their paths.
  const apiPath = name => new URL(root.dataset[name], location.href).pathname;
  const userEndpoint = apiPath('userEndpoint');
  signal?.throwIfAborted();
  const path = '/' + commentKind + '/' + commentName;
  const settings = {path, login, logout, profile, avatar, user: false, canManage: false, returnTo, signal,
    comments: apiPath('comments'), trackers: apiPath('trackers'),
    commentResources: apiPath('commentResources'), moderation: apiPath('moderation'),
    subject: {group: 'content.halo.run', version: 'v1alpha1', kind: commentKind, name: commentName},
    ...createCommentMarkdown(MarkdownParser, mathExtensions, renderMath),
    legacyMarkdown: raw => renderMarkdown(raw, {emojiMap: {}, highlighter: null, texRenderer: null}),
  };
  const identityRequest = new AbortController();
  const timeout = setTimeout(() => identityRequest.abort(), 5000);
  let session = configure(settings);
  let panel;
  const close = () => {
    clearTimeout(timeout);
    identityRequest.abort();
    panel?.destroy();
    panel = undefined;
    session.close();
  };
  haloUser.value = {};
  settings.identityReady = readIdentity(userEndpoint, identityRequest.signal).then(result => {
    const {account, canManage} = result;
    if (!panel || signal?.aborted || !account) return result;
    settings.user = true;
    if (canManage) {
      // Keep outstanding public reads separate from the newly authorized moderation reads.
      const publicSession = session;
      session = configure({...settings, canManage});
      panel.update({path, serverURL: session.serverURL});
      publicSession.close();
    }
    haloUser.value = {token: 'halo-session', display_name: account.spec.displayName || account.metadata.name,
      url: '', email: account.spec.email || '', avatar: account.spec.avatar || avatar,
      type: canManage ? 'administrator' : undefined};
    return result;
  }).finally(() => clearTimeout(timeout));
  try {
    panel = init({el: root, serverURL: session.serverURL, path, dark: 'html[data-theme="dark"]', noRss: true,
      login: root.dataset.accountOnly === 'true' ? 'force' : 'enable',
      imageUploader: async file => {
        const {attachment, account} = await settings.identityReady;
        signal?.throwIfAborted();
        return uploadCommentImage(file, attachment ? apiPath(attachment) : undefined, Boolean(account));
      },
      emoji: ['https://cdn.jsdelivr.net/npm/@waline/emojis@1.4.0/weibo']});
    signal?.addEventListener('abort', close, {once: true});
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
