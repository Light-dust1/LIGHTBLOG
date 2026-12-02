import Hero from "./Hero";
import { createRoot } from "react-dom/client";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import BlogAssistant from "./BlogAssistant";
import "./site-console/site-console.css";
import "./site-console/console-themes.css";
import "./cover-picker/cover-entry.css";
import About from "./About";
import Features from "./Features";
import Story from "./Story";
import Contact from "./Contact";
import { httpUrl } from "./wallpaperGiftLoader";

gsap.registerPlugin(ScrollTrigger);
function replaceStage(id, component, render) {
  const fallback = document.getElementById(id);
  const stage = document.createElement("div");
  stage.id = id;
  stage.className = "motion-stage";
  fallback.replaceWith(stage);
  render(stage, component);
}

export function mountView() {
  const data = document.querySelector("#home-covers");
  if (!data) return;
  const roots = [];
  const render = (target, view) => {
    const root = createRoot(target);
    roots.push(root);
    root.render(view);
  };
  const site = data.dataset.site;
  const covers = [...data.content.querySelectorAll("[data-cover]")].map((item, i) =>
    ({ index: i + 1, src: item.dataset.src, label: item.dataset.label }));
  const heroCovers = (data.dataset.coverOrder || "1,2,3,4").split(",").map((artwork, position) => {
    const cover = covers[Number(artwork) - 1];
    return { ...cover, artworkIndex: cover.index, index: position + 1 };
  });
  const fallback = document.querySelector(".hero");
  const headline = fallback.querySelector("h1").textContent;
  const description = fallback.querySelector(".hero-content p").textContent;
  const signature = fallback.querySelector(".hero-signature").textContent;
  const mount = document.createElement("div");
  fallback.replaceWith(mount);
  render(mount, <Hero covers={heroCovers} site={site} headline={headline}
    description={description} signature={signature} />);

  const gallery = document.querySelector(".gallery-invite")?.href;
  const cards = [...document.querySelectorAll(".exhibit-grid .portal-card")].map((a, i) => ({
    index: String(i + 1).padStart(2,"0"), title: a.querySelector("strong").textContent,
    description: a.querySelector("small").textContent, note: a.dataset.note,
    linkUrl: a.getAttribute("href"), linkText: a.dataset.action, subtitle: a.dataset.subtitle,
    poster: a.querySelector("img").src, src: a.querySelector("video")?.dataset.src
  }));
  const finder = document.querySelector("[data-finder]");
  const assistantRoot = document.createElement("div");
  document.querySelector("[data-finder-open]").replaceWith(assistantRoot);
  const articles = [...finder.querySelectorAll("li a")].map(a => ({href:a.href,label:a.textContent}));
  render(assistantRoot, <BlogAssistant site={site} avatar={data.dataset.avatar} articles={articles} covers={covers} />);
  finder.remove();
  const postcard = document.getElementById("postcard");
  if (postcard) replaceStage("postcard", <About site={site} image={postcard.querySelector("img").src} title={postcard.querySelector("h2").textContent} />, render);
  if (cards.length) replaceStage("exhibition", <Features cards={cards} gallery={gallery} stills={[covers[0].src, covers[3].src]} stillVideos={[data.dataset.stillFour,data.dataset.stillFive]} />, render);
  const letter = document.getElementById("letter");
  if (letter) replaceStage("letter", <Story site={site} image={letter.querySelector("img").src} title={letter.querySelector("summary").textContent}
    description={letter.querySelector(".letter p").textContent} href={letter.querySelector("a").href} />, render);
  const draw = document.getElementById("draw");
  if (draw) {
    const posts = [...draw.querySelectorAll("[data-draw-post]")].map(link => ({title: link.textContent, href: link.href}));
    const config = draw.querySelector("[data-draw-config]").content;
    const sources = [
      { id: "homepage", key: "homeSource", icon: "HP", label: "Homepage Source",
        title: "Homepage Learning Reference", action: "Open reference",
        description: "The reference homepage grew out of Adrian Hajdin's award-winning website tutorial. Explore the original project and the techniques behind its visual design.",
        href: "https://github.com/adrianhajdin/award-winning-website#introduction", visual: covers[0].src },
      { id: "blog", key: "blogSource", icon: "BG", label: "Blog Source",
        title: "Blog Subpage Source", action: "Visit Butterfly",
        description: "This Halo blog uses the Butterfly reading layout. The original Butterfly documentation covers the theme design, configuration and attribution.",
        href: "https://butterfly.js.org/", visual: covers[1].src },
    ];
    const prizes = sources.map(prize => {
      const fields = config.querySelector(`[data-prize="${prize.key}"]`).dataset;
      return { ...prize, title: fields.title || prize.title, description: fields.description || prize.description,
        action: fields.action || prize.action, href: httpUrl(fields.href, document.baseURI) || prize.href };
    });
    if (posts.length) {
      Object.assign(prizes[1], { label: "博客文章", items: posts, action: "阅读文章", description: "" });
    }
    prizes.push({ id: "wallpaper", icon: "WP", label: "Wallpaper Gift", title: "A Gallery Wallpaper Gift" });
    const wallpapers = [...config.querySelectorAll("[data-wallpaper]")].map(({ dataset }) => ({
      url: httpUrl(dataset.url, document.baseURI), previewUrl: httpUrl(dataset.previewUrl, document.baseURI),
      label: dataset.label || "Gallery Gift", album: site,
    })).filter(wall => wall.url);
    const fallback = covers.map(c => ({url: c.src, label: c.label, album: site}));
    replaceStage("draw", <Contact prizes={prizes} wallpapers={wallpapers.length ? wallpapers : fallback}
      wallpaperEndpoint={draw.dataset.wallpaperEndpoint} />, render);
  }

  const refresh = () => ScrollTrigger.refresh();
  const frame = requestAnimationFrame(refresh);
  if (document.readyState !== "complete") window.addEventListener("load", refresh, {once:true});
  return () => {
    cancelAnimationFrame(frame);
    window.removeEventListener("load", refresh);
    roots.reverse().forEach(root => root.unmount());
  };
}
