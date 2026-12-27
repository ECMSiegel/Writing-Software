// The records of footnotes that came with a paste. Their markers are in the pasted text; the records are added in the
// same change as the text, and only for markers that are in the section afterwards (CONTRACTS K9.2).
import type { JSONContent } from "@tiptap/react";
import { DOMSerializer, Fragment, Slice, type DOMOutputSpec, type Node, type Schema } from "@tiptap/pm/model";
import { canonical } from "../carry/fingerprint";
import { collect } from "../derived/footnoteLocations";
import type { ProjectRider } from "../editor/projectRider";
import { emptyResearch, type Footnote, type ResearchData } from "./types";

/** What a mark's note is looked up in. */
type NotesOf = { id: string; research?: ResearchData };

export type PastedNote = { id: string; text: string };

export const markerIdsIn = (content: JSONContent): Set<string> => new Set(collect(content, []));

export function addPastedNotes(data: ResearchData | undefined, notes: PastedNote[]): ResearchData {
  const research = data ?? emptyResearch();
  const had = new Set(research.footnotes.map((note) => note.id));
  return { ...research, footnotes: [...research.footnotes, ...notes.filter((note) => !had.has(note.id))] };
}

export const notesRider = (entryId: string, notes: PastedNote[]): ProjectRider => ({
  label: "Paste",
  amend(p) {
    const here = markerIdsIn(p.entries.find((entry) => entry.id === entryId)?.content ?? {});
    const landed = notes.filter((note) => here.has(note.id));
    return landed.length ? { ...p, research: addPastedNotes(p.research, landed) } : p;
  },
});

/** A short number for a text, from which the text cannot be read (FNV-1a, 64 bits). */
function shortHash(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of new TextEncoder().encode(text)) hash = BigInt.asUintN(64, (hash ^ BigInt(byte)) * 0x100000001b3n);
  return hash.toString(16);
}

/** What a copied mark says of itself (`data-footnote-from`): a hash of its note and the source it cites, and its project. */
export function noteFrom({ id: projectId, research }: NotesOf, id: string): string {
  const { apaMove, ...note } = research?.footnotes.find((each) => each.id === id) ?? ({ id, text: "" } as Footnote);
  // Left out: what no note prints.
  const { pdf, snapshot, lookupNote, notInZotero, ...source } = research?.sources.find((each) => each.id === note.sourceId) ?? { id: "" };
  return `${shortHash(canonical([note, source]))} ${projectId}`;
}

/** How an editor writes what is copied, cut or dragged out of it: as ever, and each mark says where it comes from. */
export function copySerializer(schema: Schema, project: () => NotesOf | null | undefined): DOMSerializer {
  const { nodes, marks } = DOMSerializer.fromSchema(schema);
  return new DOMSerializer({
    ...nodes,
    footnoteReference(node) {
      const [tag, attrs] = nodes.footnoteReference(node) as unknown as [string, object];
      const here = project();
      return [tag, { ...attrs, ...(here && { "data-footnote-from": noteFrom(here, node.attrs.id) }) }] as DOMOutputSpec;
    },
  }, marks);
}

/**
 * Pasted html in which a mark of another project no longer has the id of a note here that says something else (a
 * duplicate keeps the ids of its notes): it then goes the way of a mark without a note. A mark that does not say where
 * it comes from is left as it is.
 */
export const withoutOthersNotes = (html: string, project: NotesOf): string =>
  // No "<" inside a tag, and only what a hash is made of: html made up to be slow would hold the page.
  html.replace(/<sup\b[^<>]*>/gi, (tag) => {
    const [, print, from] = /\bdata-footnote-from=["']([0-9a-f]+) ([^"']*)/i.exec(tag) ?? [];
    const id = /\bdata-footnote-id=["']([^"']*)/i.exec(tag)?.[1];
    if (!print || !id || from === project.id || noteFrom(project, id).startsWith(`${print} `)) return tag;
    return tag.replace(/\bdata-footnote-id=["']/i, "$&elsewhere:");
  });

/** Nothing but blank lines: no word, note, picture or line. */
export function isBlank(slice: Slice): boolean {
  let blank = true;
  slice.content.descendants((node) => {
    if (node.isText ? node.text!.trim() : node.isLeaf && node.type.name !== "hardBreak") blank = false;
  });
  return blank;
}

/**
 * What is pasted without the marks that have no note here, and how many those were: words copied in another project
 * carry their marks, not the notes, and a mark without its note keeps the project from being exported. Nothing at all
 * when only blanks are left, which would otherwise take the place of the selected words.
 */
export function withoutLostMarks(slice: Slice, data: ResearchData | undefined, coming: PastedNote[] = []): { slice: Slice; lost: number } {
  const here = new Set([...(data?.footnotes ?? []), ...coming].map((note) => note.id));
  const gone = new Set<string>();
  const keep = (content: Fragment): Fragment => {
    const nodes: Node[] = [];
    let changed = false;
    content.forEach((node) => {
      if (node.type.name === "footnoteReference" && !here.has(node.attrs.id)) {
        gone.add(node.attrs.id);
        changed = true;
        return;
      }
      const inner = keep(node.content);
      if (inner !== node.content) changed = true;
      nodes.push(inner === node.content ? node : node.copy(inner));
    });
    return changed ? Fragment.fromArray(nodes) : content;
  };
  const content = keep(slice.content);
  if (content === slice.content) return { slice, lost: 0 };
  const kept = new Slice(content, slice.openStart, slice.openEnd);
  return { slice: isBlank(kept) ? Slice.empty : kept, lost: gone.size };
}
