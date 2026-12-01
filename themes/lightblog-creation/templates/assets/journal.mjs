export function drawIndex(count, previous, random = Math.random) {
  if (!count) return -1;
  if (count === 1) return 0;
  if (previous < 0 || previous >= count) return Math.floor(random() * count);
  const next = Math.floor(random() * (count - 1));
  return next >= previous ? next + 1 : next;
}

function setupDraw() {
  const button = document.querySelector("[data-draw]");
  const articles = Array.from(document.querySelectorAll("[data-draw-post]"));
  if (!button || !articles.length) return;
  const display = document.querySelector("[data-digits]");
  const result = document.querySelector("[data-draw-result]");
  let selected = -1;
  button.hidden = false;
  button.addEventListener("click", () => {
    selected = drawIndex(articles.length, selected);
    const link = articles[selected].cloneNode(true);
    result.replaceChildren(link);
    display.textContent = String(selected + 1).padStart(3, "0").split("").join(" ");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      display.animate?.([{ opacity: .25, transform: "translateY(-3px)" }, { opacity: 1 }], { duration: 240 });
    }
  });
}

function setupRoom() {
  const dialog = document.querySelector("#visitor-room");
  const trigger = document.querySelector("[data-room-open]");
  if (!dialog?.showModal || !trigger) return;
  trigger.hidden = false;
  trigger.addEventListener("click", () => dialog.showModal());
  dialog.addEventListener("click", (event) => {
    if (event.target.closest("a")) dialog.close();
  });
  dialog.addEventListener("close", () => trigger.focus({ preventScroll: true }));
}

function setupVideos() {
  if (!("IntersectionObserver" in window) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (!isIntersecting) {
        target.pause();
        continue;
      }
      if (!target.src) target.src = target.dataset.src;
      target.play().catch(() => {});
    }
  });
  document.querySelectorAll("video[data-src]").forEach((video) => observer.observe(video));
}

function setupContents() {
  const toc = document.querySelector(".post-toc");
  if (!toc) return;
  const headings = document.querySelectorAll(".article-body :is(h2,h3)");
  if (!headings.length) return;
  const list = toc.querySelector("ol");
  let index = 0;
  for (const heading of headings) {
    if (!heading.id) {
      let id;
      do { id = "section-" + ++index; } while (document.getElementById(id));
      heading.id = id;
    }
    const link = document.createElement("a");
    link.href = "#" + encodeURIComponent(heading.id);
    link.textContent = heading.textContent;
    const item = document.createElement("li");
    item.append(link);
    list.append(item);
  }
  toc.hidden = false;
}

if (typeof document !== "undefined") {
  setupDraw();
  setupRoom();
  setupVideos();
  setupContents();
  const search = document.querySelector("[data-search]");
  if (search) {
    search.hidden = false;
    search.addEventListener("click", () => window.SearchWidget?.open());
  }
}
