import { albumPictures } from "./glimmerContent";

async function fillCard(card, signal) {
  const permalink = new URL(card.dataset.permalink || card.href, document.baseURI);
  const response = await fetch(card.dataset.postEndpoint, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error("Post unavailable");
  const post = await response.json();
  if (typeof post.content?.content !== "string") return;

  const body = document.createElement("template");
  body.innerHTML = post.content.content;
  const pictures = albumPictures(body.content, permalink);
  if (card.classList.contains("glimmer-polaroid")) {
    card.querySelector("span").textContent = post.spec.title + " [" + pictures.length + "]";
    if (!post.spec.cover && pictures.length) card.querySelector("img").src = pictures[0].src;
    return;
  }

  const paragraphs = [...body.content.querySelectorAll("p")];
  const lines = paragraphs.flatMap(paragraph => {
    for (const br of paragraph.querySelectorAll("br")) br.replaceWith("\n");
    return paragraph.textContent.split("\n").map(line => line.trim()).filter(Boolean);
  });
  if (lines.length) {
    card.querySelector(".glimmer-note-lines").replaceChildren(...lines.map(line => {
      const p = document.createElement("p");
      p.textContent = line;
      return p;
    }));
  }
  const photo = pictures[0];
  if (!photo || card.querySelector("figure")) return;
  const figure = document.createElement("figure");
  figure.className = "glimmer-note-photo";
  const img = document.createElement("img");
  img.src = photo.src;
  img.alt = card.dataset.noteAlt || photo.alt || post.spec.title;
  img.loading = "lazy";
  figure.append(img);
  card.append(figure);
}

// Keep the server-rendered title, cover and excerpt usable when the public API is unavailable.
export function mountView() {
  const canonical = document.querySelector("[data-glimmer-canonical]");
  if (canonical) history.replaceState(history.state, "", canonical.href + location.hash);
  const requests = new AbortController();
  const pending = new WeakSet();
  const observer = new IntersectionObserver(entries => {
    for (const entry of entries) {
      const card = entry.target;
      if (!entry.isIntersecting || pending.has(card)) continue;
      pending.add(card);
      fillCard(card, requests.signal).then(() => observer.unobserve(card), () => {
        // Retry a temporarily unavailable post when its card next enters the viewport.
      }).finally(() => pending.delete(card));
    }
  }, { rootMargin: "400px" });
  for (const card of document.querySelectorAll("[data-post-endpoint]")) observer.observe(card);
  return () => {
    observer.disconnect();
    requests.abort();
  };
}
