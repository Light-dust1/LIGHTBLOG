const content = document.getElementById("content-inner");
const article = content?.querySelector("article#article-container");
const gallery = content?.querySelector(".gallery-group-main");

if (article || gallery) {
  const key = article ? "lightblogArticleScroll" : "lightblogGalleryScroll";
  window.addEventListener("pagehide", () => {
    history.replaceState({...history.state, [key]: {x: scrollX, y: scrollY}}, "");
  });

  window.addEventListener("pageshow", async event => {
    const traversal = performance.getEntriesByType("navigation")[0]?.type === "back_forward";
    const saved = history.state?.[key];
    if ((!event.persisted && !traversal) || !saved || history.scrollRestoration !== "auto") return;

    // Chromium can restore its offset while Butterfly is still translating the content.
    const interruption = new AbortController();
    const abort = () => interruption.abort();
    for (const type of ["wheel", "touchmove", "pointerdown", "keydown", "pagehide"]) {
      window.addEventListener(type, abort, {once: true, passive: true, signal: interruption.signal});
    }
    const entrance = content.getAnimations().find(animation => animation.animationName === "bottom-top");
    await Promise.allSettled([document.fonts.ready, entrance?.finished]);
    requestAnimationFrame(() => {
      if (!interruption.signal.aborted) window.scrollTo({left: saved.x, top: saved.y, behavior: "instant"});
      abort();
    });
  });
}
