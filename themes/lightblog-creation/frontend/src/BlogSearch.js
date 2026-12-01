import docsearch from "@docsearch/js/docsearch";
import "@docsearch/css/dist/style.css";
import {haloSearch} from "./haloPostSearch.js";

function bodyText(markup) {
  // A template keeps article images and embedded media inert while extracting the search snippet.
  const template = document.createElement("template");
  template.innerHTML = markup;
  template.content.querySelectorAll("script, style, noscript").forEach(node => node.remove());
  template.content.querySelectorAll("br, p, li, h1, h2, h3, h4, h5, h6").forEach(node => node.append(" "));
  return template.content.textContent.replace(/\s+/g, " ").trim();
}

const container = document.querySelector("#docsearch");
const opener = document.querySelector("#search-button > .search");
if (container && opener) {
  const preview = new URL(location.href).searchParams.get("preview-theme");
  const searchPosts = haloSearch(container.dataset.endpoint, location.origin, preview, bodyText);
  async function search(parameters) {
    const field = document.querySelector(".DocSearch-Input");
    try {
      return await searchPosts(parameters);
    } catch (error) {
      if (error.name !== "RetryError") throw error;
      if (field?.isConnected && parameters.requests.some(request => request.query === field.value)) {
        const bar = field.closest(".DocSearch-SearchBar");
        bar.parentElement.querySelector(".halo-search-error")?.remove();
        bar.after(document.querySelector("#blog-search-error").content.cloneNode(true));
      }
      return {results: parameters.requests.map(request => ({index: request.indexName, hits: [], nbHits: 0}))};
    }
  }
  function clearError(event) {
    event.target.closest(".DocSearch-Modal")?.querySelector(".halo-search-error")?.remove();
  }
  document.addEventListener("input", clearError);
  document.addEventListener("reset", clearError);
  const instance = docsearch({
    container,
    // DocSearch requires a client identity. All queries are resolved by the same-origin Halo adapter.
    appId: "LIGHTBLOG", apiKey: "local", indices: [preview || "halo-posts"], insights: false,
    placeholder: "搜索文章",
    transformSearchClient: client => ({...client, search}),
    onClose: () => { if (document.activeElement === document.body) opener.focus(); },
  });
  opener.addEventListener("click", () => instance.open());
}

document.querySelectorAll("#nav .site-page[role=button]").forEach(control => {
  control.addEventListener("keydown", event => {
    if (event.key === " " || event.key === "Enter") {
      event.preventDefault();
      control.click();
    }
  });
});
