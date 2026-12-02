import { createRoot } from "react-dom/client";
import { flushSync } from "react-dom";
import { mountSiteLayout } from "./mountSiteLayout";

const stateKey = "lightblogImmersive";
const shellURL = new URL(import.meta.url);
const assets = new URL(".", shellURL);
const viewFiles = new Set(["home-motion.js", "profile.js", "glimmer.js", "videos.js", "friends.js", "guestbook.js", "album.js"]);
const channels = new Set(["", "profile", "glimmer", "videos", "friends", "guestbook", "album"]);

function viewURL(page, url) {
  const files = page.querySelectorAll("link[data-immersive-view]");
  if (files.length !== 1 || !page.querySelector(".site-nav--hero") || !page.querySelector("#visitor-room")) return;
  const entry = new URL(files[0].getAttribute("href"), url);
  if (entry.origin === assets.origin && entry.pathname.startsWith(assets.pathname) &&
    viewFiles.has(entry.pathname.slice(assets.pathname.length))) return entry.href;
}

const styleSelector = 'link[rel="stylesheet"][href]';
const styles = new Map();
for (const link of document.querySelectorAll(styleSelector)) {
  styles.set(link.href, link);
  if (document.body.contains(link)) document.head.append(link);
}

function loadStyles(page, url, signal) {
  const wanted = new Map();
  const added = [];
  const waiting = [];
  for (const source of page.querySelectorAll(styleSelector)) {
    const href = new URL(source.getAttribute("href"), url).href;
    if (wanted.has(href)) continue;
    let link = styles.get(href);
    if (!link) {
      link = document.importNode(source, false);
      link.href = href;
      added.push(link);
      waiting.push(new Promise((resolve, reject) => {
        link.addEventListener("load", resolve, {once:true});
        link.addEventListener("error", reject, {once:true});
        signal.addEventListener("abort", reject, {once:true});
      }));
      document.head.append(link);
    }
    wanted.set(href, link);
  }
  return {wanted, added, ready: Promise.all(waiting)};
}

const entry = viewURL(document, location.href);
if (entry) startLayout(entry);

function startLayout(initialEntry) {
  const rawNav = document.querySelector(".site-nav--hero");
  const home = new URL(rawNav.querySelector(".site-brand").href);
  const menuPaths = new Set([...rawNav.querySelectorAll('.site-menu a[data-channel][href]')]
    .map(link => new URL(link.href)).filter(url => url.origin === home.origin).map(url => url.pathname));
  const header = document.createElement("div");
  header.className = "motion-navigation";
  const content = document.createElement("div");
  content.dataset.immersiveContent = "";
  content.style.display = "contents";
  content.append(...document.body.childNodes);
  document.body.append(header, content);

  const navRoot = createRoot(header);
  let unmountFooter;
  let unmountView;
  let pending;
  let displayed = new URL(location.href);
  const mark = () => history.replaceState({...history.state, [stateKey]:true}, "");
  const cancelNavigation = () => pending?.abort();
  function sameView(first, second) {
    if (first.pathname !== second.pathname) return false;
    if (first.search === second.search) return true;
    // The home view stays mounted when the picker consumes its URL command.
    if (first.pathname !== home.pathname || first.searchParams.get("channel") ||
      first.searchParams.get("cover") !== "select") return false;
    const search = new URLSearchParams(first.search);
    search.delete("cover");
    return search.toString() === second.searchParams.toString();
  }
  const mount = module => {
    flushSync(() => {
      unmountFooter = mountSiteLayout(navRoot, navigate, cancelNavigation);
      unmountView = module.mountView();
    });
    displayed = new URL(location.href);
  };

  function nativeNavigation(url, traversal) {
    if (traversal) location.reload();
    else location.assign(url);
  }

  async function navigate(url, traversal = false) {
    cancelNavigation();
    if (!traversal && !url.hash && sameView(displayed, url)) {
      if (url.href !== location.href || displayed.search !== url.search) {
        history.pushState({...history.state, [stateKey]:true}, "", url);
      }
      displayed = url;
      window.scrollTo({top:0, behavior:"smooth"});
      return;
    }
    const request = new AbortController();
    pending = request;
    let sheets;
    try {
      const response = await fetch(url, {signal:request.signal, credentials:"same-origin", headers:{Accept:"text/html"}});
      if (!response.ok || response.redirected) throw new Error("Page needs document navigation");
      const page = new DOMParser().parseFromString(await response.text(), "text/html");
      const nextEntry = viewURL(page, url);
      const nextShell = page.querySelector("script[data-immersive-shell]")?.getAttribute("src");
      const knownScripts = [...page.querySelectorAll("script")].every(script =>
        script.matches("[data-immersive-shell]") || script.type === "application/json" ||
        (script.src && new URL(script.getAttribute("src"), url).pathname === new URL("journal.mjs", assets).pathname));
      if (!nextEntry || !nextShell || new URL(nextShell, url).href !== shellURL.href || !knownScripts) {
        throw new Error("Page needs its own document");
      }
      sheets = loadStyles(page, url, request.signal);
      const [module] = await Promise.all([import(nextEntry), sheets.ready]);
      if (request.signal.aborted) return;

      unmountView?.();
      unmountFooter?.();
      if (!traversal) history.pushState({[stateKey]:true}, "", url);
      page.body.querySelectorAll('script:not([type="application/json"]), link[rel="stylesheet"], link[data-immersive-view]')
        .forEach(node => node.remove());
      document.body.className = page.body.className;
      document.title = page.title;
      content.replaceChildren(...page.body.childNodes);
      for (const [href, link] of styles) if (!sheets.wanted.has(href)) link.remove();
      const ordered = [...sheets.wanted.values()];
      if ([...document.head.querySelectorAll(styleSelector)].some((link, index) => link !== ordered[index])) {
        document.head.append(...ordered);
      }
      styles.clear();
      for (const [href, link] of sheets.wanted) styles.set(href, link);
      sheets = null;
      mount(module);
      window.scrollTo({top:0, behavior:"instant"});
      if (url.hash) {
        document.getElementById(decodeURIComponent(url.hash.slice(1)))?.scrollIntoView();
      } else {
        const mountedView = displayed;
        // ScrollTrigger can restore a cached position in the first frame after mounting.
        requestAnimationFrame(() => {
          if (!pending && displayed === mountedView && location.href === mountedView.href && window.scrollY !== 0) {
            window.scrollTo({top:0, behavior:"instant"});
          }
        });
      }
    } catch {
      if (!request.signal.aborted) nativeNavigation(url, traversal);
    } finally {
      sheets?.added.forEach(link => link.remove());
      if (pending === request) pending = null;
    }
  }

  import(initialEntry).then(module => {
    mount(module);
    mark();
    document.addEventListener("click", event => {
      if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      const link = event.target.closest?.("a[href]");
      if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== home.origin) return;
      if (sameView(displayed, url)) {
        cancelNavigation();
        return;
      }
      const supported = url.pathname === home.pathname ? channels.has(url.searchParams.get("channel") || "")
        : menuPaths.has(url.pathname) || link.classList.contains("glimmer-polaroid");
      if (!supported) return;
      event.preventDefault();
      navigate(url);
    });
    window.addEventListener("popstate", event => {
      const url = new URL(location.href);
      if (sameView(displayed, url)) {
        cancelNavigation();
        displayed = url;
      } else if (event.state?.[stateKey]) navigate(url, true);
      else cancelNavigation();
    });
  });
}
