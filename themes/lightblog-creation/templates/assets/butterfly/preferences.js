/* Butterfly head helpers for a Halo blog rendered with full-page navigation. */
(() => {
  const root = document.documentElement;
  const prefix = "lightblog-butterfly:";
  const preferences = {
    set(key, value, days) {
      try {
        localStorage.setItem(prefix + key, JSON.stringify({ value, expiry: Date.now() + days * 86400000 }));
      } catch { /* Private browsing can disable persistence. */ }
    },
    get(key) {
      try {
        const saved = JSON.parse(localStorage.getItem(prefix + key));
        if (saved?.expiry > Date.now()) return saved.value;
        localStorage.removeItem(prefix + key);
      } catch { /* Ignore expired or unreadable preferences. */ }
    }
  };
  function setAppearance(mode) {
    root.dataset.theme = mode;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = mode === "dark" ? "#0d0d0d" : "#ffffff";
  }
  window.btf = {
    saveToLocal: preferences,
    activateLightMode: () => setAppearance("light"),
    activateDarkMode: () => setAppearance("dark"),
    getScript(url) {
      return new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.onload = resolve;
        script.onerror = reject;
        script.src = url;
        document.head.append(script);
      });
    },
    addGlobalFn(key, callback, name, parent = window) {
      if (key.startsWith("pjax")) return;
      parent.globalFn ??= {};
      const callbacks = parent.globalFn[key] ??= {};
      callbacks[name || Object.keys(callbacks).length] = callback;
    }
  };
  setAppearance(preferences.get("theme") === "dark" ? "dark" : "light");
  root.classList.toggle("hide-aside", preferences.get("aside-status") === "hide");
  if (/iPad|iPhone|iPod|Macintosh/.test(navigator.userAgent)) root.classList.add("apple");
})();
