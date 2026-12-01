import Hero from "./Hero";
import { createRoot } from "react-dom/client";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import BlogAssistant from "./BlogAssistant";
import { mountSiteLayout } from "./mountSiteLayout";
import About from "./About";
import Features from "./Features";
import Story from "./Story";
import Contact from "./Contact";

gsap.registerPlugin(ScrollTrigger);
function replaceStage(id, component) {
  const fallback = document.getElementById(id);
  const stage = document.createElement("div");
  stage.id = id;
  stage.className = "motion-stage";
  fallback.replaceWith(stage);
  createRoot(stage).render(component);
}

function mountHomepage() {
  const data = document.querySelector("#home-covers");
  if (!data) return;
  const site = data.dataset.site;
  const covers = [...data.content.querySelectorAll("[data-cover]")].map((item, i) =>
    ({ index: i + 1, src: item.dataset.src, label: item.dataset.label }));
  const fallback = document.querySelector(".hero");
  const headline = fallback.querySelector("h1").textContent;
  const description = fallback.querySelector(".hero-content p").textContent;
  const signature = fallback.querySelector(".hero-signature").textContent;
  const mount = document.createElement("div");
  fallback.replaceWith(mount);
  createRoot(mount).render(<Hero covers={covers} site={site} headline={headline}
    description={description} signature={signature} />);

  const gallery = document.querySelector(".gallery-invite")?.href;
  const cards = [...document.querySelectorAll(".exhibit-grid .portal-card")].map((a, i) => ({
    index: String(i + 1).padStart(2,"0"), title: a.querySelector("strong").textContent,
    description: a.querySelector("small").textContent, note: a.querySelector("small").textContent,
    linkUrl: a.getAttribute("href"), linkText: "进入栏目", subtitle: a.querySelector("strong").textContent,
    poster: a.querySelector("img").src, src: a.querySelector("video")?.dataset.src
  }));
  mountSiteLayout();
  const finder = document.querySelector("[data-finder]");
  const assistantRoot = document.createElement("div");
  document.querySelector("[data-finder-open]").replaceWith(assistantRoot);
  const articles = [...finder.querySelectorAll("li a")].map(a => ({href:a.href,label:a.textContent}));
  createRoot(assistantRoot).render(<BlogAssistant site={site} avatar={data.dataset.avatar} articles={articles} covers={covers} />);
  finder.remove();
  const postcard = document.getElementById("postcard");
  if (postcard) replaceStage("postcard", <About site={site} image={postcard.querySelector("img").src} title={postcard.querySelector("h2").textContent} />);
  if (cards.length) replaceStage("exhibition", <Features cards={cards} gallery={gallery} stills={[covers[0].src, covers[3].src]} stillVideos={[data.dataset.stillFour,data.dataset.stillFive]} />);
  const letter = document.getElementById("letter");
  if (letter) replaceStage("letter", <Story site={site} image={letter.querySelector("img").src} title={letter.querySelector("summary").textContent}
    description={letter.querySelector(".letter p").textContent} href={letter.querySelector("a").href} />);
  const draw = document.getElementById("draw");
  if (draw) {
    const posts = [...draw.querySelectorAll("[data-draw-post]")].map(link => ({title: link.textContent, href: link.href}));
    const prizes = [
      { id: "homepage", icon: "HP", label: "展厅入口", title: cards[0]?.title ?? site, description: cards[0]?.description ?? site, href: cards[0]?.linkUrl ?? data.dataset.blog, visual: covers[0].src, action: "进入栏目" },
      { id: "blog", icon: "BG", label: "博客文章", title: "文章归档", href: data.dataset.blog, items: posts, visual: covers[1].src, action: "阅读文章" },
      { id: "wallpaper", icon: "WP", label: "壁纸", title: "封面画集", action: "打开原图" }
    ];
    replaceStage("draw", <Contact prizes={prizes} wallpapers={covers.map(c => ({url:c.src,label:c.label,album:site}))} />);
  }

  window.addEventListener("load", () => ScrollTrigger.refresh(), {once:true});
}
mountHomepage();
