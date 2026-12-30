import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/core";
import { entry, newProject, type Project } from "../../model";
import type { Source } from "../types";
import { buildPageText, type DocumentText, type PageText, type PdfTextItem } from "./pageText";
import { PdfReaderUnavailableError } from "./pdfjs";
import { runQuoteCheck } from "./quoteCheck";

const SIZE = { width: 600, height: 800 };
const line = (str: string, n: number): PdfTextItem => ({ str, hasEOL: true, transform: [12, 0, 0, 12, 50, 700 - n * 14], width: str.length * 6, height: 12 });
const docOf = (assetId: string, pages: string[][]): DocumentText => {
  const built = pages.map((lines, i) => buildPageText(i, lines.map(line), SIZE));
  return { assetId, pageCount: pages.length, labels: null, pages: built, hasText: built.some((p) => !p.empty) };
};

const source = (id: string, assetId: string): Source => ({ id, kind: "book", title: id, authors: ["Ada"], year: "2020", pdf: { assetId, name: `${assetId}.pdf`, byteLength: 10 } });
const t = (text: string): JSONContent => ({ type: "text", text });
const ref = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });

function build(): Project {
  const base = newProject("Check");
  const e1 = { ...entry("section", "One"), id: "e1", content: { type: "doc", content: [p(t("He wrote “the archive is open”"), ref("f1")), p(t("Then “a second fine quotation here”"), ref("f2"))] } };
  const e2 = { ...entry("section", "Two"), id: "e2", content: { type: "doc", content: [p(t("And “third words of this quotation”"), ref("f3"))] } };
  return {
    ...base,
    entries: [e1, e2],
    order: ["e1", "e2"],
    research: {
      ...base.research!,
      sources: [source("s1", "A"), source("s2", "B")],
      footnotes: [
        { id: "f1", text: "", sourceId: "s1", locator: "1" },
        { id: "f2", text: "", sourceId: "s2", locator: "1" },
        { id: "f3", text: "", sourceId: "s1", locator: "1" },
      ],
    },
  };
}

const docs: Record<string, DocumentText> = {
  A: docOf("A", [["The archive is open to all scholars.", "Third words of this quotation are here."]]),
  B: docOf("B", [["A second fine quotation here and more."]]),
};

describe("runQuoteCheck", () => {
  it("gives one row per quotation in manuscript order and loads each PDF once", async () => {
    const loaded: string[] = [];
    const report = await runQuoteCheck(build(), async (assetId) => {
      loaded.push(assetId);
      return docs[assetId];
    });
    expect(report.rows.map((r) => r.quotation.footnoteId)).toEqual(["f1", "f2", "f3"]);
    expect(report.rows.every((r) => "kind" in r.result && r.result.kind === "exact")).toBe(true);
    expect(loaded.sort()).toEqual(["A", "B"]);
    expect(report.skipped).toBe(0);
  });

  it("reports not-stored and no-reader rows, and says how far it got", async () => {
    const progress: [number, number][] = [];
    const report = await runQuoteCheck(
      build(),
      async (assetId) => {
        if (assetId === "A") throw new Error("This PDF is not stored in this project.");
        throw new PdfReaderUnavailableError();
      },
      { onProgress: (done, total) => progress.push([done, total]) },
    );
    expect(report.rows.map((r) => r.result)).toEqual([
      { kind: "unreadable", reason: "not-stored" },
      { kind: "unreadable", reason: "no-reader" },
      { kind: "unreadable", reason: "not-stored" },
    ]);
    expect(progress).toEqual([[1, 2], [2, 2]]);
  });

  it("stops when the signal aborts", async () => {
    const controller = new AbortController();
    const loaded: string[] = [];
    const report = await runQuoteCheck(
      build(),
      async (assetId) => {
        loaded.push(assetId);
        controller.abort();
        return docs[assetId];
      },
      { signal: controller.signal },
    );
    expect(loaded).toEqual(["A"]);
    expect(report.rows.length).toBeLessThan(3);
  });

  it("cuts a page into words once in a check, however many quotations read it, and keeps none of it afterwards", async () => {
    let cut = 0;
    const pages = docs.A.pages.map((page): PageText => ({ ...page, text: (variant) => (cut++, page.text(variant)) }));
    const counted: DocumentText = { ...docs.A, pages };
    const check = () => runQuoteCheck(build(), async (assetId) => (assetId === "A" ? counted : docs[assetId]));
    await check();
    expect(cut).toBe(1);
    await check();
    expect(cut).toBe(2);
  });

  it("never changes the project, even a frozen one", async () => {
    const project = build();
    const copy = structuredClone(project);
    const freeze = (value: unknown): void => {
      if (value && typeof value === "object" && !Object.isFrozen(value)) {
        Object.freeze(value);
        Object.values(value).forEach(freeze);
      }
    };
    freeze(project);
    await runQuoteCheck(project, async (assetId) => docs[assetId]);
    expect(project).toEqual(copy);
  });
});
