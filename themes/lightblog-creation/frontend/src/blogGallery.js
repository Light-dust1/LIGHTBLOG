import { albumPictures } from "./glimmerContent";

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
