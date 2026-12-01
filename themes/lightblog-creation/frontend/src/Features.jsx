import { useEffect, useRef, useState } from "react";

import { TiLocationArrow } from "react-icons/ti";
import LazyVideo from "./LazyVideo";
export const ExhibitTilt = ({ children, className = "" }) => {
  const [transformStyle, setTransformStyle] = useState("");
  const itemRef = useRef(null);

  const handleMouseMove = (event) => {
    if (!itemRef.current) return;

    const { left, top, width, height } =
      itemRef.current.getBoundingClientRect();
    const relativeX = (event.clientX - left) / width;
    const relativeY = (event.clientY - top) / height;
    const tiltX = (relativeY - 0.5) * 4;
    const tiltY = (relativeX - 0.5) * -4;

    setTransformStyle(
      `perspective(900px) rotateX(${tiltX}deg) rotateY(${tiltY}deg) translateY(-4px) scale3d(.985, .985, .985)`
    );
  };

  return (
    <div
      ref={itemRef}
      className={className}
      onMouseMove={handleMouseMove}
      onMouseLeave={() => setTransformStyle("")}
      style={{ transform: transformStyle }}
    >
      {children}
    </div>
  );
};

export const ExhibitCard = ({
  src,
  poster,
  index,
  title,
  description,
  linkUrl,
  linkText,
  videoPriority = false,
  visualOnly = false,
}) => {
  const [cursorPosition, setCursorPosition] = useState({ x: 0, y: 0 });
  const [hoverOpacity, setHoverOpacity] = useState(0);
  const hoverButtonRef = useRef(null);

  const handleMouseMove = (event) => {
    if (!hoverButtonRef.current) return;
    const rect = hoverButtonRef.current.getBoundingClientRect();

    setCursorPosition({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  if (visualOnly) {
    return (
      <div className="group relative size-full overflow-hidden">
        <LazyVideo poster={poster} src={src} priority={videoPriority} />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-tr from-black/20 via-transparent to-white/10" />
        {index && (
          <div className="pointer-events-none absolute left-5 top-5 rounded-full border border-white/20 bg-white/12 px-4 py-2 font-general text-[10px] uppercase tracking-[0.35em] text-blue-50/80 backdrop-blur-md">
            片段 {index}
          </div>
        )}
        {linkUrl && (
          <a
            href={linkUrl}
            aria-label={linkText}
            className="absolute inset-0 z-20 flex items-end justify-between gap-4 p-6 text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-[-6px] focus-visible:outline-pink-200 md:p-10"
          >
            <span className="min-w-0 text-3xl font-semibold drop-shadow-lg md:text-5xl">{title}</span>
            <span className="inline-flex shrink-0 items-center gap-2 border-b border-white/60 pb-2 text-xs font-semibold md:text-sm">
              {linkText}<TiLocationArrow aria-hidden="true" />
            </span>
          </a>
        )}
      </div>
    );
  }

  return (
    <div className="group relative size-full overflow-hidden">
      <div className="absolute inset-0 z-0">
        <LazyVideo poster={poster} src={src} priority={videoPriority} />
      </div>

      <div className="pointer-events-none absolute inset-0 z-10 bg-gradient-to-br from-black/20 via-black/5 to-[#160d14]/78" />
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 h-px bg-gradient-to-r from-transparent via-pink-100/60 to-transparent opacity-0 transition duration-500 group-hover:opacity-100" />
      <div className="pointer-events-none absolute -left-1/3 top-0 z-10 h-full w-1/3 skew-x-[-18deg] bg-white/12 blur-xl transition duration-700 group-hover:left-full" />

      <div className="absolute inset-0 z-20 flex flex-col justify-between p-4 text-blue-50 md:p-5">
        <div className="max-w-full rounded-2xl border border-white/15 bg-black/42 px-4 py-3 shadow-[0_18px_58px_rgba(0,0,0,0.25)] backdrop-blur-md">
          <p className="font-general text-[10px] uppercase tracking-[0.35em] text-pink-100/80">
            片段 {index}
          </p>
          <h1 className="bento-title mt-2 break-words text-2xl font-black leading-none text-[#ffe7ef] md:text-4xl">
            {title}
          </h1>
          {description && (
            <p className="features-bento-card-copy mt-3 break-words text-sm font-semibold leading-relaxed text-white/90 md:text-base">
              {description}
            </p>
          )}
        </div>

        {linkUrl && (
          <a
            className="w-fit"
            href={linkUrl}
            {...(String(linkUrl).startsWith("http")
              ? { target: "_blank", rel: "noopener noreferrer" }
              : {})}
          >
            <div
              ref={hoverButtonRef}
              onMouseMove={handleMouseMove}
              onMouseEnter={() => setHoverOpacity(1)}
              onMouseLeave={() => setHoverOpacity(0)}
              className="border-hsla relative flex w-fit cursor-pointer items-center gap-1 overflow-hidden rounded-full bg-[#ffe7ef] px-5 py-2 text-xs font-bold uppercase text-[#241322]"
            >
              <div
                className="pointer-events-none absolute -inset-px opacity-0 transition duration-300"
                style={{
                  opacity: hoverOpacity,
                  background: `radial-gradient(110px circle at ${cursorPosition.x}px ${cursorPosition.y}px, #ffffffcc, #ff9eb866)`,
                }}
              />
              <TiLocationArrow className="relative z-20" />
              <p className="relative z-20">{linkText}</p>
            </div>
          </a>
        )}
      </div>
    </div>
  );
};

const ArchiveBook = ({ open, onClose, items }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const activeItem = items[activeIndex];

  const shell = useRef(null);
  const closeAction = useRef(onClose);
  closeAction.current = onClose;
  useEffect(() => {
    if (!open) return;
    const node = shell.current;
    node.showModal();
    return () => node.close();
  }, [open]);
  if (!open) return null;
  const turnPage = direction => setActiveIndex(previous => (previous + direction + items.length) % items.length);

  return (
    <dialog ref={shell} aria-label="影像档案" className="motion-book fixed inset-0 z-[120] bg-[#120b10]/72 px-4 py-8 backdrop-blur-md md:px-10"
      onCancel={event => { event.preventDefault(); closeAction.current(); }}
      onKeyDown={event => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          turnPage(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}>
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="关闭影像档案"
        onClick={onClose}
      />

      <div className="relative z-10 mx-auto flex h-full max-w-6xl flex-col justify-center">
        <div className="mb-5 flex items-center justify-between text-blue-50">
          <p className="font-general text-xs uppercase tracking-[0.45em] text-pink-100/75">
            影像档案
          </p>
          <button
            type="button"
            className="rounded-full border border-white/20 bg-white/10 px-4 py-2 text-sm font-semibold text-blue-50 backdrop-blur-md"
            onClick={onClose}
          >
            关闭
          </button>
        </div>

        <div className="relative min-h-[76vh] overflow-hidden rounded-[2rem] border border-[#f6d8c8]/60 bg-[linear-gradient(120deg,#fff8ef,#ffe9df)] shadow-[0_34px_120px_rgba(0,0,0,0.38)]">
          <div className="absolute left-1/2 top-0 h-full w-px bg-gradient-to-b from-transparent via-[#d8bba9] to-transparent opacity-70" />
          <div className="absolute inset-6 rounded-[1.5rem] border border-[#f4d5c8]/70" />

          <div className="grid h-full min-h-[76vh] md:grid-cols-[1.7fr_0.42fr]">
            <div className="relative flex items-center justify-center overflow-hidden p-3 md:p-5 [perspective:1600px]">
              <div className="absolute inset-5 rounded-[1.5rem] bg-[#241322]/5" />
              <div className="relative h-[62vh] w-full max-w-6xl [transform-style:preserve-3d]">
                {items.map((item, itemIndex) => {
                  const offset = itemIndex - activeIndex;
                  const absoluteOffset = Math.abs(offset);
                  const isActive = offset === 0;
                  const visible = absoluteOffset <= 1;

                  return (
                    <button
                      key={item.index}
                      type="button"
                      className={`absolute left-1/2 top-[47%] aspect-video w-[100%] max-w-[980px] overflow-hidden rounded-[1.6rem] border bg-[#241322] text-left shadow-[0_26px_80px_rgba(0,0,0,0.28)] transition duration-700 [transform-style:preserve-3d] ${
                        visible ? "pointer-events-auto" : "pointer-events-none"
                      }`}
                      style={{
                        zIndex: 50 - absoluteOffset,
                        opacity: isActive ? 1 : visible ? 0.42 : 0,
                        borderColor: isActive
                          ? "#ff8fab"
                          : "rgba(255,255,255,0.28)",
                        transform: `translate(-50%, -50%) translateX(${offset * 152}px) translateY(${absoluteOffset * 18}px) rotateY(${offset * -24}deg) rotateZ(${offset * 1.6}deg) scale(${1 - absoluteOffset * 0.12})`,
                      }}
                      onClick={() => setActiveIndex(itemIndex)}
                    >
                      <LazyVideo src={item.src} poster={item.poster} priority={isActive} />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/78 via-black/10 to-white/10" />
                      <div className="absolute left-5 top-5 rounded-full border border-white/20 bg-white/14 px-4 py-2 font-general text-[10px] uppercase tracking-[0.32em] text-blue-50/85 backdrop-blur-md">
                        档案卡 {item.index}
                      </div>
                      <div className="absolute bottom-5 left-5 right-5 text-blue-50">
                        <p className="font-general text-[10px] uppercase tracking-[0.32em] text-pink-100/80">
                          {item.subtitle}
                        </p>
                        <h3 className="mt-2 text-4xl font-black leading-none md:text-6xl">
                          {item.title}
                        </h3>
                      </div>
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                className="absolute bottom-6 left-6 rounded-full border border-[#ead4bf] bg-white/75 px-5 py-2 text-sm font-bold text-[#241322] shadow-[0_12px_30px_rgba(0,0,0,0.12)]"
                onClick={() => turnPage(-1)}
              >
                上一页
              </button>
              <button
                type="button"
                className="absolute bottom-6 right-6 rounded-full border border-[#ead4bf] bg-white/75 px-5 py-2 text-sm font-bold text-[#241322] shadow-[0_12px_30px_rgba(0,0,0,0.12)]"
                onClick={() => turnPage(1)}
              >
                下一页
              </button>
            </div>

            <div className="relative flex flex-col justify-center border-t border-[#ead4bf] bg-white/46 p-5 md:border-l md:border-t-0 md:p-5">
              <p className="font-general text-[10px] uppercase tracking-[0.35em] text-[#b76e79]">
                当前片段
              </p>
              <h3 className="mt-4 text-4xl font-black leading-none text-[#241322] md:text-5xl">
                {activeItem.index}
              </h3>
              <h4 className="mt-4 text-2xl font-black leading-tight text-[#241322]">
                {activeItem.title}
              </h4>
              <p className="mt-2 text-sm uppercase tracking-[0.25em] text-[#8b6f63]">
                {activeItem.subtitle}
              </p>
              <p className="mt-5 max-w-xs text-sm leading-relaxed text-[#5f4b52]">
                {activeItem.note}
              </p>

              <div className="mt-7 flex flex-wrap gap-2">
                {items.map((item, itemIndex) => (
                  <button
                    key={item.index}
                    type="button"
                    className={`rounded-full border px-4 py-2 text-xs font-bold transition ${
                      itemIndex === activeIndex
                        ? "border-[#ff8fab] bg-[#ff8fab] text-white"
                        : "border-[#ead4bf] bg-white/70 text-[#241322]"
                    }`}
                    onClick={() => setActiveIndex(itemIndex)}
                  >
                    {item.index}
                  </button>
                ))}
              </div>

              {activeItem.linkUrl && (
                <a
                  href={activeItem.linkUrl}
                  className="mt-8 inline-flex w-fit items-center gap-2 rounded-full bg-[#241322] px-5 py-2 text-xs font-bold uppercase text-[#ffe7ef]"
                  {...(String(activeItem.linkUrl).startsWith("http")
                    ? { target: "_blank", rel: "noopener noreferrer" }
                    : {})}
                >
                  <TiLocationArrow />
                  {activeItem.linkText}
                </a>
              )}
            </div>
          </div>
        </div>
      </div>
    </dialog>
  );
};

const Features = ({ cards, gallery, stills, stillVideos }) => {
  const [archiveOpen, setArchiveOpen] = useState(false);
  const gridRows = cards.length === 3
    ? "h-[135vh] grid-rows-3" : "min-h-[135vh] auto-rows-[minmax(18rem,1fr)]";
  const cardPositions = ["row-span-1 md:row-span-2", "row-span-1 ms-32 md:ms-0"];
  const stillIndex = String(cards.length + 1).padStart(2, "0");
  const upcomingIndex = String(cards.length + 2).padStart(2, "0");
  const lastIndex = String(cards.length + 3).padStart(2, "0");
  const archiveItems = [
    ...cards,
    { index: stillIndex, title: "安静影像", subtitle: cards.length === 3 ? "片段四" : "片段 " + stillIndex,
      note: "一枚适合停下来多看一会儿的安静影像碎片。", src: stillVideos[0], poster: stills[0] },
    { index: upcomingIndex, title: "More coming soon.", subtitle: cards.length === 3 ? "Feature Five" : "Feature " + upcomingIndex,
      note: "More coming soon.", src: stillVideos[1], poster: stills[1] }
  ];

  return (
    <section className="bg-[linear-gradient(180deg,#fff8f1_0%,#ffeef5_46%,#f6fbff_100%)] pb-16 md:pb-52">
      <ArchiveBook items={archiveItems} open={archiveOpen} onClose={() => setArchiveOpen(false)} />

      <div className="container mx-auto px-3 md:px-10">
        <div className="flex flex-col gap-10 px-5 py-32 text-[#241322] md:flex-row md:items-center md:justify-between">
          <div className="md:max-w-xl">
            <p className="font-general text-xs uppercase tracking-[0.45em] text-[#b76e79]">
              A public corner of imagination
            </p>
            <p className="mt-5 text-lg leading-relaxed text-[#5f4b52]">
              <button type="button" onClick={() => setArchiveOpen(true)}>翻开影像档案 ↗</button>
            </p>
          </div>

          <a href={gallery} className="ai-plaza-card group" aria-label="进入浮光画廊">
            {/* outsized index — breaks the frame */}
            <span className="ai-plaza-card-numeral" aria-hidden="true">06</span>

            {/* one rule extending from outside the card */}
            <span className="ai-plaza-card-rule" aria-hidden="true" />

            <div className="ai-plaza-card-inner">
              <span className="ai-plaza-card-eyebrow">— Plaza</span>

              <h3 className="ai-plaza-card-title">
                浮光
                <em>画廊</em>
              </h3>

              <p className="ai-plaza-card-sub">
                收藏影像与日常。
              </p>
            </div>

            {/* asymmetric CTA pinned to bottom-right */}
            <span className="ai-plaza-card-cta" aria-hidden="true">
              <span>Enter</span>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round">
                <path d="M5 12h14" />
                <path d="M13 5l7 7-7 7" />
              </svg>
            </span>
          </a>
        </div>

        <ExhibitTilt className="border-hsla relative mb-7 h-96 w-full overflow-hidden rounded-[1.75rem] md:h-[65vh]">
          <ExhibitCard {...cards[0]} videoPriority />
        </ExhibitTilt>
        <div className={`features-bento-grid grid w-full grid-cols-2 gap-7 ${gridRows}`}>
          {cards.slice(1).map((item, index) =>
            <ExhibitTilt key={item.index} className={`bento-tilt_1 rounded-[1.75rem] md:col-span-1 ${cardPositions[index] || ""}`}>
              <ExhibitCard {...item} />
            </ExhibitTilt>
          )}
          <ExhibitTilt className="bento-tilt_1 rounded-[1.75rem] me-14 md:col-span-1 md:me-0">
            <ExhibitCard
              src={stillVideos[0]} poster={stills[0]}
              index={stillIndex}
              visualOnly
            />
          </ExhibitTilt>

          <ExhibitTilt className="bento-tilt_2 rounded-[1.75rem]">
            <div className="relative flex size-full flex-col justify-between overflow-hidden bg-[#ffe7ef] p-5 text-[#241322]">
              <div className="absolute -right-14 -top-14 size-40 rounded-full bg-white/55 blur-2xl" />
              <p className="font-general text-[10px] uppercase tracking-[0.35em] text-[#b76e79]">
                片段 {upcomingIndex}
              </p>
              <h1 className="bento-title max-w-72 text-3xl font-black leading-none md:text-5xl">
                M<b>o</b>re co<b>m</b>ing s<b>o</b>on.
              </h1>
              <TiLocationArrow className="m-5 scale-[5] self-end text-[#ff8fab]" />
            </div>
          </ExhibitTilt>

          <ExhibitTilt className="bento-tilt_2 rounded-[1.75rem]">
            <ExhibitCard
              src={stillVideos[1]} poster={stills[1]}
              index={lastIndex}
              visualOnly
            />
          </ExhibitTilt>
        </div>
      </div>
    </section>
  );
};

export default Features;
