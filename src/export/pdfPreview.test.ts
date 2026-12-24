import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { exportSettings } from "../research/documentSettingsDefaults";
import { projectLayout } from "../layoutTraits";
import { openPdfDocument } from "../research/pdf/pdfjs";
import { useStorage } from "../settings/store";
import type { DocumentSettings } from "../research/types";
import type { ExportProject } from "./document";
import { collectAndResolveAssets } from "./exportActions";
import { printedNumber } from "./pageLabel";
import { exportPdfChosen } from "./pdfEngine";
import { makePdfPreview } from "./pdfPreview";
import { newProject } from "../model";

// The real engine and the real packing, watched so a test can count them or hold them open.
vi.mock("./pdfEngine", async (original) => {
  const real = await original<typeof import("./pdfEngine")>();
  return { ...real, exportPdfChosen: vi.fn(real.exportPdfChosen) };
});
vi.mock("./exportActions", async (original) => {
  const real = await original<typeof import("./exportActions")>();
  return { ...real, collectAndResolveAssets: vi.fn(real.collectAndResolveAssets) };
});

const build = vi.mocked(exportPdfChosen);
const pack = vi.mocked(collectAndResolveAssets);

vi.setConfig({ testTimeout: 60_000 });

/** Animation frames wait here until a test draws them; null: they are drawn at once. */
let frames: FrameRequestCallback[] | null = null;

beforeEach(() => {
  frames = null;
  build.mockClear();
  pack.mockClear();
  useStorage({ length: 0, clear() {}, getItem: () => null, key: () => null, removeItem() {}, setItem() {} });
  vi.stubGlobal("requestAnimationFrame", (draw: FrameRequestCallback) => {
    if (frames) frames.push(draw);
    else queueMicrotask(() => draw(0));
    return 1;
  });
});
afterEach(() => vi.unstubAllGlobals());

const tick = () => new Promise((done) => setTimeout(done, 5));
const live = () => new AbortController().signal;

/** One section for each list of page words; every word is on a page of its own. */
function paged(sections: string[][], settings: Partial<DocumentSettings> = {}, template?: string): ExportProject {
  const p = newProject("Preview") as ExportProject;
  const first = p.entries[0];
  p.entries = sections.map((pages, i) => ({
    ...first,
    id: `s${i}`,
    title: "",
    content: {
      type: "doc",
      content: pages.flatMap((words, k) => [
        ...(k || i ? [{ type: "pageBreak" }] : []),
        { type: "paragraph", content: [{ type: "text", text: words }] },
      ]),
    },
  }));
  p.order = p.entries.map((e) => e.id);
  p.templateId = template;
  p.documentSettings = settings;
  return p;
}

/** What each page prints in its top or bottom margin, read from the PDF itself; null where there is nothing. */
async function marginText(bytes: Uint8Array, edge: "top" | "bottom"): Promise<(string | null)[]> {
  const doc = await openPdfDocument(bytes);
  const pages: (string | null)[] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    const page = await doc.getPage(n);
    const height = page.view[3];
    const items = (await page.getTextContent()).items as { str: string; transform: number[] }[];
    const here = items.filter((t) => (edge === "bottom" ? t.transform[5] < 60 : t.transform[5] > height - 60));
    pages.push(here.map((t) => t.str).join("").trim() || null);
  }
  await doc.loadingTask.destroy();
  return pages;
}

/** The labels the preview window would show for these pages. */
const shown = (p: ExportProject, count: number, frontPages: number | null) =>
  Array.from({ length: count }, (_, i) =>
    printedNumber(exportSettings(p.documentSettings), projectLayout(p), i, frontPages));

describe("makePdfPreview", () => {
  it("builds once, from the object it was given, and the bytes are the blob's own", async () => {
    const p = paged([["One", "Two"]]);
    const made = await makePdfPreview(p, { signal: live() });
    expect(new TextDecoder().decode(made.bytes.subarray(0, 5))).toBe("%PDF-");
    expect(made.bytes.length).toBe(made.blob.size);
    expect(Buffer.from(made.bytes).equals(Buffer.from(await made.blob.arrayBuffer()))).toBe(true);
    expect(made.blob.type).toBe("application/pdf");
    expect(pack).toHaveBeenCalledTimes(1);
    expect(pack.mock.calls[0][0]).toBe(p);
    expect(build).toHaveBeenCalledTimes(1);
    expect(build.mock.calls[0][0]).toBe(p);
  });

  it("starts nothing until a frame has been drawn and its task has ended", async () => {
    frames = [];
    const made = makePdfPreview(paged([["One"]]), { signal: live() });
    await tick();
    expect(pack).not.toHaveBeenCalled();
    frames[0](0);
    // Long enough for anything that only waited for the frame itself; the browser paints after it.
    for (let i = 0; i < 50; i++) await Promise.resolve();
    expect(pack).not.toHaveBeenCalled();
    await made;
    expect(pack).toHaveBeenCalledTimes(1);
  });

  const cases: [string, ExportProject, "top" | "bottom", number, (string | null)[]][] = [
    ["no front pages", paged([["A", "B", "C"]]), "bottom", 0, ["1", "2", "3"]],
    ["several front pages", paged([["A", "B", "C"], ["D", "E"]], { frontMatterEnd: "s1" }), "bottom", 3, ["i", "ii", "iii", "1", "2"]],
    ["a Chicago title page", paged([["Title", "B", "C"]], {}, "chicago"), "bottom", 0, [null, "1", "2"]],
    ["a title page among front pages", paged([["Title", "B"], ["C", "D"]], { frontMatterEnd: "s1" }, "chicago"), "bottom", 2, [null, "ii", "1", "2"]],
    ["a different first page", paged([["A", "B", "C"]], { pageFirstDifferent: true }), "bottom", 0, [null, "2", "3"]],
    ["a different first page among front pages", paged([["A", "B"], ["C"]], { pageFirstDifferent: true, frontMatterEnd: "s1" }), "bottom", 2, [null, "ii", "1"]],
    ["numbers off", paged([["A", "B"], ["C"]], { pageNumbers: false, frontMatterEnd: "s1" }), "bottom", 2, [null, null, null]],
    ["numbers at the top", paged([["A"], ["B", "C"]], { pageNumberPosition: "top-center", frontMatterEnd: "s1" }), "top", 1, ["i", "1", "2"]],
  ];

  it.each(cases)("shows what each page prints: %s", async (_name, p, edge, front, printed) => {
    const made = await makePdfPreview(p, { signal: live() });
    expect(made.frontPages).toBe(front);
    expect(await marginText(made.bytes, edge)).toEqual(printed);
    expect(shown(p, printed.length, made.frontPages)).toEqual(printed);
  });

  it("follows the project's layout, not its template's name: APA on a Chicago template numbers page one", async () => {
    const p = paged([["A", "B"]], {}, "chicago");
    p.research = { sources: [], notes: [], footnotes: [], citationStyle: "apa" };
    const made = await makePdfPreview(p, { signal: live() });
    const printed = await marginText(made.bytes, "bottom");
    expect(printed.slice(0, 2)).toEqual(["1", "2"]);
    expect(shown(p, printed.length, made.frontPages)).toEqual(printed);
  });

  it("counts a contents page among the front pages it reports", async () => {
    const p = paged([["A"], ["B", "C"]], { toc: true, frontMatterEnd: "s1" });
    p.entries[1].content = {
      type: "doc",
      content: [
        { type: "pageBreak" },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "Body" }] },
      ],
    };
    const made = await makePdfPreview(p, { signal: live() });
    const printed = await marginText(made.bytes, "bottom");
    expect(printed).toEqual(["i", "ii", "1"]);
    expect(made.frontPages).toBe(2);
    expect(shown(p, printed.length, made.frontPages)).toEqual(printed);
  });
});

describe("an abandoned preview", () => {
  const abandoned = expect.objectContaining({ name: "AbortError" });

  /** A step that stays open until the test ends it. */
  function held<T>() {
    let end!: (value: T) => void;
    let fail!: (reason: Error) => void;
    const promise = new Promise<T>((a, b) => { end = a; fail = b; });
    return { promise, end, fail };
  }

  async function start(controller: AbortController) {
    const result = makePdfPreview(paged([["One"]]), { signal: controller.signal });
    const settled = result.then(() => "made", (reason) => reason as unknown);
    await tick();
    return settled;
  }

  it("given up before it starts: nothing is packed", async () => {
    const c = new AbortController();
    c.abort();
    await expect(makePdfPreview(paged([["One"]]), { signal: c.signal })).rejects.toEqual(abandoned);
    expect(pack).not.toHaveBeenCalled();
    expect(build).not.toHaveBeenCalled();
  });

  it("given up while the frame is drawn: nothing is packed", async () => {
    frames = [];
    const c = new AbortController();
    const settled = start(c);
    c.abort();
    frames[0](0);
    expect(await settled).toEqual(abandoned);
    expect(pack).not.toHaveBeenCalled();
  });

  it("given up while packing: no PDF is built", async () => {
    const step = held<Awaited<ReturnType<typeof collectAndResolveAssets>>>();
    pack.mockReturnValueOnce(step.promise);
    const c = new AbortController();
    const settled = start(c);
    await vi.waitFor(() => expect(pack).toHaveBeenCalled());
    c.abort();
    step.end(new Map());
    expect(await settled).toEqual(abandoned);
    expect(build).not.toHaveBeenCalled();
  });

  it.each(["finishes", "fails"])("given up while building, and the build %s: only the abort is said", async (how) => {
    const step = held<Blob>();
    build.mockReturnValueOnce(step.promise);
    const c = new AbortController();
    const settled = start(c);
    await vi.waitFor(() => expect(build).toHaveBeenCalled());
    c.abort();
    if (how === "finishes") step.end(new Blob(["%PDF-"]));
    else step.fail(new Error("late"));
    expect(await settled).toEqual(abandoned);
  });

  it("given up while the bytes are read: nothing is handed over", async () => {
    const c = new AbortController();
    const step = held<ArrayBuffer>();
    const read = vi.fn(() => step.promise);
    build.mockResolvedValueOnce({ arrayBuffer: read } as unknown as Blob);
    const settled = start(c);
    await vi.waitFor(() => expect(read).toHaveBeenCalled());
    c.abort();
    step.end(new ArrayBuffer(1));
    expect(await settled).toEqual(abandoned);
  });

  it("passes on the build's own failure when nobody gave up", async () => {
    build.mockRejectedValueOnce(new Error("no fonts"));
    await expect(makePdfPreview(paged([["One"]]), { signal: live() })).rejects.toThrow("no fonts");
  });

  it("says null, not 0, when the engine cannot tell the front pages", async () => {
    build.mockImplementationOnce(async (_p, _b, _a, _f, onFacts) => {
      onFacts?.({ frontPages: null });
      return new Blob(["%PDF-"]);
    });
    expect((await makePdfPreview(paged([["One"]]), { signal: live() })).frontPages).toBeNull();
  });
});

describe("exportPdfChosen without onFacts", () => {
  it("writes the same PDF as with it, but for the dates", async () => {
    const p = paged([["A"], ["B"]], { frontMatterEnd: "s1", toc: true });
    const bare = async (blob: Blob) =>
      Buffer.from(await blob.arrayBuffer()).toString("latin1")
        .replace(/\/(CreationDate|ModDate) \([^)]*\)/g, "")
        .replace(/\/ID \[[^\]]*\]/g, "");
    const told = vi.fn();
    const without = await bare(await exportPdfChosen(p));
    const with_ = await bare(await exportPdfChosen(p, undefined, new Map(), undefined, told));
    expect(with_).toBe(without);
    expect(told.mock.calls).toEqual([[{ frontPages: 1 }]]);
  });
});
