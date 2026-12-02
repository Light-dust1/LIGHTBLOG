const tags = new Set("h1 h2 h3 h4 h5 h6 p div span section blockquote pre code kbd q strong b em i del s u sup sub mark br hr ul ol li dl dt dd figure figcaption img audio video source a table caption thead tbody tfoot tr th td details summary time".split(" "));
const omitted = new Set(["script", "style", "noscript", "template", "iframe", "object", "svg", "math", "form"]);
const attributes = new Set(["alt", "title", "colspan", "rowspan", "scope", "start", "reversed", "datetime", "lang", "dir"]);
const sectionPrefix = "chronicle-prose-";

export function openProseFragment(root, hash) {
  if (!hash || hash === "#") return;
  let id;
  try {
    id = decodeURIComponent(hash.slice(1));
  } catch {
    return;
  }
  const exact = root.ownerDocument.getElementById(id);
  const section = root.contains(exact) ? exact : root.ownerDocument.getElementById(sectionPrefix + id);
  if (section && root.contains(section)) section.scrollIntoView({block: "start", behavior: "instant"});
}

export function countWords(text) {
  const separated = text.replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu, " $& ");
  return (separated.match(/[\p{L}\p{M}\p{N}]+/gu) || []).length;
}

export const readingMinutes = words => Math.max(1, Math.ceil(words / 300));

export function prepareProse(html, base) {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const node of template.content.querySelectorAll("*")) {
    const tag = node.localName;
    if (omitted.has(tag) || node.namespaceURI !== "http://www.w3.org/1999/xhtml") {
      node.remove();
      continue;
    }
    if (!tags.has(tag)) {
      node.replaceWith(...node.childNodes);
      continue;
    }
    const opensTab = tag === "a" && node.getAttribute("target") === "_blank";
    for (const attr of [...node.attributes]) {
      const {name, value} = attr;
      if (attributes.has(name)) continue;
      if (name === "id") { node.id = sectionPrefix + value; continue; }
      if (tag === "a" && name === "href" && value.startsWith("#")) {
        node.setAttribute(name, "#" + sectionPrefix + value.slice(1));
        continue;
      }
      if (name === "class" && ["pre", "code"].includes(tag)) {
        const language = value.split(/\s+/).find(token => /^(?:lang|language)-[\w#+-]+$/.test(token));
        if (language) { node.className = language; continue; }
      }
      if ((tag === "a" && name === "href") || (["img","video","audio","source"].includes(tag) && name === "src") ||
          (tag === "video" && name === "poster")) {
        try {
          const url = new URL(value, base);
          if (["http:", "https:"].includes(url.protocol) || (tag === "a" && url.protocol === "mailto:")) {
            node.setAttribute(name, url.href);
            continue;
          }
        } catch { /* Discard invalid editor URLs. */ }
      }
      node.removeAttribute(name);
    }
    if (opensTab && node.hasAttribute("href")) {
      node.setAttribute("target", "_blank");
      node.setAttribute("rel", "noopener noreferrer");
    }
    if (tag === "audio" || tag === "video") {
      node.setAttribute("controls", "");
      node.setAttribute("preload", "none");
    }
  }
  const paragraphs = template.content.cloneNode(true);
  paragraphs.querySelectorAll("br,p,li,td,th,pre,h1,h2,h3,h4,h5,h6").forEach(el => el.append(" "));
  return {fragment: template.content, words: countWords(paragraphs.textContent)};
}
