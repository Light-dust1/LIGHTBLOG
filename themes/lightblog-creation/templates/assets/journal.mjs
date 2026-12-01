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
  setupHero();
  setupContents();
  const copyFriend = document.querySelector("[data-copy-friend]");
  copyFriend?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(document.querySelector("[data-friend-card]").textContent);
      copyFriend.textContent = "已复制";
    } catch {
      copyFriend.textContent = "请选中文字复制";
    }
  });
  const search = document.querySelector("[data-search]");
  if (search) {
    search.hidden = false;
    search.addEventListener("click", () => window.SearchWidget?.open());
  }
}
