(() => {
  const root = document.querySelector('[data-blog-bangumi]');
  const tabs = [...root.querySelectorAll('.bangumi-tab')];
  const perPage = 10;
  const formatCount = value => {
    if (value > 100000000) return `${(value / 100000000).toFixed(1)} 亿`;
    if (value > 10000 && value < 100000000) return `${(value / 10000).toFixed(1)} 万`;
    return value > 0 ? String(value) : '-';
  };

  for (const count of root.querySelectorAll('[data-bangumi-number]')) {
    count.textContent = formatCount(Number(count.dataset.bangumiNumber));
  }
  for (const episodes of root.querySelectorAll('.bangumi-info-total')) {
    const total = Number(episodes.dataset.total);
    const latest = Number(episodes.dataset.latest);
    if (total > 0) episodes.textContent = `全${total}话`;
    else if (latest > 0) episodes.textContent = `更新至第${latest}话`;
  }

  for (const tab of tabs) {
    const panel = document.getElementById(tab.getAttribute('aria-controls'));
    const cards = [...panel.querySelectorAll('.bangumi-item')];
    const pages = Math.max(1, Math.ceil(cards.length / perPage));
    let page = 1;

    function render() {
      for (const [index, card] of cards.entries()) {
        const visible = Math.floor(index / perPage) + 1 === page;
        card.classList.toggle('bangumi-hide', !visible);
        const cover = card.querySelector('img[data-src]');
        if (visible && cover) {
          cover.src = cover.dataset.src;
          cover.removeAttribute('data-src');
        }
      }
      panel.querySelector('.bangumi-pagenum').textContent = `${page} / ${pages}`;
    }

    tab.querySelector('[data-bangumi-count]').textContent = `(${cards.length})`;
    tab.addEventListener('click', event => {
      event.preventDefault();
      for (const other of tabs) {
        const active = other === tab;
        other.classList.toggle('bangumi-active', active);
        other.setAttribute('aria-selected', String(active));
        const target = document.getElementById(other.getAttribute('aria-controls'));
        target.classList.toggle('bangumi-show', active);
        target.classList.toggle('bangumi-hide', !active);
      }
    });

    panel.querySelector('.bangumi-pagination').addEventListener('click', event => {
      const link = event.target.closest('[data-bangumi-page]');
      if (!link) return;
      event.preventDefault();
      const destinations = {first: 1, previous: page - 1, next: page + 1, last: pages};
      page = Math.min(pages, Math.max(1, destinations[link.dataset.bangumiPage]));
      render();
    });
    render();
  }
})();
