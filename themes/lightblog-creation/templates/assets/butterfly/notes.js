(() => {
  const notes = document.querySelector('[data-blog-notes]');
  const navigation = notes.querySelector('.shuoshuo-navigation');
  const input = navigation?.querySelector('.shuoshuo-page-input');
  let pending;
  let invalidTimer;
  let activeComment;

  function closeComment() {
    if (!activeComment) return;
    const {button, container, request} = activeComment;
    activeComment = undefined;
    request.abort();
    button.setAttribute('aria-expanded', 'false');
    container.classList.add('no-comment');
    container.replaceChildren();
  }

  async function openComment(button, reveal = false) {
    const wasOpen = activeComment?.button === button;
    closeComment();
    if (wasOpen) return;
    const template = button.closest('.shuoshuo-item').querySelector('[data-note-comment]');
    const container = document.getElementById(button.getAttribute('aria-controls'));
    const request = new AbortController();
    activeComment = {button, container, request};
    container.append(template.content.cloneNode(true));
    container.classList.remove('no-comment');
    button.setAttribute('aria-expanded', 'true');
    const root = container.querySelector('[data-blog-comment]');
    const url = new URL(location.href);
    url.searchParams.delete('noteStep');
    url.searchParams.set('notePage', notes.dataset.current);
    url.searchParams.set('note', button.dataset.noteName);
    url.hash = 'post-comment';
    if (reveal) root.closest('#post-comment').scrollIntoView();
    try {
      const {mountComment} = await import(notes.dataset.commentLoader);
      await mountComment(root, {signal: request.signal, returnTo: url.pathname + url.search + url.hash});
    } catch (error) {
      if (!request.signal.aborted) root.textContent = '评论组件暂时无法加载，请关闭后重试。';
    }
  }

  if (notes.dataset.commentLoader) {
    notes.addEventListener('click', event => {
      const button = event.target.closest('.shuoshuo-comment-btn');
      if (button) void openComment(button);
    });
    const name = new URL(location.href).searchParams.get('note');
    const requested = name && [...notes.querySelectorAll('[data-note-name]')].find(button => button.dataset.noteName === name);
    if (requested) void openComment(requested, location.hash === '#post-comment');
  }

  const setDates = container => {
    for (const time of container.querySelectorAll('time.shuoshuo-date')) {
      const date = new Date(time.dateTime);
      const parts = new Intl.DateTimeFormat('en-GB', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
      }).formatToParts(date);
      const {year, month, day, hour, minute, second} = Object.fromEntries(parts.map(part => [part.type, part.value]));
      time.title = `${year}-${month}-${day} ${hour}:${minute}:${second}`;
      time.textContent = btf.diffDate(date, true);
    }
  };
  setDates(notes);
  if (!input) return;

  const showInvalid = () => {
    clearTimeout(invalidTimer);
    input.classList.add('invalid');
    invalidTimer = setTimeout(() => input.classList.remove('invalid'), 500);
  };

  input.addEventListener('focus', () => { input.placeholder = ''; });
  input.addEventListener('blur', () => { if (!input.value) input.placeholder = notes.dataset.current; });
  input.addEventListener('input', () => {
    const value = Number(input.value);
    if (input.value && (value < 1 || value > Number(input.max))) {
      input.value = String(Math.min(Number(input.max), Math.max(1, value)));
      showInvalid();
    }
  });
  input.addEventListener('keydown', event => {
    if (event.key.length !== 1 || event.ctrlKey || event.metaKey) return;
    const position = input.selectionStart ?? input.value.length;
    const next = input.value.slice(0, position) + event.key + input.value.slice(input.selectionEnd ?? position);
    if (!/^\d$/.test(event.key) || Number(next) > Number(input.max)) {
      event.preventDefault();
      if (/^\d$/.test(event.key)) showInvalid();
    }
  });

  navigation.addEventListener('submit', async event => {
    event.preventDefault();
    const requested = event.submitter?.name === 'noteStep' ? event.submitter.value : input.value;
    const page = Number(requested);
    if (!requested || !Number.isInteger(page) || page < 1 || page > Number(input.max)) return;
    if (String(page) === notes.dataset.current) return;

    pending?.abort();
    const controller = new AbortController();
    pending = controller;
    const url = new URL(location.href);
    url.searchParams.delete('noteStep');
    url.searchParams.set('notePage', String(page));
    try {
      const response = await fetch(url, {signal: controller.signal});
      if (!response.ok) throw new Error('Could not load notes');
      const next = new DOMParser().parseFromString(await response.text(), 'text/html').querySelector('[data-blog-notes]');
      if (next?.dataset.current !== String(page)) throw new Error('Invalid notes page');
      if (pending !== controller) return;
      const content = next.querySelector('#article-container');
      content.querySelectorAll('noscript[data-blog-image-fallback]').forEach(fallback => fallback.remove());
      closeComment();
      window.lazyLoadInstance?.remove(notes);
      notes.querySelector('#article-container').replaceChildren(...content.children);
      notes.dataset.current = next.dataset.current;
      input.max = next.dataset.total;
      input.value = '';
      input.placeholder = notes.dataset.current;
      navigation.querySelector('.shuoshuo-page-info').textContent = next.querySelector('.shuoshuo-page-info').textContent;
      const [previous, following] = navigation.querySelectorAll('[name=noteStep]');
      previous.value = String(page - 1);
      following.value = String(page + 1);
      previous.disabled = page === 1;
      following.disabled = page >= Number(input.max);
      setDates(notes);
      window.lazyLoadInstance?.update(notes);
      btf.loadLightbox(notes.querySelectorAll('#article-container img:not(.no-lightbox)'));
      window.translateFn?.translateInitialization();
    } catch (error) {
      if (pending === controller && error.name !== 'AbortError') showInvalid();
    }
  });
})();
