(() => {
  const inFlight = new WeakMap();

  function load(image) {
    if (image.dataset.llStatus) return;
    const placeholder = image.getAttribute('src');
    image.dataset.llStatus = 'loading';
    function cleanup() {
      image.removeEventListener('load', settled);
      image.removeEventListener('error', settled);
      inFlight.delete(image);
    }
    function settled(event) {
      cleanup();
      if (observer) observer.unobserve(image);
      image.dataset.llStatus = event.type === 'load' ? 'loaded' : 'error';
    }
    inFlight.set(image, () => {
      cleanup();
      delete image.dataset.llStatus;
      if (image.hasAttribute('data-lazy-srcset')) image.removeAttribute('srcset');
      if (placeholder === null) image.removeAttribute('src');
      else image.setAttribute('src', placeholder);
    });
    image.addEventListener('load', settled);
    image.addEventListener('error', settled);
    if (image.hasAttribute('data-lazy-srcset')) image.srcset = image.dataset.lazySrcset;
    image.src = image.dataset.lazySrc;
  }

  const observer = typeof IntersectionObserver === 'function' && new IntersectionObserver(entries => {
    for (const {target, isIntersecting} of entries) {
      if (isIntersecting) load(target);
      else inFlight.get(target)?.();
    }
  });

  function update(root = document) {
    for (const image of root.querySelectorAll('img[data-lazy-src]:not([data-ll-status])')) {
      if (observer) observer.observe(image);
      else load(image);
    }
  }

  function remove(root) {
    for (const image of root.querySelectorAll('img[data-lazy-src]')) {
      if (observer) observer.unobserve(image);
      inFlight.get(image)?.();
    }
  }

  window.lazyLoadInstance = {update, remove};
  update();
})();
