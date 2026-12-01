import { useEffect, useState, useRef } from "react";
import { createPortal } from "react-dom";
import Signature from "./Signature";
import { createRoot } from "react-dom/client";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import CoverPicker from "./cover-picker/CoverPicker";
import { getInitialCoverIndex, markHomeCoverVisited, writeCoverPreference } from "./cover-picker/coverState";
import { getHeroTextStyle } from "./heroWordmarkTheme";
import { createImageLoader } from "../../templates/assets/creation-covers.mjs";
import BlogAssistant from "./BlogAssistant";
import NavBar from "./NavBar";
import About from "./About";
import Features from "./Features";
import Story from "./Story";
import Contact from "./Contact";

gsap.registerPlugin(ScrollTrigger);
const loadImage = createImageLoader();

function HeroPicker({ covers, site, initial, signature }) {
  const [current, setCurrent] = useState(initial);
  const [open, setOpen] = useState(false);
  const [ready, setReady] = useState(new Set());
  const [failed, setFailed] = useState(new Set());
  const hero = document.querySelector("[data-hero-image]");
  const pending = useRef(new Set());
  function prepare(index) {
    if (ready.has(index) || pending.current.has(index)) return;
    pending.current.add(index);
    setFailed(previous => new Set([...previous].filter(value => value !== index)));
    loadImage(covers[index - 1].src).then(() => {
      setReady(previous => new Set(previous).add(index));
    }).catch(() => {
      setFailed(previous => new Set(previous).add(index));
    }).finally(() => pending.current.delete(index));
  }
  useEffect(() => {

    function show() { setOpen(true); }
    window.addEventListener("showHeroPreview", show);
    const url = new URL(location.href);
    if (url.searchParams.get("cover") === "select") {
      show();
      url.searchParams.delete("cover");
      history.replaceState(history.state, "", url);
    }
    return () => window.removeEventListener("showHeroPreview", show);
  }, []);
  useEffect(() => {
    if (open) covers.forEach(cover => prepare(cover.index));
  }, [open]);
  useEffect(() => {
    const choice = covers[current - 1];
    hero.src = choice.src;
    hero.onerror = () => { hero.onerror = null; hero.src = hero.dataset.fallback; };
    document.querySelector("[data-hero-label]").textContent = choice.label;
    document.querySelector("[data-hero-number]").textContent = String(current).padStart(2,"0");
    for (const [name, value] of Object.entries(getHeroTextStyle(current))) {
      document.documentElement.style.setProperty(name, value);
    }
  }, [current]);
  return <>{createPortal(<Signature text={signature.text} index={current} />, signature.mount)}<CoverPicker open={open} brand={site} currentIndex={current} covers={covers}
    readyIndexes={ready} failedIndexes={failed} onRetry={prepare} onClose={() => setOpen(false)}
    onApply={index => {
      try { writeCoverPreference(localStorage, index); } catch { /* storage is optional */ }
      if (index === current && hero.getAttribute("src") !== covers[index - 1].src) hero.src = covers[index - 1].src;
      setCurrent(index);
      setOpen(false);
    }} /></>;
}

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
  let initial = 1;
  try {
    initial = getInitialCoverIndex(sessionStorage, Math.random(), performance.getEntriesByType("navigation")[0]?.type);
    markHomeCoverVisited(sessionStorage);
  } catch { /* First cover when storage is blocked. */ }
  const pinned = Number(new URL(location.href).searchParams.get("cover"));
  if (covers.some(cover => cover.index === pinned)) initial = pinned;
  const mount = document.createElement("div");
  data.after(mount);
  const signatureNode = document.querySelector(".hero-signature");
  const signature = {text:signatureNode.textContent, mount:signatureNode};
  signatureNode.className = "";
  signatureNode.replaceChildren();
  createRoot(mount).render(<HeroPicker signature={signature} covers={covers} site={site} initial={initial} />);

  const gallery = document.querySelector(".gallery-invite")?.href;
  const cards = [...document.querySelectorAll(".exhibit-grid .portal-card")].map((a, i) => ({
    index: String(i + 1).padStart(2,"0"), title: a.querySelector("strong").textContent,
    description: a.querySelector("small").textContent, note: a.querySelector("small").textContent,
    linkUrl: a.getAttribute("href"), linkText: "进入栏目", subtitle: a.querySelector("strong").textContent,
    poster: a.querySelector("img").src, src: a.querySelector("video")?.dataset.src
  }));
  const nav = document.querySelector(".site-nav--hero");
  const navLinks = [...nav.querySelector(".site-menu").children].map(el => ({
    label: el.textContent.trim(), to: el.getAttribute("href"), action: el.matches("button") ? "console" : undefined
  }));
  const room = document.getElementById("visitor-room");
  const fragments = [...room.querySelectorAll(".room-links a")].map((a,i) => ({
    id:String(i+1).padStart(2,"0"), title:a.querySelector("strong").textContent, description:a.querySelector("small").textContent,
    href:a.getAttribute("href"), action:"进入栏目", english:["PROJECT COSMOS","THE GARDEN","TIME ARCHIVE"][i%3],cover:["projects","blog","build"][i%3]
  }));
  const updates = [...room.querySelectorAll(".post-row")].map(a => ({
    id:a.href,title:a.querySelector(".post-row-title").textContent,tag:"文章",date:a.querySelector("time")?.textContent,
    href:a.getAttribute("href"),action:"阅读文章"
  }));
  const shortcuts = [["glimmer","浮光集"],["friends","FRIENDS"],["about","关于我"]].flatMap(([id,label]) => {
    const item=navLinks.find(link=>link.label===label);
    return item ? [{id,label,href:item.to,note:"进入栏目"}] : [];
  });
  const siteNav = <NavBar navLinks={navLinks} logoSrc={nav.querySelector(".brand-avatar")?.src || data.dataset.avatar}
    loopAudioSrc={nav.querySelector("audio").src} content={{site,homepage:nav.querySelector(".site-brand").getAttribute("href"),hasDraw:!!document.getElementById("draw"),fragments,updates,shortcuts}} />;
  const headerRoot = document.createElement("div");
  headerRoot.className = "motion-navigation";
  nav.replaceWith(headerRoot);
  createRoot(headerRoot).render(siteNav);
  room.remove();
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
      { id: "homepage", icon: "HP", label: "展厅入口", title: cards[0]?.title ?? site, description: cards[0]?.description ?? site, href: cards[0]?.linkUrl ?? "#articles", visual: covers[0].src, action: "进入栏目" },
      { id: "blog", icon: "BG", label: "博客文章", title: "文章归档", href: document.querySelector(".articles-heading a")?.href ?? "/archives", items: posts, visual: covers[1].src, action: "阅读文章" },
      { id: "wallpaper", icon: "WP", label: "壁纸", title: "封面画集", action: "打开原图" }
    ];
    replaceStage("draw", <Contact prizes={prizes} wallpapers={covers.map(c => ({url:c.src,label:c.label,album:site}))} />);
  }

  const mm = gsap.matchMedia();
  mm.add("(prefers-reduced-motion: no-preference)", () => {
    gsap.fromTo(".hero-frame", {clipPath:"polygon(0% 0%,100% 0%,100% 100%,0% 100%)",borderRadius:"0% 0% 0% 0%"},
      {clipPath:"polygon(14% 0%,72% 0%,88% 90%,0% 95%)",borderRadius:"0% 0% 40% 10%",ease:"power1.inOut",
       scrollTrigger:{trigger:".hero",start:"center center",end:"bottom center",scrub:true}});
  });
  window.addEventListener("load", () => ScrollTrigger.refresh(), {once:true});
}
mountHomepage();
