import { albumPictures } from "./glimmerContent";

const groups = document.querySelector(".gallery-group-main");
if (groups) {
  const historyKey = "lightblogGalleryScroll";
  window.addEventListener("pagehide", () => {
    history.replaceState({...history.state, [historyKey]: {x: scrollX, y: scrollY}}, "");
  });

  window.addEventListener("pageshow", async event => {
    const traversal = performance.getEntriesByType("navigation")[0]?.type === "back_forward";
    const saved = history.state?.[historyKey];
    if ((!event.persisted && !traversal) || !saved || history.scrollRestoration !== "auto") return;

    // Let Butterfly finish its entrance transition before correcting Chromium's restored offset.
    const interruption = new AbortController();
    for (const type of ["wheel", "touchmove", "pointerdown", "keydown"]) {
      window.addEventListener(type, () => interruption.abort(), {once: true, passive: true, signal: interruption.signal});
    }
    const entrance = groups.closest("#content-inner")?.getAnimations()
      .find(animation => animation.animationName === "bottom-top");
    await Promise.allSettled([document.fonts.ready, entrance?.finished]);
    requestAnimationFrame(() => {
      if (!interruption.signal.aborted) window.scrollTo({left: saved.x, top: saved.y, behavior: "instant"});
      interruption.abort();
    });
  });
}

const source = document.querySelector("[data-blog-album-source]");
if (source) {
  const url = new URL(source.dataset.permalink, document.baseURI);
  const pictures = albumPictures(source.content, url);
  const gallery = document.querySelector(".gallery-container");
  // Butterfly reads the JSON text at DOMContentLoaded to initialize the justified grid.
  if (pictures.length) {
    gallery.firstElementChild.textContent = JSON.stringify(pictures.map(({src, ...metadata}) => ({url: src, ...metadata})));
  } else {
    gallery.remove();
  }
}

const tiles = document.querySelectorAll("[data-gallery-endpoint]");
if (tiles.length) {
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      if (!entry.isIntersecting) continue;
      const tile = entry.target;
      observer.unobserve(tile);
      fetch(tile.dataset.galleryEndpoint, {headers: {Accept: "application/json"}})
        .then(response => response.ok ? response.json() : null)
        .then(post => {
          if (typeof post?.content?.content !== "string") return;
          const template = document.createElement("template");
          template.innerHTML = post.content.content;
          const permalink = new URL(tile.dataset.galleryPermalink, document.baseURI);
          const [picture] = albumPictures(template.content, permalink);
          if (!picture) return;
          const image = tile.querySelector("img");
          if (image.dataset.lazySrc && !image.dataset.llStatus) image.dataset.lazySrc = picture.src;
          else image.src = picture.src;
        })
        .catch(() => {});
    }
  }, {rootMargin: "400px"});
  for (const tile of tiles) observer.observe(tile);
}
