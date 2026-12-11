// Decides which font files reach the Typst engine and what family names the data may use.
import { customTypeface } from "../../editor/documentFont";
import { primaryFamily, sameFont } from "../../fonts/names";
import { defaultDocumentSettings } from "../../research/types";
import type { Block } from "../document";
import type { ExportProject } from "../document";
import type { ExportFontSource, ResolvedFont } from "../fontSource";
import { pdfTypefaceVerdict } from "../pdf/fonts";
import type { FontPlan } from "./types";

type Style = { bold: boolean; italic: boolean };
// Faces of one family are listed in this order: regular, bold, italic, bold italic.
const STYLES: Style[] = [
  { bold: false, italic: false },
  { bold: true, italic: false },
  { bold: false, italic: true },
  { bold: true, italic: true },
];

const KEYWORD_BODY: Record<string, string> = {
  serif: "Times New Roman",
  sans: "Arial",
  mono: "Courier New",
};

export async function planFonts(
  project: ExportProject,
  blocks: Block[],
  fontSource: ExportFontSource,
): Promise<{ plan: FontPlan; faces: Uint8Array[] }> {
  const setting = { ...defaultDocumentSettings, ...project.documentSettings }.font;
  const resolveSafe = async (family: string, s: Style): Promise<ResolvedFont | null> => {
    try {
      return (await fontSource.resolve(family, s.bold, s.italic)) ?? null;
    } catch {
      return null;
    }
  };
  // One lookup per family and style, however often it is asked.
  const cache = new Map<string, Promise<ResolvedFont | null>>();
  const lookup = (family: string, s: Style) => {
    const key = JSON.stringify([family.toLowerCase(), s.bold, s.italic]);
    let hit = cache.get(key);
    if (!hit) cache.set(key, (hit = resolveSafe(family, s)));
    return hit;
  };

  // Which styles of which family the runs ask for (same walk as the PDF export's loadFonts).
  const requested = new Map<string, { family: string; styles: Map<string, Style> }>();
  const ask = (family: string, s: Style) => {
    const k = family.toLowerCase();
    const entry = requested.get(k) ?? { family, styles: new Map() };
    // The regular face always comes along: it names the family for the other styles.
    entry.styles.set("false:false", STYLES[0]);
    entry.styles.set(`${s.bold}:${s.italic}`, s);
    requested.set(k, entry);
  };
  const collect = (block: Block, bold = false) => {
    for (const run of block.runs) {
      if (!run.fontFamily) continue;
      ask(primaryFamily(run.fontFamily), {
        bold: !!run.bold || bold || block.kind === "heading",
        italic: !!run.italic,
      });
    }
    block.table?.rows.forEach((row) =>
      row.forEach((cell) => cell.blocks.forEach((nested) => collect(nested, cell.header))),
    );
  };
  blocks.forEach((b) => collect(b));

  const chosen = customTypeface(setting);
  let body = KEYWORD_BODY[setting] ?? KEYWORD_BODY.serif;
  if (chosen) {
    const verdict = pdfTypefaceVerdict(chosen, await lookup(chosen, STYLES[0]));
    if (verdict.ok) {
      for (const s of STYLES) ask(chosen, s);
      body = chosen;
    }
  }

  // Resolve every wanted face; the regular face names the family, and faces with another name are dropped.
  type Entry = { name: string; faces: Uint8Array[] };
  const families = new Map<string, Entry | null>();
  const keys = [...requested.keys()].sort();
  for (const k of keys) {
    const { family, styles } = requested.get(k)!;
    const faces: { index: number; resolved: ResolvedFont }[] = [];
    for (const [i, s] of STYLES.entries()) {
      if (!styles.has(`${s.bold}:${s.italic}`)) continue;
      const resolved = await lookup(family, s);
      if (resolved && resolved.embedding !== "restricted") faces.push({ index: i, resolved });
    }
    const first = faces.find((f) => f.index === 0) ?? faces[0];
    if (!first) {
      families.set(k, null);
      continue;
    }
    const name = first.resolved.family;
    families.set(k, {
      name,
      faces: faces.filter((f) => sameFont(f.resolved.family, name)).map((f) => f.resolved.bytes),
    });
  }

  if (chosen) {
    const entry = families.get(chosen.toLowerCase());
    if (entry) body = entry.name;
  }
  const plan: FontPlan = {
    body,
    mono: KEYWORD_BODY.mono,
    runFamily(requestedFamily: string) {
      const entry = families.get(primaryFamily(requestedFamily).toLowerCase());
      return entry ? entry.name : null;
    },
  };
  return { plan, faces: keys.flatMap((k) => families.get(k)?.faces ?? []) };
}
