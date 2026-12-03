import type { PendingAsset } from "../assets/types";
import type { PendingPdf } from "../assets/pdf";
import type { JSONContent } from "@tiptap/react";
import type { Entry, Project } from "../model";

/** Duplicate one section or fragment in place, preserving its group and remapping owned notes. */
export function duplicateEntry(project: Project, entryId: string): Project {
  const original = project.entries.find((entry) => entry.id === entryId);
  if (!original) throw new Error("Entry to duplicate was not found.");

  const copy: Entry = {
    ...structuredClone(original),
    id: crypto.randomUUID(),
    title: `${original.title} copy`,
    updatedAt: new Date().toISOString(),
    uses: [],
  };
  const footnoteIds = new Set<string>();
  const collect = (node: JSONContent) => {
    if (node.type === "footnoteReference" && typeof node.attrs?.id === "string")
      footnoteIds.add(node.attrs.id);
    node.content?.forEach(collect);
  };
  collect(copy.content);
  const referencedNotes = (project.research?.footnotes ?? []).filter((note) =>
    footnoteIds.has(note.id),
  );
  const footnotes = new Map(
    referencedNotes.map((note) => [note.id, crypto.randomUUID()]),
  );
  const remap = (node: JSONContent) => {
    if (
      node.type === "footnoteReference" &&
      typeof node.attrs?.id === "string"
    ) {
      const id = footnotes.get(node.attrs.id);
      if (id) node.attrs.id = id;
    }
    node.content?.forEach(remap);
  };
  remap(copy.content);
  const newNotes = referencedNotes.map((note) => ({
    ...structuredClone(note),
    id: footnotes.get(note.id)!,
  }));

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
 * A deep copy of `project` under `newProjectId` in which every entry (section and fragment)
 * has a new id, and every reference to an old entry id is rewritten: order, annotation
 * entryId, fragment origin.sectionId, fragment uses (projectId and sectionId together, only when
 * the section is in this project) and documentSettings.frontMatterEnd. An id that names no entry
 * here (a deleted section) is left as it is. Header ids (Entry.group), footnote ids, annotation
 * ids, content and every other field, unknown ones included, are copied unchanged. Never changes
 * its argument. A new field that stores an entry id must be added here.
 */
export function renewEntryIds(project: Project, newProjectId: string): Project {
  const copy = structuredClone(project);
  const ids = new Map(copy.entries.map((entry) => [entry.id, crypto.randomUUID()] as const));
  const to = (id: string) => ids.get(id) ?? id;
  copy.id = newProjectId;
  copy.order = copy.order.map(to);
  for (const entry of copy.entries) {
    entry.id = ids.get(entry.id)!;
    if (entry.origin)
      entry.origin = { ...entry.origin, sectionId: to(entry.origin.sectionId) };
    if (entry.uses)
      entry.uses = entry.uses.map((use) =>
        ids.has(use.sectionId)
          ? { ...use, projectId: newProjectId, sectionId: ids.get(use.sectionId)! }
          : use,
      );
  }
  if (copy.annotations)
    copy.annotations = copy.annotations.map((annotation) => ({
      ...annotation,
      entryId: to(annotation.entryId),
    }));
  if (typeof copy.documentSettings?.frontMatterEnd === "string")
    copy.documentSettings.frontMatterEnd = to(copy.documentSettings.frontMatterEnd);
  return copy;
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
  return {
    project: {
      ...renewEntryIds(project, crypto.randomUUID()),
      title: `${project.title} copy`,
      createdAt: timestamp,
      updatedAt: timestamp,
      revision: 1,
    },
    assets: assets.map((asset) => ({
      ...asset,
      meta: { ...asset.meta },
      bytes: new Uint8Array(asset.bytes),
    })),
  };
}

/** The browser store and the native store each say this when a PDF or page copy is not in the project's store. */
const NOT_STORED_MESSAGES = [
  "This PDF is not stored in this project.",
  "This image is not stored in the project.",
  "This source page copy is not stored in the project.",
];

/** True only for a genuine "not stored" error; any other read failure must stop the copy. */
function isNotStored(error: unknown): boolean {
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
  const pdfNames = new Map<string, string>();
  for (const source of sources)
    if (source.pdf?.assetId) pdfNames.set(source.pdf.assetId, source.pdf.name);
  for (const pdf of project.research?.pdfs ?? [])
    pdfNames.set(pdf.assetId, pdf.name);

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
