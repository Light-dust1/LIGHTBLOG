import { createRoot } from "react-dom/client";
import ServerInfoPanel from "./ServerInfoPanel";

export function mountView() {
  const host = document.querySelector(".about-route-shadow");
  if (!host) return;
  const lifetime = new AbortController();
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
      if (lifetime.signal.aborted) return;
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
    const observer = new ResizeObserver(measure);
    observer.observe(row);
    lifetime.signal.addEventListener("abort", () => observer.disconnect(), {once:true});
    document.fonts.ready.then(measure);
    window.addEventListener("load", measure, { once:true, signal:lifetime.signal });
  }

  const requested = new URL(location.href);
  if (requested.searchParams.has("project")) {
    requested.searchParams.delete("project");
    history.replaceState(history.state, "", requested);
  }

  const panel = host.querySelector("[data-server-panel]");
  const root = createRoot(panel);
  root.render(<ServerInfoPanel endpoint={panel.dataset.endpoint} />);
  return () => {
    lifetime.abort();
    root.unmount();
  };
}
