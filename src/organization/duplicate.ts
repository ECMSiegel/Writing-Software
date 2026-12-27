import { projectAssetRefs } from "../assets/refs";
import type { PendingAsset } from "../assets/types";
import type { PendingPdf } from "../assets/pdf";
import { mapReferences } from "../carry/idmap";
import type { JSONContent } from "@tiptap/react";
import type { Entry, Project } from "../model";
import type { Footnote } from "../research/types";

/**
 * A copy of `content` whose footnote marks have new ids, and the records for them. One id in two places would be one
 * note: numbered once, and cited as it stands in only one of them. A mark without a record keeps its id.
 */
export function withOwnNotes(content: JSONContent, footnotes: Footnote[]): { content: JSONContent; notes: Footnote[] } {
  const copy = structuredClone(content);
  const marks: JSONContent[] = [];
  const collect = (node: JSONContent) => {
    if (node.type === "footnoteReference" && typeof node.attrs?.id === "string") marks.push(node);
    node.content?.forEach(collect);
  };
  collect(copy);
  const used = new Set(marks.map((node) => node.attrs!.id));
  const originals = footnotes.filter((note) => used.has(note.id));
  const ids = new Map(originals.map((note) => [note.id, crypto.randomUUID()]));
  for (const node of marks) node.attrs!.id = ids.get(node.attrs!.id) ?? node.attrs!.id;
  return { content: copy, notes: originals.map((note) => ({ ...structuredClone(note), id: ids.get(note.id)! })) };
}

/** Duplicate one section or fragment in place, preserving its group and remapping owned notes. */
export function duplicateEntry(project: Project, entryId: string): Project {
  const original = project.entries.find((entry) => entry.id === entryId);
  if (!original) throw new Error("Entry to duplicate was not found.");

  const { content, notes: newNotes } = withOwnNotes(original.content, project.research?.footnotes ?? []);
  const copy: Entry = {
    ...structuredClone(original),
    id: crypto.randomUUID(),
    title: `${original.title} copy`,
    content,
    updatedAt: new Date().toISOString(),
    uses: [],
  };

  const annotations = project.annotations ?? [];
  const copiedAnnotations = annotations
    .filter((annotation) => annotation.entryId === original.id)
    .map((annotation) => ({
      ...structuredClone(annotation),
      id: crypto.randomUUID(),
      entryId: copy.id,
    }));
  // Only sections belong in `order`; a fragment's place is its position in `entries`.
  const at = project.order.indexOf(original.id);
  const order =
    original.kind === "fragment"
      ? project.order
      : at < 0
        ? [...project.order, copy.id]
        : [
            ...project.order.slice(0, at + 1),
            copy.id,
            ...project.order.slice(at + 1),
          ];
  const entryAt = project.entries.indexOf(original);
  const research = project.research
    ? {
        ...structuredClone(project.research),
        footnotes: [...project.research.footnotes, ...newNotes],
      }
    : undefined;

  return {
    ...project,
    revision: project.revision + 1,
    updatedAt: new Date().toISOString(),
    order,
    entries: [
      ...project.entries.slice(0, entryAt + 1),
      copy,
      ...project.entries.slice(entryAt + 1),
    ],
    ...(research ? { research } : {}),
    ...(copiedAnnotations.length
      ? { annotations: [...annotations, ...copiedAnnotations] }
      : {}),
  };
}

/**
 * `project` as `newProjectId`, its entry ids renewed through `ids`; an id not in `ids` (a deleted section) is left
 * as it is. Which fields hold references is `mapReferences`' to say: a new one belongs there. Header ids
 * (Entry.group), footnote ids, annotation ids, content and every other field, unknown ones included, are copied
 * unchanged (a second comment under one id gets its own). A fragment's use moves to the new project when it names
 * this project or one of its entries. Never changes its argument.
 */
export function renewWith(project: Project, ids: ReadonlyMap<string, string>, newProjectId: string): Project {
  const copy = mapReferences(project, (id) => ids.get(id) ?? id, newProjectId);
  copy.id = newProjectId;
  // A comment is found by its id alone, so a file with two of one id would have them edited and deleted as one.
  const comments = new Set<string>();
  for (const annotation of copy.annotations ?? []) {
    if (comments.has(annotation.id)) annotation.id = crypto.randomUUID();
    comments.add(annotation.id);
  }
  return copy;
}

/** A deep copy of `project` under `newProjectId` in which every entry (section and fragment) has a new id. */
export function renewEntryIds(project: Project, newProjectId: string): Project {
  const ids = new Map(project.entries.map((entry) => [entry.id, crypto.randomUUID()] as const));
  return renewWith(project, ids, newProjectId);
}

/** The project an imported archive becomes: new project and entry ids, "(recovered)" title, revision 1. */
export function recoveredProject(archived: Project): Project {
  return {
    ...renewEntryIds(archived, crypto.randomUUID()),
    revision: 1,
    title: archived.title + " (recovered)",
    updatedAt: new Date().toISOString(),
  };
}

/** Give a full project copy its own identity while keeping its content and staged assets. */
export function duplicateProject(
  project: Project,
  assets: PendingAsset[],
): { project: Project; assets: PendingAsset[] } {
  const timestamp = new Date().toISOString();
  // A duplicate begins its own line: elsewhere it is not taken for the original.
  const copy = renewEntryIds(project, crypto.randomUUID());
  delete copy.originId;
  return {
    project: {
      ...copy,
      title: `${project.title} copy`,
      createdAt: timestamp,
      updatedAt: timestamp,
      revision: 1,
    },
    assets,
  };
}

/** The browser store and the native store each say this when a PDF or page copy is not in the project's store. */
const NOT_STORED_MESSAGES = [
  "This PDF is not stored in this project.",
  "This image is not stored in the project.",
  "This source page copy is not stored in the project.",
];

/** True only for a genuine "not stored" error; any other read failure must stop the copy. */
export function isNotStored(error: unknown): boolean {
  const text = error instanceof Error ? error.message : String(error);
  return NOT_STORED_MESSAGES.includes(text);
}

/**
 * Duplicate a project and write the attachments stored outside its JSON in the same create step,
 * so the copy exists whole or not at all. A PDF missing from the original's own store is skipped
 * (the copy keeps the reference as the original has it) and named in `missing`.
 */
export async function duplicateProjectWithAssets(
  project: Project,
  assets: PendingAsset[],
  api: {
    readPdf: (projectId: string, id: string) => Promise<PendingPdf>;
    readPageCopy: (
      projectId: string,
      sourceId: string,
      id: string,
    ) => Promise<PendingAsset>;
    createProjectWithAssets: (
      project: Project,
      assets: (PendingAsset | PendingPdf)[],
    ) => Promise<void>;
  },
): Promise<{ project: Project; missing: string[] }> {
  const copy = duplicateProject(project, assets);
  const sources = project.research?.sources ?? [];
  const pdfNames = projectAssetRefs(project).pdfs;

  const missing: string[] = [];
  const pdfs = (
    await Promise.all(
      [...pdfNames].map(([id, name]) =>
        api.readPdf(project.id, id).catch((error: unknown) => {
          if (!isNotStored(error)) throw error;
          missing.push(name);
          return null;
        }),
      ),
    )
  ).flatMap((pdf) => (pdf ? [pdf] : []));
  const pageCopies = (
    await Promise.all(
      sources.flatMap((source) =>
        source.snapshot?.assetId
          ? [
              api
                .readPageCopy(project.id, source.id, source.snapshot.assetId)
                .catch((error: unknown) => {
                  if (!isNotStored(error)) throw error;
                  missing.push(source.title);
                  return null;
                }),
            ]
          : [],
      ),
    )
  ).flatMap((copy) => (copy ? [copy] : []));

  await api.createProjectWithAssets(copy.project, [
    ...copy.assets,
    ...pageCopies,
    ...pdfs,
  ]);
  return { project: copy.project, missing };
}
