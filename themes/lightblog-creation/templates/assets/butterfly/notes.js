(() => {
  const notes = document.querySelector('[data-blog-notes]');
  const navigation = notes.querySelector('.shuoshuo-navigation');
  const input = navigation?.querySelector('.shuoshuo-page-input');
  let pending;
  let invalidTimer;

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
      btf.loadLightbox(notes.querySelectorAll('#article-container img:not(.no-lightbox)'));
      window.translateFn?.translateInitialization();
    } catch (error) {
      if (pending === controller && error.name !== 'AbortError') showInvalid();
    }
  });
})();
