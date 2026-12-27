import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../../model";
import type { Source } from "../types";
import { buildPageText, type DocumentText, type PdfTextItem } from "./pageText";
import { PdfReaderUnavailableError } from "./pdfjs";
import { searchProject } from "./projectSearch";
import { loadDocumentText } from "./documentText";

const SIZE = { width: 600, height: 800 };
const line = (str: string, n: number): PdfTextItem => ({ str, hasEOL: true, transform: [12, 0, 0, 12, 50, 700 - n * 14], width: str.length * 6, height: 12 });
const docOf = (assetId: string, pages: string[][]): DocumentText => {
  const built = pages.map((lines, i) => buildPageText(i, lines.map(line), SIZE));
  return { assetId, pageCount: pages.length, labels: null, pages: built, hasText: built.some((p) => !p.empty) };
};
const source = (id: string, assetId: string): Source => ({ id, kind: "book", title: id, authors: ["Ada"], year: "2020", pdf: { assetId, name: `${assetId}.pdf`, byteLength: 10 } });

/** Standalone PDF listed first in the data on purpose: the order of the result is sources first, then standalone PDFs. */
function build(): Project {
  const base = newProject("Search");
  return {
    ...base,
    research: { ...base.research!, sources: [source("s1", "A"), { ...source("sx", "none"), pdf: undefined }, source("s2", "B")], pdfs: [{ id: "p1", name: "loose.pdf", assetId: "C", byteLength: 10 }] },
  };
}
const many = (word: string, n: number) => Array.from({ length: n }, (_, i) => `${word} number ${i}`);
const docs: Record<string, DocumentText> = {
  A: docOf("A", [["The archive is open."], ["Nothing here."]]),
  B: docOf("B", [["Not this either."]]),
  C: docOf("C", [["Another archive entry."]]),
};

describe("searchProject", () => {
  it("returns groups in the Research panel's order, one PDF at a time, only for PDFs with hits", async () => {
    let active = 0;
    let most = 0;
    const loaded: string[] = [];
    const result = await searchProject(build(), async (assetId) => {
      loaded.push(assetId);
      active++;
      most = Math.max(most, active);
      await Promise.resolve();
      active--;
      return docs[assetId];
    }, "archive");
    expect(loaded).toEqual(["A", "B", "C"]);
    expect(most).toBe(1);
    expect(result.groups.map((g) => [g.holderId, g.name, g.hits.length, g.truncated])).toEqual([["s1", "A.pdf", 1, false], ["p1", "loose.pdf", 1, false]]);
    expect(result.groups[0].hits[0]).toMatchObject({ page: 0, label: "1" });
  });

  it("caps hits at 200 per PDF and 1,000 in all", async () => {
    const big = (assetId: string) => docOf(assetId, [many("archive", 400)]);
    const result = await searchProject(build(), async (assetId) => big(assetId), "archive");
    expect(result.groups[0].hits).toHaveLength(200);
    expect(result.groups[0].truncated).toBe(true);
    const project = build();
    const sources = Array.from({ length: 8 }, (_, i) => source(`m${i}`, `M${i}`));
    const crowded: Project = { ...project, research: { ...project.research!, sources, pdfs: [] } };
    const all = await searchProject(crowded, async (assetId) => big(assetId), "archive");
    expect(all.groups.reduce((sum, g) => sum + g.hits.length, 0)).toBe(1000);
    expect(all.groups.at(-1)?.truncated).toBe(true);
  });

  it("reports unreadable PDFs and keeps searching the rest", async () => {
    const result = await searchProject(build(), async (assetId) => {
      if (assetId === "A") throw new Error("This PDF is not stored in this project.");
      if (assetId === "B") throw new PdfReaderUnavailableError();
      return docs[assetId];
    }, "archive");
    expect(result.groups.map((g) => [g.holderId, g.unreadable, g.hits.length])).toEqual([["s1", "not-stored", 0], ["s2", "no-reader", 0], ["p1", undefined, 1]]);
  });

  it("calls onProgress per PDF, stops on abort, and an empty query returns nothing", async () => {
    const progress: [number, number][] = [];
    await searchProject(build(), async (assetId) => docs[assetId], "archive", { onProgress: (done, total) => progress.push([done, total]) });
    expect(progress).toEqual([[1, 3], [2, 3], [3, 3]]);
    const controller = new AbortController();
    const loaded: string[] = [];
    await searchProject(build(), async (assetId) => {
      loaded.push(assetId);
      controller.abort();
      return docs[assetId];
    }, "archive", { signal: controller.signal });
    expect(loaded).toEqual(["A"]);
    let called = false;
    const empty = await searchProject(build(), async (assetId) => {
      called = true;
      return docs[assetId];
    }, "   ");
    expect(empty.groups).toEqual([]);
    expect(called).toBe(false);
  });
});

describe("a PDF that is stored but cannot be read", () => {
  const bytesOf = (text: string) => new TextEncoder().encode(text);
  // Stored, with the PDF header that attaching checks: one with a broken body, one locked with a password.
  const DAMAGED = bytesOf("%PDF-1.4\nnot a body");
  const LOCKED = bytesOf(`%PDF-1.4
1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj
2 0 obj << /Type /Pages /Kids [] /Count 0 >> endobj
3 0 obj << /Filter /Standard /V 1 /R 2 /O <${"11".repeat(32)}> /U <${"22".repeat(32)}> /P -4 >> endobj
trailer << /Root 1 0 R /Encrypt 3 0 R /ID [<${"00".repeat(16)}> <${"00".repeat(16)}>] >>
%%EOF`);
  const files: Record<string, Uint8Array> = { A: DAMAGED, B: LOCKED };
  const load = (assetId: string) =>
    loadDocumentText("p", assetId, {
      readBytes: async () => {
        if (!files[assetId]) throw new Error("This PDF is not stored in this project.");
        return files[assetId];
      },
    });

  it("is called unreadable, not missing", async () => {
    const result = await searchProject(build(), load, "archive");
    expect(result.groups.map((g) => [g.name, g.unreadable])).toEqual([["A.pdf", "cannot-read"], ["B.pdf", "cannot-read"], ["loose.pdf", "not-stored"]]);
  }, 30000);
});
