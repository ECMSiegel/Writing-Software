import type { Project } from "../../model";

/** A quotation in the manuscript whose footnote cites a source that has a stored PDF (PLAN part PV, D10). */
export type FoundQuotation = {
  entryId: string;
  entryTitle: string;
  footnoteId: string;
  sourceId: string;
  assetId: string;
  holderName: string;
  text: string;
  kind: "inline" | "block";
  locator?: string;
  otherQuotesBefore: number;
};

type Node = { type?: string; text?: string; attrs?: { id?: unknown }; content?: Node[] };
type Textblock = { text: string; markers: { id: string; at: number }[] };

const CLOSERS: Record<string, string> = { "”": "“", "»": "«", '"': '"' };
const TRAILING_PUNCTUATION = /[.,;:?!]$/u;

const hasInline = (node: Node) => node.content?.some((child) => child.type === "text" || child.type === "footnoteReference" || child.type === "hardBreak") ?? false;

function plainText(node: Node): string {
  return node.type === "text" ? node.text ?? "" : node.type === "hardBreak" ? " " : (node.content ?? []).map(plainText).join("");
}

/** One textblock's inline nodes as a string, with the place of each footnote marker (a marker adds no characters). */
function flatten(node: Node): Textblock {
  const block: Textblock = { text: "", markers: [] };
  for (const child of node.content ?? []) {
    if (child.type === "footnoteReference") {
      if (typeof child.attrs?.id === "string") block.markers.push({ id: child.attrs.id, at: block.text.length });
    } else block.text += plainText(child);
  }
  return block;
}

/** Textblocks of a node in document order; a blockquote is one unit, so its inner blocks are collected whole. */
function collect(node: Node, out: { block: Textblock; quote: Textblock[] | null }[], quote: Textblock[] | null) {
  if (node.type === "blockquote" && quote === null) {
    const inner: Textblock[] = [];
    const found: { block: Textblock; quote: Textblock[] | null }[] = [];
    (node.content ?? []).forEach((child) => collect(child, found, inner));
    found.forEach((item) => out.push(item));
    return;
  }
  if (hasInline(node)) {
    const block = flatten(node);
    if (quote) quote.push(block);
    out.push({ block, quote });
    return;
  }
  (node.content ?? []).forEach((child) => collect(child, out, quote));
}

/** The quotation that ends the text, or null when the text does not end in a closing mark. */
function quotationBefore(before: string): { text: string; others: number } | null {
  let end = before.trimEnd();
  if (TRAILING_PUNCTUATION.test(end)) end = end.slice(0, -1).trimEnd();
  const closer = end.slice(-1);
  const opener = CLOSERS[closer];
  if (!opener) return null;
  const closeAt = end.length - 1;
  let openAt = -1;
  if (closer === '"') openAt = end.lastIndexOf('"', closeAt - 1);
  else {
    let depth = 1;
    for (let at = closeAt - 1; at >= 0 && depth > 0; at--) {
      if (end[at] === closer) depth++;
      else if (end[at] === opener && --depth === 0) openAt = at;
    }
  }
  if (openAt < 0) return null;
  const text = end.slice(openAt + 1, closeAt).trim();
  if (!text) return null;
  const prefix = end.slice(0, openAt);
  const count = (mark: string) => prefix.split(mark).length - 1;
  return { text, others: count("”") + count("»") + Math.floor(count('"') / 2) };
}

/**
 * Quotations of the manuscript sections (in `project.order`) whose footnote marker cites a source with a PDF.
 * `skipped` counts markers of such footnotes that have no quotation before them. Markers of other footnotes are ignored.
 */
export function findQuotations(project: Project): { quotations: FoundQuotation[]; skipped: number } {
  const research = project.research;
  const quotations: FoundQuotation[] = [];
  let skipped = 0;
  for (const id of project.order) {
    const entry = project.entries.find((candidate) => candidate.id === id && candidate.kind === "section");
    if (!entry) continue;
    const blocks: { block: Textblock; quote: Textblock[] | null }[] = [];
    collect(entry.content as Node, blocks, null);
    for (const { block, quote } of blocks) {
      for (const marker of block.markers) {
        const footnote = research?.footnotes.find((candidate) => candidate.id === marker.id);
        const source = footnote?.sourceId ? research?.sources.find((candidate) => candidate.id === footnote.sourceId) : undefined;
        if (!footnote || !source?.pdf) continue;
        const base = { entryId: entry.id, entryTitle: entry.title, footnoteId: footnote.id, sourceId: source.id, assetId: source.pdf.assetId, holderName: source.pdf.name, locator: footnote.locator };
        if (quote && quote[quote.length - 1] === block) {
          const text = quote.map((part) => part.text.trim()).filter(Boolean).join(" ");
          if (text) quotations.push({ ...base, text, kind: "block", otherQuotesBefore: 0 });
          else skipped++;
          continue;
        }
        const found = quotationBefore(block.text.slice(0, marker.at));
        if (found) quotations.push({ ...base, text: found.text, kind: "inline", otherQuotesBefore: found.others });
        else skipped++;
      }
    }
  }
  return { quotations, skipped };
}
