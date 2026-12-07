// Logo variants in "W units": the W is Futura Bold at size 1000 with its baseline-left at (0,0).
// usage: node gen2.js <outdir> <variants.js> <cols> <bigpx> [debug]
const fs = require("fs");
const [out, vfile, colsArg, bigArg, dbgArg] = process.argv.slice(2);
const NAVY = "#0a1a4a", WHITE = "#ffffff";
const tan = (d) => Math.tan((d * Math.PI) / 180);
function glyph(ch, g, extra) {
  const { x = 0, y = 0, size = 1000, lean = 0, rot = 0 } = g || {};
  return `<text transform="translate(${x} ${y}) rotate(${rot}) skewX(${-lean})" font-family="Futura" font-weight="700" font-size="${size}" ${extra}>${ch}</text>`;
}
function bounds(v) {
  const S = v.S, s = (S.size || 1000) / 1000, t = tan(S.lean || 0);
  const sMinX = S.x + s * (t ? Math.min(45 + 65 * t, 75 + 533 * t) : 45), sMaxX = S.x + s * Math.max(570 + 715 * t, 600 + 240 * t);
  const W = v.W || {}, wx = W.x || 0, wy = W.y || 0;
  return { x0: Math.min(wx, sMinX), x1: Math.max(wx + 1145, sMaxX), y0: Math.min(wy - 755, S.y - 775 * s), y1: Math.max(wy, S.y + 20 * s) };
}
function svg(v, px, debug) {
  const b = bounds(v), w = b.x1 - b.x0, h = b.y1 - b.y0;
  const k = Math.min((v.fitW || 640) / w, (v.fitH || 560) / h);
  const tx = 512 - k * (b.x0 + w / 2) + (v.dx || 0), ty = 512 - k * (b.y0 + h / 2) + (v.dy || 0);
  const gap = (v.gap || 8) / k;
  const fill = `fill="${WHITE}"`;
  const halo = `fill="${WHITE}" stroke="${NAVY}" stroke-width="${gap * 2}" paint-order="stroke" stroke-linejoin="miter" stroke-miterlimit="6"`;
  const W = (e) => glyph("W", v.W, e), S = (e) => glyph("S", v.S, e);
  const cid = "c" + v.id + px;
  const clipped = (inner) => `<mask id="${cid}" maskUnits="userSpaceOnUse" x="-3000" y="-3000" width="9000" height="9000"><polygon points="${v.clip}" fill="#fff"/></mask><g mask="url(#${cid})">${inner}</g>`;
  let body = "";
  if (v.mode === "S-behind") body = S(fill) + W(halo);
  else if (v.mode === "S-front") body = W(fill) + S(halo);
  else if (v.mode === "weave-S-top-front") body = S(fill) + W(halo) + clipped(S(halo));
  else if (v.mode === "weave-W-front-in-clip") body = W(fill) + S(halo) + clipped(W(halo));
  else if (v.mode === "none") body = W(fill) + S(fill);
  const dbg = debug && v.clip ? `<polygon points="${v.clip}" fill="none" stroke="#f0f" stroke-width="${3 / k}"/>` : "";
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 1024 1024"><rect width="1024" height="1024" rx="228" fill="${NAVY}"/><g transform="translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(5)})">${body}${dbg}</g></svg>`;
}
const variants = require(vfile), cols = +(colsArg || 3), big = +(bigArg || 400), debug = !!dbgArg;
let cells = "";
for (const v of variants) {
  fs.writeFileSync(`${out}/${v.id}.svg`, svg(v, 1024, false));
  cells += `<div class="cell"><div class="big">${svg(v, big, debug)}</div><div class="row"><span class="n">${v.id}</span>${svg(v, 96, false)}${svg(v, 48, false)}${svg(v, 24, false)}</div><div class="cap">${v.note || ""}</div></div>`;
}
fs.writeFileSync(`${out}/sheet.html`, `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:28px;background:#f2f2f2;font-family:Futura,sans-serif;color:#111}
.grid{display:grid;grid-template-columns:repeat(${cols},${big}px);gap:34px 40px}
.row{display:flex;align-items:flex-end;gap:14px;margin-top:10px}.n{font-size:26px;font-weight:700;width:60px}
.cap{font:13px/1.35 -apple-system,sans-serif;color:#444;margin-top:6px;max-width:${big}px;min-height:36px}
svg{display:block}</style><div class="grid">${cells}</div><svg width="0" height="0"><text>x</text></svg>`);
console.log(variants.length, "variants");
