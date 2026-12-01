import { createRoot } from "react-dom/client";
import NavBar from "./NavBar";
import Footer from "./Footer";

export function mountSiteLayout() {
  const site = document.querySelector(".site-brand span:last-child").textContent;
  const channel = document.querySelector("[data-layout-channel]")?.dataset.layoutChannel || "home";
  const nav = document.querySelector(".site-nav--hero");
  const navLinks = [...nav.querySelector(".site-menu").children].map(el => ({
    channel: el.dataset.channel, label: el.textContent.trim(), to: el.getAttribute("href"), action: el.matches("button") ? "console" : undefined
  }));
  const room = document.getElementById("visitor-room");
  const fragments = [...room.querySelectorAll(".room-links a")].map((a,i) => ({
    id:String(i+1).padStart(2,"0"), title:a.querySelector("strong").textContent, description:a.querySelector("small").textContent,
    href:a.getAttribute("href"), action:a.dataset.action, english:["PROJECT COSMOS","THE GARDEN","TIME ARCHIVE"][i%3],cover:["projects","blog","build"][i%3]
  }));
  const updates = [...room.querySelectorAll(".post-row")].map(a => ({
    id:a.href,title:a.querySelector(".post-row-title").textContent,tag:"文章",date:a.querySelector("time")?.textContent,
    href:a.getAttribute("href"),action:"阅读文章"
  }));
  const shortcuts = [["glimmer","浮光集"],["friends","FRIENDS"],["about","关于我"]].flatMap(([id,label]) => {
    const item=navLinks.find(link=>link.label===label);
    return item ? [{id,label,href:item.to,note:"进入栏目"}] : [];
  });
  const siteNav = <NavBar navLinks={navLinks} logoSrc={nav.querySelector(".brand-avatar")?.src || nav.dataset.avatar}
    loopAudioSrc={nav.querySelector("audio").src} content={{channel,site,homepage:nav.querySelector(".site-brand").getAttribute("href"),drawHref:room.querySelector(".room-shortcuts a").getAttribute("href"),fragments,updates,shortcuts}} />;
  const headerRoot = document.createElement("div");
  headerRoot.className = "motion-navigation";
  nav.replaceWith(headerRoot);
  createRoot(headerRoot).render(siteNav);
  room.remove();
  const footer = document.querySelector(".site-footer");
  const social = Array.from(footer.querySelectorAll(".footer-social a"), a => ({href:a.href, label:a.textContent}));
  const note = footer.querySelector("small")?.textContent;
  const mount = document.createElement("div");
  footer.before(mount);
  createRoot(mount).render(<Footer channel={channel} site={site} note={note} links={social} />);
  for (const child of footer.querySelectorAll(":scope > a, :scope > small, .footer-social")) child.remove();
  footer.className = "halo-footer";
}
