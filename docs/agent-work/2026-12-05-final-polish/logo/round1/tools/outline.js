// usage: node outline.js <in.svg with Futura <text>> <out.svg with plain paths>
const fs = require("fs");
const fk = require(process.cwd() + "/node_modules/@pdf-lib/fontkit");
const fontkit = fk.default || fk;
const [inp, out] = process.argv.slice(2);
const col = fontkit.create(fs.readFileSync("/System/Library/Fonts/Supplemental/Futura.ttc"));
const faces = col.fonts || [col];
console.log(faces.map((f) => f.postscriptName).join(", "));
const font = faces.find((f) => f.postscriptName === "Futura-Bold");
if (!font) throw new Error("Futura-Bold not found");
let svg = fs.readFileSync(inp, "utf8"), n = 0;
svg = svg.replace(/<text transform="([^"]*)" font-family="Futura" font-weight="700" font-size="([\d.]+)" ([^>]*)>(.)<\/text>/g, (m, tr, size, rest, ch) => {
  const g = font.glyphForCodePoint(ch.codePointAt(0));
  const s = +size / font.unitsPerEm; n++;
  return `<path transform="${tr} scale(${s} ${-s})" ${rest.trim()} d="${g.path.toSVG()}"/>`;
});
if (!n || /<text/.test(svg)) throw new Error("text left over: " + n);
fs.writeFileSync(out, svg);
console.log("glyphs outlined:", n, "upm", font.unitsPerEm, "bytes", svg.length);
