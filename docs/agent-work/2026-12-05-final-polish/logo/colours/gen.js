// Colour options and top-left logo mock-ups for the locked mark (logo/mark.svg).
// usage (from the project folder): node gen.js <outdir>
const fs = require("fs"), path = require("path");
const out = process.argv[2];
const FP = process.cwd() + "/docs/agent-work/2026-12-05-final-polish/logo";
const mark = fs.readFileSync(FP + "/mark.svg", "utf8");
const g = mark.match(/<g transform="([^"]+)">/)[1];
const paths = [...mark.matchAll(/<path transform="([^"]+)" fill="[^"]+" d="([^"]+)"\/>/g)].map((m) => ({ t: m[1], d: m[2] }));
if (paths.length !== 2) throw new Error("expected W and S");
const today = fs.readFileSync(process.cwd() + "/app-icon.svg", "utf8").replace(/width="1024" height="1024"/, "");
// tile: "dock" = same tile as today's icon (64 margin, 896 wide, radius 176); "full" = edge to edge; "none" = letters only
function svg({ bg, w, s, size, tile = "dock" }) {
  const letters = `<g transform="${g}"><path transform="${paths[0].t}" fill="${w}" d="${paths[0].d}"/><path transform="${paths[1].t}" fill="${s}" d="${paths[1].d}"/></g>`;
  let body;
  if (tile === "dock") body = `<rect x="64" y="64" width="896" height="896" rx="176" fill="${bg}"/><g transform="translate(64 64) scale(0.875)">${letters}</g>`;
  else if (tile === "full") body = `<rect width="1024" height="1024" rx="228" fill="${bg}"/>${letters}`;
  else return `<svg xmlns="http://www.w3.org/2000/svg" height="${size}" viewBox="180 250 670 520">${letters}</svg>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 1024 1024">${body}</svg>`;
}
const NAVY = "#0a1a4a", INK = "#171719", BLUE = "#0069d9", SKY = "#64a8ff", W = "#ffffff";
const SETS = [
  { id: "A", name: "Navy, white letters", note: "your reference", bg: NAVY, w: W, s: W },
  { id: "B", name: "White, navy letters", note: "the reverse", bg: W, w: NAVY, s: NAVY },
  { id: "C", name: "Near-black, white letters", note: "the app's own ink colour", bg: INK, w: W, s: W },
  { id: "D", name: "White, black W, blue S", note: "today's icon colours", bg: W, w: INK, s: BLUE },
  { id: "E", name: "App blue, white letters", note: "the app's button blue", bg: BLUE, w: W, s: W },
  { id: "F", name: "Navy, white W, light-blue S", note: "two-tone on navy", bg: NAVY, w: W, s: SKY },
  { id: "G", name: "Near-black, white W, light-blue S", note: "two-tone on black", bg: INK, w: W, s: SKY },
];
const todaySvg = (size) => today.replace("<svg ", `<svg width="${size}" height="${size}" `);
const css = `body{margin:0;font-family:Futura,sans-serif;color:#222}`;
// 1. large sheet
let h = `<!doctype html><style>${css}body{background:#e9e9ec;padding:28px}.g{display:grid;grid-template-columns:repeat(4,330px);gap:26px 22px}.n{font-weight:700;font-size:22px}.d{font:13px -apple-system,sans-serif;color:#444;margin-top:2px}</style><div class="g">`;
h += `<div>${todaySvg(330)}<div class="n">Today</div><div class="d">Personal Word: black P, blue W, on white</div></div>`;
for (const c of SETS) h += `<div>${svg({ ...c, size: 330 })}<div class="n">${c.id}</div><div class="d">${c.name} -- ${c.note}<br>${c.bg} / ${c.w}${c.s !== c.w ? " / " + c.s : ""}</div></div>`;
h += `</div><svg width="0" height="0"><text>x</text></svg>`;
fs.writeFileSync(out + "/large.html", h);
// 2. dock strips
const strip = (dark) => {
  const wall = dark ? "linear-gradient(160deg,#1b2233,#2a2030 60%,#141418)" : "linear-gradient(160deg,#cfd9e8,#e8e2ec 60%,#f3f1ee)";
  const bar = dark ? "rgba(40,40,46,.72)" : "rgba(246,246,248,.62)";
  const edge = dark ? "rgba(255,255,255,.14)" : "rgba(255,255,255,.7)";
  const lab = dark ? "#e8e8ee" : "#222";
  const row = (size, pad, gap, r) => `<div style="display:inline-flex;gap:${gap}px;padding:${pad}px;background:${bar};border:1px solid ${edge};border-radius:${r}px;backdrop-filter:blur(20px)">${todaySvg(size)}${SETS.map((c) => svg({ ...c, size })).join("")}</div>`;
  const labels = (size, gap, pad) => `<div style="display:flex;gap:${gap}px;padding:0 ${pad + 1}px;color:${lab};font-size:15px;font-weight:700">${["Today", ...SETS.map((c) => c.id)].map((t) => `<div style="width:${size}px;text-align:center">${t}</div>`).join("")}</div>`;
  return `<div style="background:${wall};padding:34px 40px 30px"><div style="color:${lab};font-weight:700;font-size:18px;margin-bottom:14px">${dark ? "Dark" : "Light"} desktop</div>${labels(128, 10, 12)}<div style="margin-top:8px">${row(128, 12, 10, 34)}</div><div style="margin-top:22px">${row(64, 7, 6, 20)}</div><div style="margin-top:18px">${row(32, 4, 4, 11)}</div></div>`;
};
fs.writeFileSync(out + "/dock.html", `<!doctype html><style>${css}</style><div style="width:1210px">${strip(false)}${strip(true)}</div><svg width="0" height="0"><text>x</text></svg>`);
// 3. top-left logo on the Projects page (real demo screenshots from docs/evidence/readme/gallery as the backdrop)
const shot = (n) => "file://" + process.cwd() + "/docs/evidence/readme/gallery/13-projects-outline-" + n + ".png";
const panel = (scheme, label, inner, calibrate) => {
  const paper = scheme === "dark" ? "#202023" : "#ffffff", text = scheme === "dark" ? "#ededf0" : "#242428";
  return `<div style="position:relative;width:900px;height:250px;overflow:hidden;border:1px solid #999"><img src="${shot(scheme)}" style="width:1440px;display:block">${calibrate ? "" : `<div style="position:absolute;left:300px;top:60px;width:520px;height:56px;background:${paper}"></div>`}<div style="position:absolute;left:320px;top:${calibrate ? 76 + 60 : 76}px;display:flex;align-items:center;gap:8px;font-family:Futura,sans-serif;font-size:19px;font-weight:600;letter-spacing:-0.3px;color:${calibrate ? "#e0338a" : text}">${inner(text, paper)}</div><div style="position:absolute;right:8px;top:36px;font:700 13px -apple-system,sans-serif;background:#ffd84d;color:#111;padding:2px 7px">${label}</div></div>`;
};
const versions = [
  ["1 -- words alone", () => `Writing Software`],
  ["2 -- small icon, then words", (t, p) => `${svg({ bg: NAVY, w: W, s: W, size: 24, tile: "full" })}Writing Software`],
  ["3 -- letters only, in the text colour, then words", (t) => `${svg({ w: t, s: t, size: 19, tile: "none" })}Writing Software`],
  ["4 -- letters only, no words", (t) => `${svg({ w: t, s: t, size: 24, tile: "none" })}`],
];
let t = `<!doctype html><style>${css}body{background:#e9e9ec;padding:16px}.g{display:grid;grid-template-columns:repeat(2,902px);gap:12px}</style><div class="g">`;
if (process.argv[3] === "calibrate") t += panel("light", "calibration", () => "Personal Word", true) + panel("dark", "calibration", () => "Personal Word", true);
else for (const [label, fn] of versions) t += panel("light", label, fn) + panel("dark", label, fn);
t += `</div><svg width="0" height="0"><text>x</text></svg>`;
fs.writeFileSync(out + "/topleft.html", t);
// single files
for (const c of SETS) fs.writeFileSync(out + `/icon-${c.id}.svg`, svg({ ...c, size: 1024 }));
console.log("written", SETS.length, "sets");
