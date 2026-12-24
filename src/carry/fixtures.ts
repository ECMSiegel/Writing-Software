/** For this folder's tests: one project with one of everything a complete file carries, and its stored form. */
import { vi } from "vitest";
import { createPendingAsset, createPendingPageCopy } from "../assets/assets";
import { createPendingPdf } from "../assets/pdf";
import { emptyDoc, type Project } from "../model";
import { previewHome } from "../storeHomes/previewHome";
import type { StoreHome } from "../storeHomes/types";
import type { StoredBundle } from "./bundle";

export const AT = "2026-01-02T03:04:05.000Z";
export const P = "11111111-1111-4111-8111-111111111111";
export const S1 = "22222222-2222-4222-8222-222222222222";
export const S2 = "33333333-3333-4333-8333-333333333333";
export const F = "44444444-4444-4444-8444-444444444444";
/** A section that lives on only in the saved version. */
export const S3 = "55555555-5555-4555-8555-555555555555";
/** A section no version holds. */
export const GONE = "66666666-6666-4666-8666-666666666666";

export const png = (width = 8, tail = 0) => {
  const head = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52,
    0, 0, 0, width, 0, 0, 0, 6, 8, 2, 0, 0, 0, 0, 0, 0, 0];
  const bytes = new Uint8Array(head.length + tail);
  bytes.set(head);
  return bytes;
};
export const pdfBytes = (text: string) => new TextEncoder().encode(`%PDF-1.4 ${text}`);

const image = (assetId: string) => ({ type: "image", attrs: { assetId, alt: "", title: null, width: null, height: null } });
const paragraph = (text: string, footnote?: string) => ({
  type: "paragraph",
  content: [{ type: "text", text }, ...(footnote ? [{ type: "footnoteReference", attrs: { id: footnote } }] : [])],
});
const section = (id: string, title: string, text: string) => ({
  id, kind: "section" as const, title, text, content: { ...emptyDoc(), content: [paragraph(text)] }, updatedAt: AT, origin: null,
});

export async function sample(): Promise<StoredBundle> {
  const picture = await createPendingAsset(png(8, 200));
  const page = await createPendingPageCopy("<html><body>A saved page</body></html>");
  const paper = await createPendingPdf(pdfBytes("paper"));
  const old = await createPendingPdf(pdfBytes("only an old version has this"));
  const project: Project = {
    id: P,
    title: "Book",
    createdAt: AT,
    updatedAt: AT,
    revision: 3,
    order: [S1, S2],
    entries: [
      {
        ...section(S1, "One", "First words"),
        content: { type: "doc", content: [paragraph("First words", "fn1"), image(picture.id)] },
        contentRevision: 2,
        tags: ["start"],
        group: "g1",
        ...({ futureEntryField: { at: S2 } } as object),
      },
      {
        id: F, kind: "fragment", title: "Cut", text: "Cut words", updatedAt: AT,
        content: { type: "doc", content: [paragraph("Cut words")] },
        origin: { sectionId: S1, sectionTitle: "One", from: 1, to: 3, context: "First", removedAt: AT },
        uses: [{ projectId: P, sectionId: S2, date: AT }, { projectId: "another-project", sectionId: GONE, date: AT }],
      },
      section(S2, "Two", "More words"),
    ],
    research: {
      sources: [{
        id: "src1", kind: "website", title: "A page", authors: ["A. Writer"],
        pdf: { assetId: paper.id, name: "paper.pdf", byteLength: paper.meta.byteLength },
        snapshot: { assetId: page.id, fetchedAt: AT },
      }],
      notes: [{ id: "n1", kind: "quote", text: "A quoted line", sourceId: "src1" }],
      footnotes: [{ id: "fn1", text: "A footnote", sourceId: "src1" }],
      autoShortNotes: true,
    },
    annotations: [{
      id: "a1", entryId: S1, quote: "First", text: "A comment", resolved: false, createdAt: AT, kind: "comment",
      anchor: { version: 1, from: 1, to: 6, entryRevision: 2, prefix: "", suffix: " words", status: "attached" },
    }],
    groups: [{ id: "g1", title: "Extra", colour: "red" }],
    documentSettings: { frontMatterEnd: S1 },
  };
  const older = structuredClone(project);
  older.revision = 2;
  older.research!.pdfs = [{ id: "p2", name: "old.pdf", assetId: old.id, byteLength: old.meta.byteLength }];
  older.entries.push(section(S3, "Dropped", "Later deleted"));
  older.order.push(S3);
  return {
    project,
    versions: [{ key: "v1", name: "First draft", createdAt: AT, project: older }],
    files: [picture, page, paper, old],
    missing: [],
  };
}

/** Makes a home answer as if it held this bundle. It reads what is in the bundle when asked, not before. */
export function hold(bundle: StoredBundle, home: StoreHome = previewHome) {
  vi.spyOn(home, "loadRaw").mockImplementation(async () => structuredClone(bundle.project));
  vi.spyOn(home, "versions").mockImplementation(async () =>
    bundle.versions.map((v) => ({ id: v.key, name: v.name, createdAt: v.createdAt })));
  vi.spyOn(home, "version").mockImplementation(async (_id, key) =>
    structuredClone(bundle.versions.find((v) => v.key === key)!.project));
  vi.spyOn(home, "readAsset").mockImplementation(async (_project, id) => {
    const file = bundle.files.find((f) => f.id === id);
    return file ? { bytes: file.bytes, meta: file.meta } : null;
  });
}
