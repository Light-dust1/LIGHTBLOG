import {legacyFallback, legacyTarget, resolveLegacyRoute} from "./legacyRoutes.js";
import {openOwnerApp} from "./ownerApp.js";

const panel = document.querySelector("[data-legacy-route]");
const message = panel.querySelector("[role=status]");
const fallback = panel.querySelector("a");
const current = location.href;
const target = legacyTarget(panel.dataset.legacyRoute);
if (!(target?.kind === "management" && openOwnerApp(panel, message))) {
  fallback.href = legacyFallback(panel.dataset, target, current);
  if (!target) {
    message.textContent = "此页面没有对应的旧链接。";
  } else {
    resolveLegacyRoute(panel.dataset, target, current, {signal: AbortSignal.timeout(8000)})
      .then(destination => location.replace(destination))
      .catch(() => { message.textContent = "暂时无法打开旧链接。可以刷新重试，或打开所属栏目。"; });
  }
}
