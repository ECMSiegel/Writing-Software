// Reads word/styles.xml into a small table and answers questions about a style and its parents.
// Pure functions: nothing here changes how a file is imported until a later card calls them.

export type StyleInfo = {
  id: string;
  name: string;
  type: string;
  basedOn?: string;
  outline?: number; // outline level as Word writes it: 0 = level 1
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
  indentLeft?: number; // points
  indentRight?: number;
  firstLine?: number; // negative for a hanging indent
  before?: number;
  after?: number;
  line?: number; // multiple of single spacing
  numId?: string;
  ilvl?: number;
};

export type StyleTable = Map<string, StyleInfo>;

const MAX_CHAIN = 20;

function kids(el: Element): Element[] {
  const out: Element[] = [];
  for (const c of Array.from(el.childNodes)) if (c.nodeType === 1) out.push(c as Element);
  return out;
}
const child = (el: Element | null | undefined, name: string): Element | null =>
  el ? (kids(el).find((c) => c.localName === name) ?? null) : null;
const attr = (el: Element | null | undefined, name: string): string | null =>
  el ? (el.getAttribute(`w:${name}`) ?? el.getAttribute(name)) : null;
const num = (el: Element | null, name: string): number | undefined => {
  const v = attr(el, name);
  if (v === null || v === "") return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
};
// <w:b/> is on; w:val of 0, false or off turns it off.
function toggle(rPr: Element | null, name: string): boolean | undefined {
  const el = child(rPr, name);
  if (!el) return undefined;
  const v = attr(el, "val");
  if (name === "u") return v !== "none";
  return !(v === "0" || v === "false" || v === "off");
}

export function readStyles(xml: string): StyleTable {
  const table: StyleTable = new Map();
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const root = doc.documentElement ?? kids(doc as unknown as Element)[0];
  if (!root) return table;
  for (const s of kids(root)) {
    if (s.localName !== "style") continue;
    const id = attr(s, "styleId");
    if (!id) continue;
    const info: StyleInfo = { id, name: attr(child(s, "name"), "val") ?? id, type: attr(s, "type") ?? "paragraph" };
    const basedOn = attr(child(s, "basedOn"), "val");
    if (basedOn) info.basedOn = basedOn;
    const pPr = child(s, "pPr");
    const rPr = child(s, "rPr");
    const outline = num(child(pPr, "outlineLvl"), "val");
    if (outline !== undefined) info.outline = outline;
    for (const k of ["bold", "italic", "underline", "strike"] as const) {
      const tag = { bold: "b", italic: "i", underline: "u", strike: "strike" }[k];
      const v = toggle(rPr, tag);
      if (v !== undefined) info[k] = v;
    }
    const ind = child(pPr, "ind");
    const tw = (el: Element | null, ...names: string[]) => {
      for (const n of names) {
        const v = num(el, n);
        if (v !== undefined) return v / 20;
      }
      return undefined;
    };
    const left = tw(ind, "left", "start");
    if (left !== undefined) info.indentLeft = left;
    const right = tw(ind, "right", "end");
    if (right !== undefined) info.indentRight = right;
    const first = tw(ind, "firstLine");
    const hang = tw(ind, "hanging");
    if (hang !== undefined) info.firstLine = -hang;
    else if (first !== undefined) info.firstLine = first;
    const sp = child(pPr, "spacing");
    const before = tw(sp, "before");
    if (before !== undefined) info.before = before;
    const after = tw(sp, "after");
    if (after !== undefined) info.after = after;
    const lineRule = attr(sp, "lineRule");
    const line = num(sp, "line");
    if (line !== undefined && (lineRule === null || lineRule === "auto")) info.line = line / 240;
    const numPr = child(pPr, "numPr");
    const numId = attr(child(numPr, "numId"), "val");
    if (numId !== null) {
      info.numId = numId;
      info.ilvl = num(child(numPr, "ilvl"), "val") ?? 0;
    }
    table.set(id, info);
  }
  return table;
}

const isNormal = (s: StyleInfo) => s.id === "Normal" || s.name.toLowerCase() === "normal";

// The style first, then its parents, nearest first. "Normal" is left out; a loop stops after 20 steps.
function nearestFirst(table: StyleTable, id: string | undefined): StyleInfo[] {
  const out: StyleInfo[] = [];
  const seen = new Set<string>();
  let cur = id;
  while (cur && out.length < MAX_CHAIN && !seen.has(cur)) {
    seen.add(cur);
    const s = table.get(cur);
    if (!s) break;
    if (!isNormal(s)) out.push(s);
    cur = s.basedOn;
  }
  return out;
}

// Root-most parent first, the style itself last, so a later entry overrides an earlier one.
export function styleChain(table: StyleTable, id: string): StyleInfo[] {
  return nearestFirst(table, id).reverse();
}

const levelOfOutline = (v: number | undefined) => (v !== undefined && v >= 0 && v <= 5 ? v + 1 : undefined);

export function headingLevelOf(table: StyleTable, styleId: string | undefined, pPr?: Element | null): number | undefined {
  const direct = num(child(pPr, "outlineLvl"), "val");
  if (direct !== undefined) return levelOfOutline(direct);
  for (const s of nearestFirst(table, styleId)) {
    // "Table Heading 1" is this app's own style for a heading no contents lists; its outline level says body text.
    const m = /^(?:table )?heading\s*([1-6])$/i.exec(s.name) ?? /^heading\s*([1-6])$/i.exec(s.id);
    if (m) return Number(m[1]);
    if (s.name.toLowerCase() === "title") return 1;
    if (s.outline !== undefined) return levelOfOutline(s.outline);
  }
  return undefined;
}

export function runMarksOf(
  table: StyleTable,
  styleIds: string[],
): { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean } {
  const out: { bold?: boolean; italic?: boolean; underline?: boolean; strike?: boolean } = {};
  for (const id of styleIds) {
    const chain = styleChain(table, id);
    // Word's Hyperlink style underlines; a link imports plain, so no style in a chain that holds Hyperlink gives an underline
    // (only a w:u written on the run itself does).
    const linkChain = chain.some((s) => /^hyperlink$/i.test(s.name));
    for (const s of chain) {
      for (const k of ["bold", "italic", "underline", "strike"] as const) {
        if (k === "underline" && linkChain) continue;
        if (s[k] !== undefined) out[k] = s[k];
      }
    }
  }
  return out;
}

export function paragraphLookOf(
  table: StyleTable,
  styleId: string | undefined,
): { indentLeft?: number; indentRight?: number; firstLine?: number; before?: number; after?: number; line?: number } {
  const out: { indentLeft?: number; indentRight?: number; firstLine?: number; before?: number; after?: number; line?: number } = {};
  if (!styleId) return out;
  for (const s of styleChain(table, styleId)) {
    for (const k of ["indentLeft", "indentRight", "firstLine", "before", "after", "line"] as const) {
      if (s[k] !== undefined) out[k] = s[k];
    }
  }
  return out;
}

export function styleKind(table: StyleTable, styleId: string | undefined): "quote" | undefined {
  for (const s of nearestFirst(table, styleId)) {
    if (["quote", "block text", "block quotation"].includes(s.name.toLowerCase())) return "quote";
  }
  return undefined;
}

export function listOfStyle(table: StyleTable, styleId: string | undefined): { numId: string; ilvl: number } | undefined {
  for (const s of nearestFirst(table, styleId)) {
    if (s.numId !== undefined) return s.numId === "0" ? undefined : { numId: s.numId, ilvl: s.ilvl ?? 0 };
  }
  return undefined;
}
