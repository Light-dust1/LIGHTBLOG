import {legacyFallback, legacyTarget, missingPageTarget, resolveLegacyRoute} from "./legacyRoutes.js";
import {openOwnerApp} from "./ownerApp.js";

const panel = document.querySelector("[data-legacy-route], [data-legacy-missing]");
const message = panel.querySelector("[role=status]");
const fallback = panel.querySelector("a");
const current = location.href;
const missing = panel.hasAttribute("data-legacy-missing");
const target = missing ? missingPageTarget(panel.dataset.home, current) : legacyTarget(panel.dataset.legacyRoute);
if ((!missing || target) && !(target?.kind === "management" && openOwnerApp(panel, message))) {
  message.hidden = false;
  fallback.href = legacyFallback(panel.dataset, target, current);
  if (!target) {
    message.textContent = "此页面没有对应的旧链接。";
  } else {
    if (missing) fallback.textContent = "打开所属栏目";
    resolveLegacyRoute(panel.dataset, target, current, {signal: AbortSignal.timeout(8000)})
      .then(destination => location.replace(destination))
      .catch(() => { message.textContent = "暂时无法打开旧链接。可以刷新重试，或打开所属栏目。"; });
  }
}
