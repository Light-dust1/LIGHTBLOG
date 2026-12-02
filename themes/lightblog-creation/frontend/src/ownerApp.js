export function openOwnerApp(panel, message) {
  const hostname = panel.dataset.ownerAppHost?.trim().toLowerCase();
  if (!hostname || location.protocol !== "https:" || location.hostname !== hostname) return false;

  document.body.classList.add("owner-app");
  panel.querySelector("h1").hidden = false;
  message.textContent = "登录 Halo 后可进入创世内容管理台。";

  const addLink = (rel, href) => {
    const link = document.createElement("link");
    link.rel = rel;
    link.href = href;
    document.head.append(link);
  };
  addLink("manifest", "/manifest.webmanifest");
  addLink("apple-touch-icon", "/pwa-icon-192.png");
  addLink("stylesheet", "/owner-app.css");
  for (const [name, content] of [["theme-color", "#fffaf2"], ["mobile-web-app-capable", "yes"],
    ["apple-mobile-web-app-capable", "yes"]]) {
    const meta = document.createElement("meta");
    meta.name = name;
    meta.content = content;
    document.head.append(meta);
  }

  navigator.serviceWorker?.register("/sw.js", {scope: "/app"}).catch(() => {});
  return true;
}
