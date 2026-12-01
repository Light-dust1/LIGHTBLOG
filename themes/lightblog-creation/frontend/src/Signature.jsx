import { useEffect, useRef, useState } from "react";

import { getHeroWordmarkStyle } from "./heroWordmarkTheme";

import glyphs from "./signature-glyphs.json";

function layoutGlyphs(text) {
  let advance = 0;
  const paths = [];
  for (const char of text) {
    const glyph = glyphs[char];
    if (!glyph) return null;
    paths.push({ char, d: glyph.d, x: advance });
    advance += glyph.advance;
  }
  return paths.length ? { paths, width: advance + 91 } : null;
}

// Apple hello-style timing — give the feeling of ONE continuous pen stroke:
// - Each glyph draws over 0.6s (slow, deliberate calligraphy)
// - Next glyph starts when previous is only 40% done → heavy overlap
// - Total run for 8 glyphs ≈ 0.24 * 7 + 0.6 = 2.28s + 0.5s fill = ~2.8s elegant runtime
const GLYPH_DRAW_DURATION = 0.6;
const GLYPH_STAGGER = 0.24;

const getGlyphStyle = (index, length) => ({
  "--len": length || 1,
  "--dur": `${GLYPH_DRAW_DURATION}s`,
  "--delay": `${index * GLYPH_STAGGER}s`,
  strokeDasharray: length || 1,
  strokeDashoffset: length || 1,
  stroke: "url(#hero-wordmark-stroke-gradient)",
  fill: "url(#hero-wordmark-fill-gradient)",
});

const HeroWordmark = ({ index: heroIndex, text }) => {
  const layout = layoutGlyphs(text);
  const svgRef = useRef(null);
  const [pathLengths, setPathLengths] = useState([]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;

    setPathLengths([]);

    const lengths = [...svg.querySelectorAll(".hero-wordmark-glyph")].map(
      (path) => path.getTotalLength()
    );
    setPathLengths(lengths);
  }, [heroIndex, text]);

  if (!layout) return <div className="hero-wordmark hero-wordmark-fallback">{text}</div>;
  const isReady = pathLengths.length === layout.paths.length;
  const className = isReady
    ? "hero-wordmark hero-wordmark--ready"
    : "hero-wordmark";

  return (
    <div
      key={`hero-wordmark-${heroIndex}`}
      className={className}
      style={getHeroWordmarkStyle(heroIndex)}
      aria-label={text}
    >
      <svg
        ref={svgRef}
        className="hero-wordmark-svg"
        viewBox="0 0 537.81 319.28"
        role="img"
        aria-labelledby="hero-wordmark-title"
      >
        <title id="hero-wordmark-title">{text}</title>
        <defs>
          <linearGradient
            id="hero-wordmark-stroke-gradient"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="10%"
          >
            <stop offset="0%" stopColor="var(--hero-wordmark-stroke)" />
            <stop offset="52%" stopColor="var(--hero-wordmark-stroke-mid)" />
            <stop offset="100%" stopColor="var(--hero-wordmark-stroke-end)" />
          </linearGradient>
          <linearGradient
            id="hero-wordmark-fill-gradient"
            x1="0%"
            y1="0%"
            x2="100%"
            y2="12%"
          >
            <stop offset="0%" stopColor="var(--hero-wordmark-fill)" />
            <stop offset="58%" stopColor="var(--hero-wordmark-fill-mid)" />
            <stop offset="100%" stopColor="var(--hero-wordmark-fill-end)" />
          </linearGradient>
        </defs>
        <g transform={`translate(45.5 169.39) scale(${446.81 / (layout.width - 91)} 1)`}>
          {layout.paths.map((path, index) => (
            <path
              key={`${path.char}-${index}`}
              className="hero-wordmark-glyph hero-wordmark-stroke-path hero-wordmark-fill-after"
              transform={`translate(${path.x} 0)`}
              d={path.d}
              style={getGlyphStyle(index, pathLengths[index])}
            />
          ))}
        </g>
      </svg>
    </div>
  );
};

export default HeroWordmark;
