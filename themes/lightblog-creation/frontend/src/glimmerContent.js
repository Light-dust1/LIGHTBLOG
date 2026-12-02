export function albumPictures(root, permalink) {
  return Array.from(root.querySelectorAll("img[src]"), image => {
    const source = image.getAttribute("src").trim();
    if (!source) return null;
    try {
      const url = new URL(source, permalink);
      if (url.protocol === "https:" || url.protocol === "http:" || /^data:image\//i.test(source)) {
        const title = image.getAttribute("title");
        return { src: url.href, alt: image.getAttribute("alt") || "", ...(title ? { title } : {}) };
      }
    } catch {
      // Keep the rest of an album usable when a single attachment has an invalid URL.
    }
    return null;
  }).filter(Boolean);
}
