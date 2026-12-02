const bridge = new URL('./halo', import.meta.url);
const browserFetch = globalThis.fetch.bind(globalThis);
const sessions = new Map();
let serial = 0;
let active;

export function configure(config) {
  const id = String(++serial);
  const session = {settings: config, known: new Map()};
  sessions.set(id, session);
  active = session;
  return {
    serverURL: bridge.href + '/' + id,
    close() {
      sessions.delete(id);
      if (active === session) active = undefined;
    },
  };
}

export function haloLogin() {
  if (!active) return;
  const {settings} = active;
  const url = new URL(settings.login, location.origin);
  url.searchParams.set('redirect_uri', settings.returnTo || location.pathname + location.search + '#post-comment');
  location.assign(url);
  return new Promise(() => {});
}

export function haloLogout() { if (active) location.assign(active.settings.logout); }
export function haloProfile() { if (active) location.assign(active.settings.profile); }

function safeURL(value, {website = false} = {}) {
  if (typeof value !== 'string' || !value.trim()) return '';
  const source = value.trim();
  try {
    const url = new URL(website && !source.includes(':') ? 'https://' + source : source, location.href);
    return ['https:', 'http:'].includes(url.protocol) && !url.username && !url.password ? url.href : '';
  } catch { return ''; }
}

const allowed = new Set('P BR STRONG EM B I S DEL SUB SUP CODE PRE BLOCKQUOTE UL OL LI HR A IMG H1 H2 H3 H4 H5 H6 TABLE THEAD TBODY TR TH TD'.split(' '));
const drop = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'SVG', 'TEMPLATE', 'FORM']);
const mathNamespace = 'http://www.w3.org/1998/Math/MathML';
const mathTags = new Set('math semantics annotation mrow mi mn mo ms mtext mfrac msqrt mroot mstyle mspace mpadded mphantom mfenced menclose mtable mtr mtd msub msup msubsup munder mover munderover mmultiscripts mprescripts none'.split(' '));
const mathAttributes = new Set('display displaystyle scriptlevel mathvariant mathsize mathcolor mathbackground stretchy fence separator form lspace rspace width height depth accent accentunder linethickness rowspan columnspan rowalign columnalign rowspacing columnspacing notation movablelimits'.split(' '));
// Waline's built-in highlighter emits a single color per token.
const tokenColor = /^color:\s*(#(?:23AC69|91C132|F19726|E8552D|1AAB8E|E1147F|2980C1|1BA1E6|9FA0A0|E30B20|A3338B)|slategray)\s*;?$/i;
const codeLanguage = /^language-[a-z0-9_+.#-]+$/i;

function commentLink(element, value, published) {
  const href = value?.trim();
  const safe = safeURL(href);
  if (!safe) return;
  element.setAttribute('href', href);
  if (!published || href.startsWith('#')) return;

  // Older versions stored fragments as absolute links, sometimes including the theme preview parameter.
  const destination = new URL(safe);
  const page = new URL(location.href);
  if (destination.hash && destination.origin === page.origin && destination.pathname === page.pathname) {
    destination.searchParams.delete('preview-theme');
    page.searchParams.delete('preview-theme');
    if (destination.search === page.search) {
      element.setAttribute('href', destination.hash);
      return;
    }
  }
  element.target = '_blank';
  element.rel = 'ugc nofollow noreferrer noopener';
}

function safeHTML(html, {display = false, preview = false, legacyLists = false} = {}) {
  const source = document.createElement('template');
  source.innerHTML = html;
  const result = document.createElement('div');
  function copy(nodes, destination, inCode = false) {
    for (const node of nodes) {
      if (node.nodeType === Node.TEXT_NODE) { destination.append(node.textContent); continue; }
      if (node.nodeType !== Node.ELEMENT_NODE || drop.has(node.tagName)) continue;
      if (node.namespaceURI === mathNamespace) {
        const tag = node.localName;
        if (!display || !mathTags.has(tag) || (tag !== 'math' && destination.namespaceURI !== mathNamespace)) continue;
        const math = document.createElementNS(mathNamespace, tag);
        if (tag === 'annotation') {
          if (node.getAttribute('encoding') !== 'application/x-tex') continue;
          math.setAttribute('encoding', 'application/x-tex');
          math.textContent = node.textContent;
          destination.append(math);
          continue;
        }
        for (const {name, value} of node.attributes) {
          if (mathAttributes.has(name)) math.setAttribute(name, value);
        }
        copy(node.childNodes, math);
        destination.append(math);
        continue;
      }
      if (node.namespaceURI !== 'http://www.w3.org/1999/xhtml' || destination.namespaceURI === mathNamespace) continue;
      if (preview && !inCode && node.tagName === 'INPUT' && node.type === 'checkbox' && node.disabled) {
        const checkbox = document.createElement('input');
        checkbox.type = 'checkbox';
        checkbox.disabled = true;
        checkbox.defaultChecked = node.defaultChecked;
        destination.append(checkbox);
        continue;
      }
      if (preview && inCode && node.tagName === 'SPAN') {
        const color = tokenColor.exec(node.getAttribute('style') || '');
        if (color) {
          const token = document.createElement('span');
          token.setAttribute('style', `color: ${color[1]}`);
          copy(node.childNodes, token, true);
          destination.append(token);
          continue;
        }
      }
      if (display && !inCode && node.tagName === 'SPAN' && node.classList.contains('spoiler')) {
        const spoiler = document.createElement('span');
        spoiler.className = 'spoiler';
        spoiler.tabIndex = -1;
        copy(node.childNodes, spoiler);
        destination.append(spoiler);
        continue;
      }
      if (!allowed.has(node.tagName)) { copy(node.childNodes, destination, inCode); continue; }
      const element = document.createElement(node.tagName === 'DEL' ? 's' : node.localName);
      const codeBlock = node.tagName === 'CODE' && destination.tagName === 'PRE';
      if (codeBlock && codeLanguage.test(node.className)) element.className = node.className;
      if (node.tagName === 'OL' && !legacyLists) {
        const start = node.getAttribute('start')?.trim();
        if (start && /^[+-]?\d+$/u.test(start)) element.setAttribute('start', start);
      }
      if (node.tagName === 'A') {
        commentLink(element, node.getAttribute('href'), display && !preview);
      }
      if (node.tagName === 'IMG') {
        const src = safeURL(node.getAttribute('src'));
        if (!src) continue;
        element.src = src;
        element.alt = node.getAttribute('alt') || '';
        if (display && /^https:\/\/(?:cdn\.jsdelivr\.net\/npm|unpkg\.com)\/@waline\/emojis@1\.4\.0\/weibo\//.test(src)) {
          element.className = 'wl-emoji';
        }
      }
      if ((node.tagName === 'A' || node.tagName === 'IMG') && node.hasAttribute('title')) {
        element.title = node.getAttribute('title');
      }
      copy(node.childNodes, element, inCode || codeBlock);
      destination.append(element);
    }
  }
  copy(source.content.childNodes, result);
  return result.innerHTML;
}

export function sanitizeCommentPreview(html) {
  return safeHTML(html, {display: true, preview: true});
}

async function read(path, params, signal, credentials = 'omit') {
  const query = new URLSearchParams(params);
  const response = await browserFetch(path + '?' + query, {credentials, cache: 'no-store', headers: {Accept: 'application/json'}, signal});
  if (!response.ok) throw new Error('读取评论失败');
  return response.json();
}

function commentContent(settings, spec) {
  const content = spec.content || '';
  const raw = spec.raw;
  // Re-render comments whose stored HTML matches a current or historical theme renderer.
  if (raw && settings.usesDisplayMarkdown(raw)) {
    const stored = safeHTML(settings.markdown(raw));
    const previousNumbered = content === stored ? undefined : settings.previousNumberedMarkdown(raw);
    const previousList = content === stored ? undefined : settings.previousListMarkdown(raw);
    const legacyOptions = {legacyLists: previousList !== undefined};
    if (content === stored ||
        (previousNumbered !== undefined && content === safeHTML(previousNumbered)) ||
        (previousList !== undefined && content === safeHTML(previousList, legacyOptions)) ||
        content === safeHTML(settings.legacyMarkdown(raw), legacyOptions)) {
      return safeHTML(settings.displayMarkdown(raw), {display: true});
    }
  }
  return safeHTML(content, {display: true});
}

function display({settings, known}, record, root, previous) {
  const {metadata, spec} = record;
  const id = metadata.name;
  const owner = record.owner || spec.owner;
  const nick = owner?.displayName || '匿名';
  const parent = root && (spec.quoteReply || root);
  const replyName = previous ? previous.get(parent) : known.get(parent)?.nick;
  const type = record.siteOwner ? 'administrator' : owner?.kind === 'User' ? 'guest' : '';
  const entry = {
    objectId: id, nick, type,
    time: spec.creationTime || metadata.creationTimestamp,
    avatar: safeURL(owner?.avatar || owner?.annotations?.avatar) || settings.avatar,
    link: safeURL(spec.owner?.annotations?.website, {website: true}),
    comment: commentContent(settings, spec),
    orig: spec.raw || '',
    status: spec.hidden ? 'spam' : spec.approved ? 'approved' : 'waiting',
    like: record.stats?.upvote || 0,
    ...(root ? {pid: parent, rid: root, reply_user: replyName ? {nick: replyName} : null} : {children: [], sticky: spec.top}),
  };
  known.set(id, {plural: root ? 'replies' : 'comments', root, nick});
  return entry;
}

function consoleRecords(result, kind, matchesSubject) {
  const items = result.items.flatMap(({[kind]: record, owner, stats}) => {
    if (!record || record.metadata.deletionTimestamp || !matchesSubject(record.spec)) return [];
    const siteOwner = record.spec.owner?.kind === 'User' &&
      record.spec.owner.annotations?.['content.halo.run/site-owner'] === 'true';
    return [{metadata: record.metadata, spec: record.spec, status: record.status, owner, stats, siteOwner}];
  });
  return {...result, items};
}

async function rootPage({settings}, query, signal) {
  if (!settings.canManage) {
    const params = new URLSearchParams({...query, sort: 'spec.top,desc'});
    params.append('sort', query.sort);
    return read(settings.comments, params, signal);
  }
  const {group, kind, name, page, size, sort} = query;
  const params = new URLSearchParams({page, size, fieldSelector: `spec.subjectRef=${group}/${kind}/${name}`});
  params.append('sort', 'spec.top,desc');
  params.append('sort', sort);
  const result = await read(settings.moderation + '/comments', params, signal, 'same-origin');
  return consoleRecords(result, 'comment', ({subjectRef}) =>
    Object.entries(settings.subject).every(([field, value]) => subjectRef?.[field] === value));
}

async function replyPage({settings}, commentName, page, signal, size = 50) {
  if (!settings.canManage) {
    return read(`${settings.comments}/${encodeURIComponent(commentName)}/reply`, {page, size}, signal);
  }
  const result = await read(settings.moderation + '/replies', {commentName, page, size}, signal, 'same-origin');
  return consoleRecords(result, 'reply', spec => spec.commentName === commentName);
}

async function thread(session, record, signal) {
  const result = display(session, record);
  let replies = record.replies || await replyPage(session, result.objectId, 1, signal);
  const items = [...replies.items];
  while (replies.hasNext) {
    replies = await replyPage(session, result.objectId, replies.page + 1, signal);
    items.push(...replies.items);
  }
  const previous = new Map([[result.objectId, result.nick], ...items.map(item =>
    [item.metadata.name, (item.owner || item.spec.owner)?.displayName || '匿名'])]);
  result.children = items.map(item => display(session, item, result.objectId, previous));
  return result;
}

async function allRootRecords(session, query, signal) {
  const items = [];
  let batch;
  do {
    batch = await rootPage(session, {...query, page: (batch?.page || 0) + 1, size: 100, withReplies: false}, signal);
    items.push(...batch.items);
  } while (batch.hasNext);
  return items;
}

async function countComments(session, roots, data, signal) {
  const displayed = new Map(data.map(item => [item.objectId, item.children.length]));
  const missing = [];
  let count = roots.length;
  const statusKey = session.settings.canManage ? 'replyCount' : 'visibleReplyCount';
  for (const {metadata, status} of roots) {
    const id = metadata.name;
    const replies = displayed.get(id) ?? status?.[statusKey];
    if (Number.isInteger(replies) && replies >= 0) count += replies;
    else missing.push(id);
  }
  // Older records can lack reconciled counters. Their first reply page still exposes the total.
  const batchSize = 10;
  for (let offset = 0; offset < missing.length; offset += batchSize) {
    const pages = await Promise.all(missing.slice(offset, offset + batchSize).map(id => replyPage(session, id, 1, signal, 1)));
    count += pages.reduce((sum, page) => sum + page.total, 0);
  }
  return count;
}

async function list(session, params, signal) {
  const page = Math.max(1, Number(params.get('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(params.get('pageSize')) || 10));
  const order = params.get('sortBy');
  const query = {...session.settings.subject, size, page, withReplies: true, replySize: 50,
    sort: `spec.creationTime,${order === 'insertedAt_asc' ? 'asc' : 'desc'}`};
  let result;
  let summary;
  if (order === 'like_desc') {
    summary = await allRootRecords(session, query, signal);
    summary.sort((a, b) => Number(Boolean(b.spec.top)) - Number(Boolean(a.spec.top)) ||
      (b.stats?.upvote || 0) - (a.stats?.upvote || 0));
    result = {items: summary.slice((page - 1) * size, page * size), total: summary.length};
  } else {
    result = await rootPage(session, query, signal);
  }
  const [data, roots] = await Promise.all([
    Promise.all(result.items.map(entry => thread(session, entry, signal))),
    summary ?? (result.total > result.items.length ? allRootRecords(session, query, signal) : result.items),
  ]);
  return {data, count: await countComments(session, roots, data, signal), totalPages: Math.ceil(roots.length / size)};
}

const reply = (data, errmsg) => Response.json(errmsg ? {errno: 1, errmsg} : {errno: 0, data});

async function send(path, body, method = 'POST') {
  const options = {
    method, credentials: 'same-origin', headers: {
      Accept: 'application/json',
      ...(body === undefined ? {} : {'Content-Type': method === 'PATCH' ? 'application/json-patch+json' : 'application/json'}),
    },
    ...(body === undefined ? {} : {body: JSON.stringify(body)}),
  };
  let response = await browserFetch(path, options);
  if (method === 'DELETE') {
    // Halo can reconcile the restored comment while the moderator deletes it.
    for (const delay of [100, 200, 400]) {
      if (response.status !== 409) break;
      await response.body?.cancel();
      await new Promise(resolve => setTimeout(resolve, delay));
      response = await browserFetch(path, options);
    }
  }
  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || '操作失败，请稍后重试。');
  }
  return response;
}

async function manage({settings, known}, name, record, method, draft) {
  const target = `${settings.commentResources}/${record.plural}/${encodeURIComponent(name)}`;
  if (method === 'DELETE') {
    await send(target, undefined, 'DELETE');
    known.delete(name);
    return reply({});
  }
  const fields = {};
  if (typeof draft.comment === 'string') {
    const raw = draft.comment.trim();
    const content = safeHTML(settings.markdown(raw));
    if (!raw || !content.trim()) return reply(null, '请填写评论内容。');
    fields.raw = raw;
    fields.content = content;
  }
  if (['approved', 'waiting', 'spam'].includes(draft.status)) {
    fields.approved = draft.status === 'approved';
    fields.hidden = draft.status === 'spam';
    fields.approvedTime = fields.approved ? new Date().toISOString() : '';
  }
  if (!record.root && (draft.sticky === 0 || draft.sticky === 1)) fields.top = draft.sticky === 1;
  const patch = Object.entries(fields).map(([key, value]) => ({op: 'add', path: `/spec/${key}`, value}));
  if (!patch.length) return reply(null, '没有需要保存的修改。');
  const response = await send(target, patch, 'PATCH');
  const {spec} = await response.json();
  return reply(fields.raw === undefined ? {} : {comment: commentContent(settings, spec), orig: spec.raw || ''});
}

async function submit(session, draft) {
  const {settings, known} = session;
  const raw = typeof draft.comment === 'string' ? draft.comment.trim() : '';
  if (!raw || draft.url !== settings.path) return reply(null, '请填写评论内容。');
  await settings.identityReady;
  settings.signal?.throwIfAborted();
  const content = safeHTML(settings.markdown(raw));
  if (!content.trim()) return reply(null, '请填写评论内容。');
  const root = draft.rid;
  if (root && known.get(root)?.plural !== 'comments') return reply(null, '这条评论暂时无法回复。');
  const payload = {raw, content, allowNotification: true};
  if (!settings.user) {
    payload.owner = {displayName: String(draft.nick || '匿名').trim() || '匿名',
      email: String(draft.mail || '').trim(), website: safeURL(draft.link, {website: true}) || null};
  }
  if (root && known.get(draft.pid)?.root === root) payload.quoteReply = draft.pid;
  if (!root) payload.subjectRef = settings.subject;
  const response = await send(root ? `${settings.comments}/${encodeURIComponent(root)}/reply` : settings.comments, payload);
  return reply(display(session, await response.json(), root));
}

export async function walineFetch(input, init) {
  const url = new URL(input, location.href);
  const base = bridge.pathname + '/';
  if (url.origin !== bridge.origin || !url.pathname.startsWith(base)) {
    return browserFetch(input, {...init, credentials: 'omit', referrerPolicy: 'no-referrer'});
  }
  const [, id, resource] = /^(\d+)\/api\/(.+)$/.exec(url.pathname.slice(base.length)) || [];
  const session = sessions.get(id);
  if (!session) return reply(null, '评论区已关闭。');
  const {settings, known} = session;
  const method = init?.method || 'GET';
  try {
    if (resource === 'comment' && method === 'GET' && url.searchParams.get('path') === settings.path) {
      return reply(await list(session, url.searchParams, init?.signal));
    }
    if (resource === 'comment' && method === 'POST') return await submit(session, JSON.parse(init.body));
    if (resource.startsWith('comment/') && (method === 'PUT' || method === 'DELETE')) {
      const name = decodeURIComponent(resource.slice('comment/'.length));
      const record = known.get(name);
      const draft = method === 'PUT' ? JSON.parse(init.body) : {};
      if (record && typeof draft.like === 'boolean') {
        await send(`${settings.trackers}/${draft.like ? 'upvote' : 'downvote'}`,
          {group: settings.subject.group, plural: record.plural, name});
        return reply({});
      }
      if (record && settings.canManage) return await manage(session, name, record, method, draft);
    }
    return reply(null, '此操作请在 Halo 评论管理中处理。');
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    return reply(null, error.message || '评论服务暂时不可用。');
  }
}
