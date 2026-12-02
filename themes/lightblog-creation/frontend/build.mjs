import { build } from "esbuild";
import postcss from "postcss";
import tailwind from "tailwindcss";
import config from "./tailwind.config.js";
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { publicLegacyRoutes } from "./src/legacyRoutes.js";
process.chdir(fileURLToPath(new URL(".", import.meta.url)));
const output = "../templates/assets/";
await writeFile(output + "legacy-routes.json", JSON.stringify(publicLegacyRoutes, null, 2) + "\n");
const bundle = await build({
  entryPoints: ["src/home.jsx"], bundle: true, format: "esm", jsx: "automatic", target: "es2020",
  minify: true, legalComments: "eof", outfile: "home-motion.js", write: false,
  define: { "process.env.NODE_ENV": '"production"' }
});
const css = await readFile("src/stages.css", "utf8");
const extras = await readFile("src/halo.css","utf8");
const navigation = await readFile("src/navigation.css","utf8");
const input = "@tailwind base;\n@tailwind components;\n@tailwind utilities;\n" + css + navigation;
config.content = ["./src/**/*.{js,jsx}"];
config.corePlugins = { preflight: false };
const utility = await postcss([tailwind(config)]).process(input, { from: "src/stages.css" });
const picker = bundle.outputFiles.find(file => file.path.endsWith(".css")).text;
const styles = await build({stdin:{contents:utility.css + picker + extras,loader:"css"},minify:true,write:false});
await writeFile(output + "home-motion.css",styles.outputFiles[0].contents);
await writeFile(output + "home-motion.js",bundle.outputFiles.find(file => file.path.endsWith(".js")).contents);

const seasonal = await build({stdin:{contents:await readFile("src/seasonal.css","utf8"),loader:"css"},minify:true,write:false});
await writeFile(output + "seasonal.css",seasonal.outputFiles[0].contents);

await build({
  entryPoints: ["src/gallery/main.js"],
  outfile: output + "gallery.js",
  bundle: true,
  format: "esm",
  target: "es2022",
  supported: { "template-literal": false },
  minify: true,
  legalComments: "eof"
});

const pages = await build({
  write: false,
  entryPoints: { "legacy-entry": "src/legacy-entry.js", "blog-search": "src/BlogSearch.js", "blog-gallery": "src/blogGallery.js", "blog-code": "src/blogCode.js", "chronicle-reader": "highlight.js/styles/atom-one-dark.css", chronicle: "src/Chronicle.tsx", videos: "src/Videos.jsx", album: "src/GalleryAlbumPage.jsx", glimmer: "src/glimmer.js", friends: "src/FriendsPage.jsx", guestbook: "src/GuestbookPage.jsx", personal: "src/personal-entry.jsx", profile: "src/profile-entry.jsx" },
  outdir: output,
  bundle: true,
  format: "esm",
  jsx: "automatic",
  target: "es2020",
  minify: true,
  legalComments: "eof",
  plugins: [{
    name: "shared-syntax-highlighter",
    setup: builder => builder.onResolve({ filter: /^highlight\.js$/ }, () => ({
      path: "./syntax-highlight.js",
      external: true,
    })),
  }],
  define: { "process.env.NODE_ENV": '"production"' }
});

await build({
  entryPoints: ["src/syntaxHighlight.js"], outfile: output + "syntax-highlight.js",
  bundle: true, format: "esm", target: "es2020", supported: { "template-literal": false },
  minify: true, legalComments: "eof",
});

// The shared layout stylesheet already contains the navigation and console styles.
for (const file of pages.outputFiles) {
  if (!file.path.endsWith("personal.css")) await writeFile(file.path, file.contents);
}

const albumUtilities = await postcss([tailwind({
  ...config,
  content: ["./src/GalleryAlbumPage.jsx"],
  important: ".album-view"
})]).process("@tailwind utilities", { from: "src/GalleryAlbumPage.jsx" });
const albumCSS = await build({
  stdin: { contents: await readFile("src/album.css", "utf8") + albumUtilities.css, loader: "css" },
  minify: true, write: false
});
await writeFile(output + "album.css", albumCSS.outputFiles[0].contents);

await build({
  entryPoints: ["console/creation-desk.js"],
  outfile: "../ui-plugin/dist/main.js",
  bundle: true,
  format: "iife",
  target: "es2020",
});
