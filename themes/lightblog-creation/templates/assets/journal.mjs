export function drawIndex(count, previous, random = Math.random) {
  if (!count) return -1;
  if (count === 1) return 0;
  if (previous < 0 || previous >= count) return Math.floor(random() * count);
  const next = Math.floor(random() * (count - 1));
  return next >= previous ? next + 1 : next;
}

export function stepPage(index, step, count) {
  return count ? (index + step + count) % count : -1;
}

function setupDraw() {
  const machine = document.querySelector(".draw-machine");
  if (!machine) return;
  const buttons = [...machine.querySelectorAll("[data-draw]")];
  const articles = [...machine.querySelectorAll("[data-draw-post]")];
  const portals = [...document.querySelectorAll(".room-links a")];
  const covers = [...document.querySelectorAll("[data-cover]")];
  const display = machine.querySelector("[data-digits]");
  const result = machine.querySelector("[data-draw-result]");
  const history = machine.querySelector("[data-history]");
  const groups = [
    portals.map(a => ({ title: a.querySelector("strong").textContent, href: a.href })),
    articles.map(a => ({ title: a.textContent, href: a.href })),
    covers.map(b => ({ title: b.dataset.label, href: b.dataset.src, image: true })),
  ];
  const previous = [-1, -1, -1];
  let spinning = false;
  async function draw(number) {
    if (spinning) return;
    spinning = true;
    buttons.forEach(button => button.disabled = true);
    const digits = String(number).padStart(3, "0");
    machine.classList.add("is-drawing");
    if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
      await new Promise(resolve => setTimeout(resolve, 450));
    }
    machine.classList.remove("is-drawing");
    [...display.children].forEach((slot, index) => { slot.textContent = digits[index]; });
    let group = number < 333 ? 0 : number < 666 ? 1 : 2;
    if (!groups[group].length) group = groups.findIndex(items => items.length);
    if (group >= 0) {
      const pool = groups[group];
      const index = drawIndex(pool.length, previous[group]);
      previous[group] = index;
      const prize = pool[index];
      const link = document.createElement("a");
      link.href = prize.href;
      link.textContent = digits + " · " + prize.title + " ↗";
      if (prize.image) { link.target = "_blank"; link.rel = "noopener"; }
      result.replaceChildren(link);
      const item = document.createElement("li");
      item.append(link.cloneNode(true));
      history.prepend(item);
      if (history.children.length > 30) history.lastElementChild.remove();
      machine.querySelector("[data-history-count]").textContent = String(history.children.length);
    }
    spinning = false;
    buttons.forEach(button => button.disabled = false);
  }
  for (const button of buttons) {
    button.hidden = false;
    button.addEventListener("click", () => draw(Math.floor(Math.random() * 1000)));
  }
  machine.querySelector("[data-code]").addEventListener("submit", event => {
    event.preventDefault();
    const code = new FormData(event.target).get("code");
    if (/^[0-9]{3}$/.test(code)) draw(Number(code));
  });
}

function setupArchive() {
  const dialog = document.querySelector("[data-book]");
  const trigger = document.querySelector("[data-book-open]");
  const cards = [...document.querySelectorAll(".exhibit-grid .portal-card")];
  if (!dialog?.showModal || !cards.length) return;
  const image = dialog.querySelector("[data-book-image]");
  const video = dialog.querySelector("[data-book-video]");
  let current = 0;
  function render(step) {
    current = stepPage(current, step, cards.length);
    const card = cards[current];
    const poster = card.querySelector("img").src;
    image.src = poster;
    video.pause();
    const media = card.querySelector("video")?.dataset.src;
    video.hidden = !media || matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!video.hidden) {
      video.poster = poster;
      video.src = media;
      video.play().catch(() => {});
    }
    dialog.querySelector("[data-book-count]").textContent = String(current + 1).padStart(2, "0") + " / " + String(cards.length).padStart(2, "0");
    dialog.querySelector("[data-book-title]").textContent = card.querySelector("strong").textContent;
    dialog.querySelector("[data-book-desc]").textContent = card.querySelector("small").textContent;
    dialog.querySelector("[data-book-link]").href = card.href;
    if (step && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      image.animate?.([{ transform: "perspective(900px) rotateY(" + (step * 16) + "deg)", opacity: .5 }, { transform: "none", opacity: 1 }], { duration: 330 });
    }
  }
  trigger.hidden = false;
  trigger.addEventListener("click", () => { dialog.showModal(); render(0); });
  dialog.querySelectorAll("[data-turn]").forEach(button => {
    button.addEventListener("click", () => render(Number(button.dataset.turn)));
  });
  dialog.addEventListener("keydown", event => {
    if (["ArrowLeft", "ArrowRight"].includes(event.key)) {
      event.preventDefault();
      render(event.key === "ArrowRight" ? 1 : -1);
    }
  });
  dialog.querySelector("[data-book-link]").addEventListener("click", () => dialog.close());
  dialog.addEventListener("close", () => video.pause());
}

function setupHero() {
  const button = document.querySelector("[data-explore]");
  if (!button) return;
  const hint = document.querySelector("#scroll-hint");
  hint.hidden = true;
  button.hidden = false;
  button.addEventListener("click", () => {
    hint.hidden = false;
    button.setAttribute("aria-expanded", "true");
  });

  const badge = document.querySelector("[data-network]");
  const nav = performance.getEntriesByType("navigation")[0];
  if (nav && nav.responseStart > nav.requestStart && nav.requestStart > 0) {
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    badge.textContent = (local ? "本地" : "本站") + " · " + Math.round(nav.responseStart - nav.requestStart) + " ms";
    badge.title = "页面请求至收到首字节的用时";
    badge.hidden = false;
  }

  const music = document.querySelector(".home-music");
  const toggle = document.querySelector(".music-toggle");
  toggle.hidden = false;
  music.volume = .28;
  function update() {
    toggle.setAttribute("aria-label", music.paused ? "播放背景音乐" : "暂停背景音乐");
    toggle.setAttribute("aria-pressed", String(!music.paused));
  }
  music.addEventListener("play", update);
  music.addEventListener("pause", update);
  toggle.addEventListener("click", async () => {
    if (!music.paused) { music.pause(); return; }
    try { await music.play(); } catch { toggle.setAttribute("aria-label", "播放失败，重试背景音乐"); }
  });

  const letter = document.querySelector(".letter");
  if (letter && "IntersectionObserver" in window) {
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        letter.open = true;
        observer.disconnect();
      }
    }, { threshold: .55 });
    observer.observe(letter);
    letter.addEventListener("toggle", () => observer.disconnect(), { once: true });
  }
}

function setupRoom() {
  const dialog = document.querySelector("#visitor-room");
  const trigger = document.querySelector("[data-room-open]");
  if (!dialog?.showModal || !trigger) return;
  trigger.hidden = false;
  trigger.addEventListener("click", () => dialog.showModal());
  dialog.querySelector("[data-room-cover]").addEventListener("click", () => {
    dialog.addEventListener("close", () => document.querySelector("[data-cover-open]").click(), { once: true });
    dialog.close();
  });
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

function setupFinder() {
  const dialog = document.querySelector("[data-finder]");
  if (!dialog?.showModal) return;
  const button = document.querySelector("[data-finder-open]");
  const input = dialog.querySelector("input");
  const items = [...dialog.querySelectorAll("li")];
  function filter() {
    const query = input.value.trim().toLocaleLowerCase();
    items.forEach(item => { item.hidden = !item.textContent.toLocaleLowerCase().includes(query); });
    dialog.querySelector("[data-no-articles]").hidden = items.some(item => !item.hidden);
  }
  button.hidden = false;
  button.addEventListener("click", () => { dialog.showModal(); input.focus(); filter(); });
  input.addEventListener("input", filter);
}

if (typeof document !== "undefined") {
  setupHero();
  setupArchive();
  setupFinder();
  setupDraw();
  setupRoom();
  setupVideos();
  setupContents();
  if (matchMedia("(hover: hover) and (prefers-reduced-motion: no-preference)").matches) {
    for (const card of document.querySelectorAll(".exhibit-grid .portal-card")) {
      card.addEventListener("pointermove", event => {
        const bounds = card.getBoundingClientRect();
        card.style.setProperty("--tilt-x", ((event.clientX - bounds.left) / bounds.width * 5 - 2.5) + "deg");
        card.style.setProperty("--tilt-y", (2.5 - (event.clientY - bounds.top) / bounds.height * 5) + "deg");
      });
    }
  }
  const search = document.querySelector("[data-search]");
  if (search) {
    search.hidden = false;
    search.addEventListener("click", () => window.SearchWidget?.open());
  }
}
