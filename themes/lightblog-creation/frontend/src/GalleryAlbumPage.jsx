import { createRoot } from "react-dom/client";
import { TiLocationArrow } from "react-icons/ti";
import { albumPictures } from "./glimmerContent";

const albumTones = new Map([
  ["blue", "from-[#EAF6FF] via-[#F7F1FF] to-[#FFF5FA]"],
  ["pink", "from-[#FFF8F1] via-[#FFEAF4] to-[#F6FBFF]"],
  ["mint", "from-[#F6FBFF] via-[#ECFFF7] to-[#FFF8F1]"],
]);

function countVisit({visitEndpoint, visitName}) {
  if (!visitEndpoint || !visitName) return;
  try {
    if (localStorage.getItem("haloTracker.disabled")) return;
  } catch {
    return;
  }
  // Halo's document tracker binds its resource when the script runs. An album can mount within the existing page.
  fetch(visitEndpoint, {
    method: "POST",
    keepalive: true,
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({group: "content.halo.run", plural: "posts", name: visitName}),
  }).catch(() => {});
}

const GalleryAlbumPage = ({ album, back }) => {
  return (
    <div className="relative min-h-screen overflow-hidden bg-[#fff8f1] pt-24 text-[#241322]">
      <div
        className={`pointer-events-none fixed inset-0 -z-10 bg-gradient-to-br ${album.tone}`}
        aria-hidden="true"
      />
      <div className="pointer-events-none fixed -right-24 top-28 -z-10 h-80 w-80 rounded-full bg-white/55 blur-3xl" />

      <header className="container mx-auto px-5 pb-8 md:px-10">
        <a
          href={back}
          className="inline-flex items-center gap-2 rounded-full border border-white/70 bg-white/65 px-4 py-2 text-xs font-bold uppercase tracking-[0.2em] text-[#5f4b52] shadow-[0_14px_38px_rgba(95,75,82,0.12)] backdrop-blur-md"
        >
          <TiLocationArrow className="rotate-180" />
          浮光集
        </a>

        <div className="mt-8 grid gap-7 md:grid-cols-[0.9fr_1.1fr] md:items-end">
          <div>
            <p className="font-general text-xs uppercase tracking-[0.45em] text-[#b76e79]">
              {album.eyebrow}
            </p>
            <h1 className="mt-3 font-zentry text-5xl font-black uppercase leading-none md:text-7xl">
              {album.title}
            </h1>
            <p className="mt-4 max-w-lg text-base leading-relaxed text-[#5f4b52]">
              {album.description}
            </p>
          </div>

          <div className="relative overflow-hidden rounded-[2rem] border border-white/70 bg-white/45 p-3 shadow-[0_28px_90px_rgba(95,75,82,0.16)]">
            <img
              src={album.cover}
              alt={album.title}
              className="h-[22rem] w-full rounded-[1.45rem] object-cover md:h-[30rem]"
              fetchpriority="high"
            />
            <div className="absolute bottom-6 right-6 rounded-full border border-white/45 bg-white/75 px-4 py-2 font-general text-[10px] uppercase tracking-[0.28em] text-[#5f4b52] backdrop-blur-md">
              {album.images.length} Frames
            </div>
          </div>
        </div>
      </header>

      <section className="container mx-auto columns-1 gap-5 px-5 pb-24 md:columns-2 md:px-10 lg:columns-3">
        {album.images.map(({ src, alt }, index) => (
          <figure
            key={`${index}-${src}`}
            className="mb-5 break-inside-avoid overflow-hidden rounded-[1.6rem] border border-white/70 bg-white/55 p-2 shadow-[0_18px_58px_rgba(95,75,82,0.12)]"
          >
            <img
              src={src}
              alt={alt || `${album.title} ${index + 1}`}
              className="w-full rounded-[1.25rem] object-cover"
              loading={index < 3 ? "eager" : "lazy"}
            />
            <figcaption className="flex items-center justify-between px-3 py-3 font-general text-[10px] uppercase tracking-[0.24em] text-[#8b6f63]">
              <span>{album.title}</span>
              <span>{String(index + 1).padStart(2, "0")}</span>
            </figcaption>
          </figure>
        ))}
      </section>
    </div>
  );
};

export function mountView() {
  const host = document.querySelector("[data-album-view]");
  if (!host) return;
  const content = host.querySelector("[data-album-original]");
  const images = albumPictures(content, document.baseURI);
  const cover = host.dataset.cover || images[0]?.src || host.dataset.placeholder;
  const album = {
    title: host.dataset.title,
    description: host.dataset.description,
    eyebrow: host.dataset.eyebrow,
    tone: albumTones.get(host.dataset.tone) ?? albumTones.get("blue"),
    cover, images
  };
  const mount = document.createElement("div");
  host.prepend(mount);
  const root = createRoot(mount);
  root.render(<GalleryAlbumPage album={album} back={host.dataset.back} />);
  host.querySelector("[data-album-heading]").hidden = true;
  if (content.textContent.trim()) {
    const details = document.createElement("details");
    details.className = "album-notes";
    const summary = document.createElement("summary");
    summary.textContent = "相册正文";
    content.before(details);
    details.append(summary, content);
  } else {
    content.hidden = true;
  }
  countVisit(host.dataset);
  return () => root.unmount();
}
