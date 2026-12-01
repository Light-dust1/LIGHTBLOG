import { getHeroWordmarkStyle } from "./heroWordmarkTheme";
import glyphs from "./signature-glyphs.json";

export default function Signature({ text, index }) {
  const letters = Array.from(text);
  if (!letters.length || !letters.every(c => glyphs[c])) return <span className="hero-signature">{text}</span>;
  let width = 0;
  const shapes = letters.map((c, order) => {
    const glyph = glyphs[c];
    const x = width;
    width += glyph.advance;
    return <path key={order} d={glyph.d} transform={`translate(${x} 0)`} pathLength="100"
      style={{"--delay":order * .24 + "s"}}/>;
  });
  return <div className="ink-signature" key={index} style={getHeroWordmarkStyle(index)}>
    <svg viewBox={`-50 -1303 ${width+100} 1756`} role="img" aria-label={text}>{shapes}</svg>
  </div>;
}
