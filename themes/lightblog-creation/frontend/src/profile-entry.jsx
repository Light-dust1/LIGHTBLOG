import { createRoot } from "react-dom/client";
import ServerInfoPanel from "./ServerInfoPanel";

const host = document.querySelector(".about-route-shadow");
const template = host.querySelector("template");
const shadow = host.shadowRoot || host.attachShadow({ mode:"open" });
if (template) {
  shadow.append(template.content);
  template.remove();
}

for (const project of shadow.querySelectorAll(".project")) {
  project.addEventListener("mousemove", event => {
    const rect = project.getBoundingClientRect();
    project.style.setProperty("--mx", `${(event.clientX - rect.left) / rect.width * 100}%`);
    project.style.setProperty("--my", `${(event.clientY - rect.top) / rect.height * 100}%`);
  });
  project.addEventListener("mouseleave", () => {
    project.style.setProperty("--mx", "50%");
    project.style.setProperty("--my", "50%");
  });
}

for (const row of shadow.querySelectorAll(".marquee")) {
  const track = row.querySelector(".marquee-track");
  const items = Array.from(track.children);
  const measure = () => {
    track.replaceChildren(...items);
    // All pills in one row move by exactly one original sequence, including the final gap.
    const copies = items.map(item => item.cloneNode(true));
    track.append(...copies);
    const width = copies[0].offsetLeft - items[0].offsetLeft;
    if (!width) return;
    const sequences = Math.ceil(row.clientWidth * 2 / width);
    for (let i = 2; i < sequences; i++) track.append(...items.map(item => item.cloneNode(true)));
    track.style.setProperty("--loop-offset", `-${width}px`);
  };
  new ResizeObserver(measure).observe(row);
  document.fonts.ready.then(measure);
  window.addEventListener("load", measure, { once:true });
}

const requested = new URL(location.href);
if (requested.searchParams.has("project")) {
  requested.searchParams.delete("project");
  history.replaceState(history.state, "", requested);
}

const panel = host.querySelector("[data-server-panel]");
createRoot(panel).render(<ServerInfoPanel endpoint={panel.dataset.endpoint} />);
