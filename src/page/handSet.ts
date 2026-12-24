// The words and paragraphs that were given a look of their own, and "Make them match", which takes it off them.
// Only body paragraphs of manuscript sections are looked at: a heading, a list, a table, code and a paragraph with a
// style of its own (a screenplay's) look as they do on purpose.
import type { Mark, Node as ProseMirrorNode } from "@tiptap/pm/model";
import type { AppContext } from "../actions/context";
import { readEntryDocument } from "../editor/commentAnchors";
import { documentFontStack } from "../editor/documentFont";
import { points } from "../export/document/inline";
import { sameFont } from "../fonts/names";
import type { Entry, Project } from "../model";
import type { DocumentSettings } from "../research/types";
import { paragraphsOf } from "../setup/rows";
import { rebuildStamps } from "../undo/patch";

export type HandSetKind = "font" | "size" | "spacing" | "indent";
const KINDS: HandSetKind[] = ["font", "size", "spacing", "indent"];
export type HandSetSummary = { total: number; sections: { entryId: string; title: string; kinds: HandSetKind[] }[] };

const SKIPPED = ["heading", "bulletList", "orderedList", "table", "codeBlock"];
const keepsItsLook = (node: ProseMirrorNode) => SKIPPED.includes(node.type.name) || !!node.attrs.paragraphStyle;

/**
 * The paragraph's own spacing and indent. Those of a block quote are the quote's (single, flush), not the document's. A
 * zero indent on a centred or right-aligned line is what keeps it there, as in the export.
 */
function ownLook({ attrs }: ProseMirrorNode, quoted: boolean): { spacing: string | null; indent: string | null } {
  const placed = (attrs.textAlign === "center" || attrs.textAlign === "right") && points(attrs.firstLineIndent) === 0;
  return { spacing: quoted ? null : attrs.lineHeight, indent: quoted || placed ? null : attrs.firstLineIndent };
}

/** What a section holds of its own, whatever the document's look is. */
type Found = { fonts: string[]; sizes: number[]; spacings: number[]; indents: number[] };
const foundIn = new WeakMap<Entry["content"], Found>();

function scan(entry: Entry): Found {
  let found = foundIn.get(entry.content);
  if (found) return found;
  const own: Found = (found = { fonts: [], sizes: [], spacings: [], indents: [] });
  const doc = readEntryDocument(entry);
  doc?.descendants((node, _pos, parent) => {
    if (keepsItsLook(node)) return false;
    if (node.type.name !== "paragraph") return true;
    const { spacing, indent } = ownLook(node, parent?.type.name === "blockquote");
    if (spacing !== null) own.spacings.push(parseFloat(spacing));
    if (indent !== null) own.indents.push(points(indent) ?? NaN);
    node.forEach((child) => {
      const format = child.marks.find((mark) => mark.type.name === "textFormat")?.attrs;
      if (format?.fontFamily) own.fonts.push(format.fontFamily);
      // A size no rule can read ("medium") is one of its own too.
      if (format?.fontSize) own.sizes.push(points(format.fontSize) ?? NaN);
    });
    return false;
  });
  foundIn.set(entry.content, found);
  return found;
}

export function handSetSummary(project: Project, look: DocumentSettings): HandSetSummary {
  const face = documentFontStack(look.font);
  const indent = paragraphsOf(look) === "indent" ? 36 : 0;
  const sections = project.entries.flatMap((entry) => {
    if (entry.kind !== "section") return [];
    const found = scan(entry);
    const differs: Record<HandSetKind, boolean> = {
      font: found.fonts.some((font) => !sameFont(font, face)),
      size: found.sizes.some((size) => size !== look.fontSize),
      spacing: found.spacings.some((spacing) => spacing !== look.lineSpacing),
      indent: found.indents.some((own) => own !== indent),
    };
    const kinds = KINDS.filter((kind) => differs[kind]);
    return kinds.length ? [{ entryId: entry.id, title: entry.title, kinds }] : [];
  });
  return { total: sections.length, sections };
}

/** Every kind that some section keeps. */
export const handSetKinds = ({ sections }: HandSetSummary): HandSetKind[] =>
  KINDS.filter((kind) => sections.some((section) => section.kinds.includes(kind)));

const WORDS: Record<HandSetKind, string> = { font: "typeface", size: "size", spacing: "line spacing", indent: "indent" };

export function handSetSentence(summary: HandSetSummary): string {
  const words = handSetKinds(summary).map((kind) => WORDS[kind]);
  const list = words.length > 1 ? `${words.slice(0, -1).join(", ")} and ${words.at(-1)}` : words[0];
  const title = summary.sections[0]?.title.trim();
  return summary.total === 1 ? `${title ? `“${title}”` : "1 section"} keeps its own ${list}.` : `${summary.total} sections keep their own ${list}.`;
}

/** The section without its own look of these kinds; null when it has none to lose. No position moves. */
function matched(entry: Entry, kinds: HandSetKind[]): Entry["content"] | null {
  const [font, size, spacing, indent] = KINDS.map((kind) => kinds.includes(kind));
  let changed = false;
  const bare = (mark: Mark): Mark[] => {
    if (mark.type.name !== "textFormat" || !((font && mark.attrs.fontFamily) || (size && mark.attrs.fontSize))) return [mark];
    changed = true;
    const attrs = { ...mark.attrs, ...(font && { fontFamily: null }), ...(size && { fontSize: null }) };
    return Object.values(attrs).some((value) => value !== null) ? [mark.type.create(attrs)] : [];
  };
  // Built anew in one pass: a step for each run would take seconds in a long imported section.
  const follow = (node: ProseMirrorNode, quoted: boolean): ProseMirrorNode => {
    if (node.isLeaf || keepsItsLook(node)) return node;
    const paragraph = node.type.name === "paragraph";
    const own = ownLook(node, quoted);
    const attrs = { ...node.attrs };
    if (paragraph && spacing && own.spacing !== null) { attrs.lineHeight = null; changed = true; }
    if (paragraph && indent && own.indent !== null) { attrs.firstLineIndent = null; changed = true; }
    const inside: ProseMirrorNode[] = [];
    node.forEach((child) => inside.push(paragraph ? child.mark(child.marks.flatMap(bare)) : follow(child, node.type.name === "blockquote")));
    return node.type.create(attrs, inside);
  };
  const doc = readEntryDocument(entry);
  const next = doc && follow(doc, false);
  return changed ? next!.toJSON() : null;
}

/** Every manuscript section made to follow the document in these kinds; the same project when none has to change. */
export function matchDocument(project: Project, kinds: HandSetKind[]): Project {
  let changed = false;
  const entries = project.entries.map((entry) => {
    const content = entry.kind === "section" ? matched(entry, kinds) : null;
    if (!content) return entry;
    changed = true;
    return { ...entry, content };
  });
  return changed ? { ...project, entries } : project;
}

const COPY_NAME = "Before making sections match the document";

/** Keeps a copy first, then changes every section in one step, only if the project is still as it was at the press. */
export async function makeThemMatch({ snapshot, mutate, current, kinds }: {
  snapshot: AppContext["snapshot"];
  mutate: AppContext["mutate"];
  current: () => Project | null;
  kinds: HandSetKind[];
}): Promise<"done" | "not-saved" | "nothing" | "changed"> {
  const at = current();
  try {
    await snapshot(COPY_NAME, { quiet: true });
  } catch {
    return "not-saved";
  }
  const now = current();
  if (!at || !now || now.id !== at.id || now.revision !== at.revision) return "changed";
  const next = matchDocument(now, kinds);
  if (next === now) return "nothing";
  // `rebuildStamps` carries each comment, and what is remembered of it, over the changed words; `restore` keeps the
  // usual pass from letting them go again.
  mutate((p) => rebuildStamps(p, next), { label: "Make sections match the document", undo: true, keepEditors: true, restore: true });
  return "done";
}
