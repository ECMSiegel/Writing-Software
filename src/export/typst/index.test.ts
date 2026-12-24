import { beforeEach, describe, expect, it, vi } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { newProject } from "../../model";
import type { ExportProject } from "../document";
import type { ExportFontSource } from "../fontSource";
import { imageAssets, PNG_ID } from "../media-fixtures";
import * as fontsModule from "./fonts";
import { bytesToBase64 } from "./bytes";
import { exportTypstPdf, TYPST_FAILED, TYPST_NO_FONTS } from "./index";
import type { TypstData, TypstText } from "./types";

vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn() }));
import { invoke } from "@tauri-apps/api/core";
const invokeMock = vi.mocked(invoke);

const t = (text: string): JSONContent => ({ type: "text", text });
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });

function project(...content: JSONContent[]): ExportProject {
  const pr = newProject("Typst index") as ExportProject;
  pr.entries[0].content = { type: "doc", content };
  return pr;
}

const none: ExportFontSource = { resolve: async () => null };
const pdfBytes = Uint8Array.from([37, 80, 68, 70, 45, 49, 46, 55]); // "%PDF-1.7"
/** The command's answer: the front-page count (four bytes, big-endian), then the PDF. */
const answer = (front = 0) => {
  const bytes = new Uint8Array(4 + pdfBytes.length);
  new DataView(bytes.buffer).setUint32(0, front);
  bytes.set(pdfBytes, 4);
  return bytes.buffer;
};

/** The first thing `invoke` was called with. */
const sent = () => invokeMock.mock.calls[0] as [string, { data: string; images: string[]; fonts: string[] }];

describe("exportTypstPdf", () => {
  beforeEach(() => {
    invokeMock.mockReset();
    vi.restoreAllMocks();
  });

  it("a: one call to typst_pdf with the data, the pictures and the fonts as base64, and a PDF Blob back", async () => {
    invokeMock.mockResolvedValue(answer());
    const faces = [Uint8Array.from([1, 2, 3, 4]), Uint8Array.from([250, 251, 252])];
    vi.spyOn(fontsModule, "planFonts").mockResolvedValue({
      plan: { body: "Times New Roman", mono: "Courier New", runFamily: () => null },
      faces,
    });
    const pr = project(p(t("Hello")), { type: "image", attrs: { assetId: PNG_ID, alt: "", title: null, width: 100, height: 50 } });
    const blob = await exportTypstPdf(pr, imageAssets(), none);

    expect(invokeMock).toHaveBeenCalledTimes(1);
    const [name, args] = sent();
    expect(name).toBe("typst_pdf");
    expect(Object.keys(args).sort()).toEqual(["data", "fonts", "images"]);
    expect(typeof args.data).toBe("string");
    const data = JSON.parse(args.data) as TypstData;
    expect(data.version).toBe(1);
    expect(data.blocks.some((b) => b.kind === "image")).toBe(true);
    expect(args.images).toHaveLength(1);
    expect(args.images[0]).toBe(bytesToBase64(imageAssets().get(PNG_ID)!.bytes));
    expect(args.fonts).toEqual(faces.map(bytesToBase64));

    expect(blob).toBeInstanceOf(Blob);
    expect(blob.type).toBe("application/pdf");
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual(Array.from(pdfBytes));
  });

  it("g: the four bytes before the PDF are the front pages, handed to onFacts; all ones is unknown", async () => {
    for (const [sent, frontPages] of [[2, 2], [0, 0], [0xffffffff, null]] as const) {
      invokeMock.mockResolvedValue(answer(sent));
      const onFacts = vi.fn();
      const blob = await exportTypstPdf(project(p(t("Hi"))), new Map(), none, onFacts);
      expect(onFacts.mock.calls).toEqual([[{ frontPages }]]);
      expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual(Array.from(pdfBytes));
    }
  });

  it("g2: an answer that comes as a plain list of numbers gives the same PDF", async () => {
    invokeMock.mockResolvedValue(Array.from(new Uint8Array(answer(2))));
    const onFacts = vi.fn();
    const blob = await exportTypstPdf(project(p(t("Hi"))), new Map(), none, onFacts);
    expect(onFacts.mock.calls).toEqual([[{ frontPages: 2 }]]);
    expect(Array.from(new Uint8Array(await blob.arrayBuffer()))).toEqual(Array.from(pdfBytes));
  });

  const failure = async (reason: unknown) => {
    invokeMock.mockRejectedValue(reason);
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    const error = await exportTypstPdf(project(p(t("Hi"))), new Map(), none).then(
      () => null,
      (e: unknown) => e as Error,
    );
    return { error, logged };
  };

  // Ledger FX-b (0.7.0) supersedes the old "one fixed sentence" cases: the engine's reason now reaches the writer.
  it("b: a compile failure starts with the fixed sentence; the detail is in brackets, the cause and the log", async () => {
    const { error, logged } = await failure("compile|boom at template line 4");
    expect(error).toBeInstanceOf(Error);
    expect(error!.message).toBe(`${TYPST_FAILED} (compile: boom at template line 4)`);
    expect(error!.cause).toBe("compile|boom at template line 4");
    expect(logged).toHaveBeenCalled();
    expect(logged.mock.calls.flat().join(" ")).toContain("boom at template line 4");
  });

  it("c: a fonts failure has its own sentence", async () => {
    const { error } = await failure("fonts|no serif face");
    expect(error!.message).toBe(`${TYPST_NO_FONTS} (fonts: no serif face)`);
    expect(error!.cause).toBe("fonts|no serif face");
  });

  it("d: a rejection that is not a string, or has an unknown code, starts with the first sentence", async () => {
    for (const reason of [new Error("x"), 42, null, undefined, { code: "fonts" }, "mystery|detail", "no separator at all", ""]) {
      const { error } = await failure(reason);
      expect(error!.message.startsWith(TYPST_FAILED)).toBe(true);
    }
    expect((await failure("no separator at all")).error!.message).toBe(TYPST_FAILED);
    expect((await failure("mystery|detail")).error!.message).toBe(`${TYPST_FAILED} (mystery: detail)`);
  });

  it("e: every failure message starts with one of the two constants; the bracket is the only addition", async () => {
    const codes = ["compile|a template line 9: unknown variable", "fonts|x", "data|bad json at line 3", "internal|panic", "fonts", "compile", "|", "|fonts"];
    for (const reason of codes) {
      const { error } = await failure(reason);
      const m = error!.message;
      const base = m.startsWith(TYPST_NO_FONTS) ? TYPST_NO_FONTS : TYPST_FAILED;
      expect(m.startsWith(base)).toBe(true);
      const rest = m.slice(base.length);
      expect(rest === "" || /^ \(\w+: .+\)$/.test(rest)).toBe(true);
    }
    expect(TYPST_NO_FONTS).toBe(
      "The new PDF engine could not find the fonts it needs on this Mac. Choose Classic under PDF engine in Settings > Writing and export again.",
    );
    expect(TYPST_FAILED).toBe(
      "The new PDF engine could not make this PDF. Choose Classic under PDF engine in Settings > Writing and export again.",
    );
  });

  it("h: the engine's reason is in the message", async () => {
    const { error } = await failure("compile|boom at template line 4");
    expect(error!.message.startsWith(TYPST_FAILED)).toBe(true);
    expect(error!.message).toContain("(compile: boom at template line 4)");
    const thrown = await failure(new Error("bad run"));
    expect(thrown.error!.message).toBe(`${TYPST_FAILED} (error: bad run)`);
    const long = await failure(`compile|${"x".repeat(300)}`);
    expect(long.error!.message).toBe(`${TYPST_FAILED} (compile: ${"x".repeat(160)}…)`);
  });

  it("f: the font source is passed on to planFonts", async () => {
    invokeMock.mockResolvedValue(answer());
    const planFonts = vi.spyOn(fontsModule, "planFonts");
    const source: ExportFontSource = { resolve: vi.fn(async () => null) };
    const pr = project(p(t("Hi")));
    await exportTypstPdf(pr, new Map(), source);
    expect(planFonts).toHaveBeenCalledTimes(1);
    expect(planFonts.mock.calls[0][0]).toBe(pr);
    expect(planFonts.mock.calls[0][2]).toBe(source);
  });

  it("g: bytesToBase64 of 100,000 bytes decodes back to the same bytes", () => {
    const bytes = Uint8Array.from({ length: 100_000 }, (_, i) => (i * 31 + (i >> 8)) & 0xff);
    const text = bytesToBase64(bytes);
    expect(text).toMatch(/^[A-Za-z0-9+/]*={0,2}$/);
    const back = Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
    expect(back.length).toBe(bytes.length);
    expect(Buffer.from(back).equals(Buffer.from(bytes))).toBe(true);
    expect(bytesToBase64(new Uint8Array(0))).toBe("");
    expect(bytesToBase64(Uint8Array.from([1]))).toBe(btoa("\x01"));
  });

  it("APA: the citations are formatted first and the data names the APA layout", async () => {
    invokeMock.mockResolvedValue(answer());
    vi.spyOn(fontsModule, "planFonts").mockResolvedValue({
      plan: { body: "Times New Roman", mono: "Courier New", runFamily: () => null },
      faces: [],
    });
    const pr = project(p(t("Said"), { type: "footnoteReference", attrs: { id: "c1" } }, t(".")));
    pr.research = {
      sources: [{ id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Example Press", year: "2019" }],
      notes: [],
      footnotes: [{ id: "c1", text: "", sourceId: "ok" }],
      citationStyle: "apa",
    };
    await exportTypstPdf(pr, new Map(), none);
    const data = JSON.parse(sent()[1].data) as TypstData;
    expect(data.layout).toEqual({ id: "apa", titlePageFirst: false, bibliographyTitle: "References" });
    const last = data.blocks[data.blocks.length - 1] as TypstText;
    expect(last.runs.map((r) => ("text" in r ? r.text : "")).join("")).toBe("Said (Okafor, 2019).");
  }, 120_000);
});
