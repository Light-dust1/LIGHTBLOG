const offlinePage = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="#fffaf2">
<title>站长工作台 · LIGHTBLOG 创世</title>
<style>
body { min-height: 100svh; margin: 0; display: grid; place-items: center;
  background: #fffaf2; color: #241c17; font: 1rem/1.6 system-ui, sans-serif; }
main { width: min(25rem, calc(100% - 2rem)); }
h1 { font-size: 1.5rem; }
a { color: #382e27; }
</style></head><body><main>
<h1>站长工作台</h1><p role="status">当前离线。重新联网后可登录 Halo。</p>
<a href="/app">重新连接</a>
</main></body></html>`;

self.addEventListener("install", event => event.waitUntil(self.skipWaiting()));
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("fetch", event => {
  const {request} = event;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  const {origin, pathname} = new URL(request.url);
  if (origin !== self.location.origin || !["/app", "/app/"].includes(pathname)) return;

  event.respondWith(fetch(request, {cache: "no-store"}).catch(() => new Response(offlinePage, {
    headers: {"Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store"},
  })));
});
