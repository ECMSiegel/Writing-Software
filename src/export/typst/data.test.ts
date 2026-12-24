import { describe, expect, it, vi } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { entry, newProject } from "../../model";
import { layoutTraits } from "../../layoutTraits";
import * as documentModule from "../document";
import type { ExportProject } from "../document";
import { withApaFormatting } from "../apaExport";
import { typstData } from "./data";
import { hostileStrings } from "./hostileStrings";
import { parityProject } from "../parityFixture";
import type { FontPlan, TypstBlock, TypstText } from "./types";

const plan: FontPlan = { body: "", mono: "Courier New", runFamily: () => null };
const t = (text: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text, ...(marks ? { marks } : {}) });
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const doc = (...content: JSONContent[]): JSONContent => ({ type: "doc", content });

function project(content: JSONContent, extra: Partial<ExportProject> = {}): ExportProject {
  const pr = newProject("Typst data") as ExportProject;
  pr.entries[0].content = content;
  // No title and no section title, so the blocks are only what each test wrote (empty titles add no heading).
  pr.title = "";
  pr.entries[0].title = "";
  return Object.assign(pr, extra);
}
const bodyOf = (blocks: TypstBlock[]) => blocks as TypstText[];
const first = (pr: ExportProject, pl = plan) => bodyOf(typstData(pr, new Map(), pl).data.blocks);

describe("typstData", () => {
  it("a: has exactly the D8 top-level keys", () => {
    const { data, images } = typstData({ ...project(doc(p(t("Hi")))), title: "Typst data" }, new Map(), plan);
    expect(Object.keys(data).sort()).toEqual(["bibliography", "blocks", "layout", "meta", "notes", "settings", "version"]);
    expect(data.version).toBe(1);
    expect(data.notes).toEqual([]);
    expect(data.bibliography).toBeNull();
    expect(images).toEqual([]);
    expect(data.meta.title).toBe("Typst data");
  });

  it("b: list items carry marker and indent", () => {
    const list = (type: string, ...items: JSONContent[]) => ({ type, content: items.map((i) => ({ type: "listItem", content: [i] })) });
    const nested: JSONContent = { type: "bulletList", content: [{ type: "listItem", content: [p(t("outer")), list("orderedList", p(t("a")), p(t("b")), p(t("c")))] }] };
    const bs = first(project(doc(nested)));
    const outer = bs.find((b) => b.runs[0]?.text === "outer")!;
    expect(outer.marker).toBe("• ");
    expect(outer.indentLeft).toBe(18);
    const third = bs.find((b) => b.runs[0]?.text === "c")!;
    expect(third.marker).toBe("3. ");
    expect(third.indentLeft).toBe(36);
    expect(third.firstLine).toBe(0);
  });

  it("c: a block quote keeps indent 36 and single spacing", () => {
    const bs = first(project(doc({ type: "blockquote", content: [p(t("Quoted"))] })));
    const q = bs.find((b) => b.runs[0]?.text === "Quoted")!;
    expect(q.indentLeft).toBe(36);
    expect(q.lineSpacing).toBe(1);
  });

  it("d: first-line indent only on body paragraphs", () => {
    const content = doc(
      p(t("Body")),
      { type: "heading", attrs: { level: 3 }, content: [t("Head")] },
      { type: "paragraph", attrs: { textAlign: "center" }, content: [t("Centre")] },
      { type: "bulletList", content: [{ type: "listItem", content: [p(t("Item"))] }] },
    );
    const bs = first(project(content, { documentSettings: { firstLineIndent: true } }));
    const by = (x: string) => bs.find((b) => b.runs[0]?.text === x)!;
    expect(by("Body").firstLine).toBe(36);
    expect(by("Head").firstLine).toBe(0);
    expect(by("Centre").firstLine).toBe(0);
    expect(by("Item").firstLine).toBe(0);
    const off = first(project(content, { documentSettings: { firstLineIndent: false } }));
    expect(off.find((b) => b.runs[0]?.text === "Body")!.firstLine).toBe(0);
  });

  it("e: line spacing is the block's or the document's", () => {
    const content = doc(p(t("Plain")), { type: "paragraph", attrs: { lineHeight: "1.5" }, content: [t("Own")] });
    const bs = first(project(content, { documentSettings: { lineSpacing: 2 } }));
    expect(bs.find((b) => b.runs[0]?.text === "Plain")!.lineSpacing).toBe(2);
    expect(bs.find((b) => b.runs[0]?.text === "Own")!.lineSpacing).toBe(1.5);
  });

  it("f: tabs and line ends become runs, except in code", () => {
    const content = doc(
      p(t("a\tb"), { type: "hardBreak" }, t("c\nd")),
      { type: "codeBlock", content: [t("x\ty\nz")] },
    );
    const [para, code] = first(project(content));
    expect(para.runs).toEqual([{ text: "a" }, { tab: true }, { text: "b" }, { br: true }, { text: "c" }, { br: true }, { text: "d" }]);
    expect(code.kind).toBe("code");
    expect(code.text).toBe("x\ty\nz");
    expect(code.runs).toEqual([]);
  });

  it("g: language and direction follow the script with most letters", () => {
    const cases: [string, string, string][] = [
      ["שלום עולם", "he", "rtl"],
      ["مرحبا بالعالم", "ar", "rtl"],
      ["Καλημέρα κόσμε", "el", "ltr"],
      ["Привет мир", "ru", "ltr"],
      ["Hello", "en", "ltr"],
      ["123 !!!", "en", "ltr"],
      ["abc אבג", "en", "ltr"],
      ["Hello world שלום", "en", "ltr"],
    ];
    for (const [text, lang, dir] of cases) {
      const [b] = first(project(doc(p(t(text)))));
      expect([text, b.lang, b.dir]).toEqual([text, lang, dir]);
    }
  });

  it("h: layout follows the trait, id is default", () => {
    const key = ["template", "Id"].join("");
    const chicago = project(doc(p(t("x"))), { [key]: "chicago" } as Partial<ExportProject>);
    const plain = project(doc(p(t("x"))), { [key]: "blank" } as Partial<ExportProject>);
    const a = typstData(chicago, new Map(), plan).data.layout;
    const b = typstData(plain, new Map(), plan).data.layout;
    expect(a.titlePageFirst).toBe(layoutTraits("chicago").titlePageUnnumbered);
    expect(a.titlePageFirst).toBe(true);
    expect(b.titlePageFirst).toBe(false);
    expect(a.id).toBe("default");
    expect(a.bibliographyTitle).toBe("Bibliography");
    expect(typstData(plain, new Map(), plan, { layoutId: "apa" }).data.layout.id).toBe("apa");
  });

  it("i: body family comes from the setting unless the plan says otherwise", () => {
    const body = (font: string, pl = plan) =>
      typstData(project(doc(p(t("x"))), { documentSettings: { font } }), new Map(), pl).data.settings.font.body;
    expect(body("serif")).toBe("Times New Roman");
    expect(body("sans")).toBe("Arial");
    expect(body("mono")).toBe("Courier New");
    expect(body("serif", { ...plan, body: "Georgia" })).toBe("Georgia");
  });

  it("j: a run's font comes from the plan, or is absent", () => {
    const content = doc(p(t("a", [{ type: "textFormat", attrs: { fontFamily: "Georgia" } }]), t("b", [{ type: "textFormat", attrs: { fontFamily: "Nope" } }])));
    const pl: FontPlan = { ...plan, runFamily: (f) => (f === "Georgia" ? "Georgia Pro" : null) };
    const [b] = first(project(content), pl);
    expect(b.runs[0].font).toBe("Georgia Pro");
    expect("font" in b.runs[1]).toBe(false);
  });

  it("k: the data survives a JSON round trip; k2: bad colours and sizes are dropped", () => {
    const fmt = (attrs: Record<string, unknown>) => [{ type: "textFormat", attrs }];
    const content = doc(
      p(
        t("good", fmt({ color: "#112233", fontSize: "14" })),
        t("badsize", fmt({ fontSize: "0.5" })),
        t("sup", [{ type: "bold" }, { type: "underline" }, { type: "strike" }]),
      ),
    );
    const { data } = typstData(project(content), new Map(), plan);
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
    const runs = bodyOf(data.blocks)[0].runs;
    for (const r of runs) {
      if (r.color !== undefined) expect(r.color).toMatch(/^#[0-9a-fA-F]{6}$/);
      if (r.highlight !== undefined) expect(r.highlight).toMatch(/^#[0-9a-fA-F]{6}$/);
      if (r.size !== undefined) expect(r.size).toBeGreaterThanOrEqual(1);
    }
    expect(runs.find((r) => r.text === "badsize")!.size).toBeUndefined();
    expect(runs.find((r) => r.text === "good")!.size).toBe(14);
    expect(runs.find((r) => r.text === "sup")).toMatchObject({ bold: true, underline: true, strike: true });
  });

  it("k2: a crafted model's bad colours, highlights and sizes are dropped, the text stays", () => {
    const pr = project(doc(p(t("x"))));
    const model = documentModule.documentBlocks(pr, new Map());
    model.blocks = [
      {
        kind: "paragraph",
        runs: [
          { text: "red", color: "red" },
          { text: "short", color: "#12345" },
          { text: "gg", highlight: "#GGGGGG" },
          { text: "nan", fontSize: NaN },
          { text: "half", fontSize: 0.5 },
          { text: "ok", color: "#ABCDEF", highlight: "#00ff00", fontSize: 12 },
        ],
      },
    ];
    const { data } = typstData(pr, new Map(), plan, { model });
    expect(JSON.parse(JSON.stringify(data))).toEqual(data);
    expect(bodyOf(data.blocks)[0].runs).toEqual([
      { text: "red" },
      { text: "short" },
      { text: "gg" },
      { text: "nan" },
      { text: "half" },
      { text: "ok", color: "#ABCDEF", highlight: "#00ff00", size: 12 },
    ]);
  });

  it("k3: a page break and a heading's outline flag", () => {
    const content = doc(
      { type: "heading", attrs: { level: 1 }, content: [t("One")] },
      { type: "heading", attrs: { level: 3 }, content: [t("Three")] },
      { type: "pageBreak" },
    );
    const bs = typstData(project(content), new Map(), plan).data.blocks;
    const one = bs.find((b) => b.kind === "heading" && (b as TypstText).runs[0]?.text === "One") as TypstText;
    const three = bs.find((b) => b.kind === "heading" && (b as TypstText).runs[0]?.text === "Three") as TypstText;
    expect(one.outlined).toBe(true);
    expect(three.outlined).toBe(false);
    expect(bs.some((b) => b.kind === "pageBreak")).toBe(true);
  });

  it("settings carry paper, margins in points and the number options", () => {
    const { data } = typstData(
      project(doc(p(t("x"))), {
        documentSettings: { margins: { top: 1, right: 2, bottom: 1, left: 0.5 }, pageNumberPosition: "top-left", pageHeaderText: " Smith ", pageFirstDifferent: true, pageNumberStyle: "n-of-total", pageFooterText: " Foot ", hyphenate: true, notes: "end" },
      }),
      new Map(),
      plan,
    );
    expect(data.settings.margins).toEqual({ top: 72, right: 144, bottom: 72, left: 36 });
    expect(data.settings.paper.width).toBeGreaterThan(500);
    expect(data.settings.numbers).toEqual({ show: true, position: "top-left", headerText: "Smith", footerText: "Foot", style: "n-of-total", firstDifferent: true, band: { alone: false, side: "left" } });
    expect(data.settings.hyphenate).toBe(true);
    expect(data.settings.endnotes).toBe(true);
  });

  it("l: hostile strings stay plain text in one run, a heading or a code block", () => {
    for (const s of hostileStrings) {
      const content = doc(p(t(s)), { type: "heading", attrs: { level: 2 }, content: [t(s)] }, { type: "codeBlock", content: [t(s)] });
      const { data } = typstData(project(content), new Map(), plan);
      const strings: string[] = [];
      const keys: string[] = [];
      const walk = (v: unknown) => {
        if (typeof v === "string") strings.push(v);
        else if (Array.isArray(v)) v.forEach(walk);
        else if (v && typeof v === "object")
          for (const [k, x] of Object.entries(v)) {
            keys.push(k);
            walk(x);
          }
      };
      walk(data);
      const [para, head, code] = bodyOf(data.blocks);
      expect(para.runs).toEqual([{ text: s }]);
      expect(head.runs).toEqual([{ text: s, size: 16 }]);
      expect(head.plain).toBe(s.replace(/ +/g, " ").trim());
      expect(code.text).toBe(s);
      // The paragraph, the heading's run, the code block, and the heading's plain words for the contents.
      expect(strings.filter((x) => x === s).length).toBe(s === head.plain ? 4 : 3);
      expect(strings.filter((x) => x !== s && x.includes(s))).toEqual([]);
      expect(keys.filter((k) => k.includes(s))).toEqual([]);
    }
    expect(hostileStrings.length).toBe(22);
  });

  it("m: a given model is reused, documentBlocks is not called again", () => {
    const pr = project(doc(p(t("x"))));
    const model = documentModule.documentBlocks(pr, new Map());
    const spy = vi.spyOn(documentModule, "documentBlocks");
    typstData(pr, new Map(), plan, { model });
    expect(spy).not.toHaveBeenCalled();
    typstData(pr, new Map(), plan);
    expect(spy).toHaveBeenCalledTimes(1);
    spy.mockRestore();
  });

  // ---- Card TY-3: tables, pictures, notes, bibliography, contents, front matter ----
  const cellOf = (type: "tableHeader" | "tableCell", ...content: JSONContent[]): JSONContent => ({ type, content });
  const tableOf = (...rows: JSONContent[][]): JSONContent => ({
    type: "table",
    content: rows.map((cells) => ({ type: "tableRow", content: cells })),
  });
  const asset = (id: string, mime: "image/png" | "image/jpeg", bytes: number[]) =>
    [id, { id, bytes: Uint8Array.from(bytes), meta: { mime, byteLength: bytes.length, width: 200, height: 100 } }] as const;
  const image = (assetId: string, caption?: string): JSONContent => ({
    type: "image",
    attrs: { assetId, alt: "", title: null, width: 100, height: 50, ...(caption ? { caption } : {}) },
  });

  it("3a: a table keeps columns, widths, header rows, spans and nested blocks", () => {
    const inner = tableOf([cellOf("tableCell", p(t("deep")))]);
    const content = doc(
      tableOf(
        [cellOf("tableHeader", p(t("H1"))), cellOf("tableHeader", { type: "heading", attrs: { level: 1 }, content: [t("HH")] })],
        [cellOf("tableCell", p(t("a")), inner), cellOf("tableCell", p(t("b")))],
      ),
    );
    const bs = typstData(project(content), new Map(), plan).data.blocks;
    expect(bs).toHaveLength(1);
    const tb = bs[0] as Extract<TypstBlock, { kind: "table" }>;
    expect(tb.kind).toBe("table");
    expect(tb.columns).toBe(2);
    expect("colWidths" in tb).toBe(false);
    expect(tb.headerRows).toBe(1);
    expect(tb.rows[0].map((c) => [c.header, c.colspan, c.rowspan])).toEqual([[true, 1, 1], [true, 1, 1]]);
    expect((tb.rows[0][1].blocks[0] as TypstText).outlined).toBe(false);
    const nested = tb.rows[1][0].blocks;
    expect((nested[0] as TypstText).runs[0].text).toBe("a");
    expect((nested[1] as { kind: string }).kind).toBe("table");
    expect((tb.rows[1][0].blocks[0] as TypstText).firstLine).toBe(0);
  });

  it("3a2: merged cells, dragged widths and a header group that spans rows", () => {
    const merged = (attrs: Record<string, unknown>, ...content: JSONContent[]): JSONContent => ({ type: "tableHeader", attrs, content });
    const content = doc({
      type: "table",
      content: [
        { type: "tableRow", content: [merged({ rowspan: 2, colwidth: [96] }, p(t("A"))), merged({ colspan: 1, colwidth: [192] }, p(t("B")))] },
        { type: "tableRow", content: [merged({}, p(t("C")))] },
        { type: "tableRow", content: [cellOf("tableCell", p(t("x"))), cellOf("tableCell", p(t("y")))] },
      ],
    });
    const tb = typstData(project(content), new Map(), plan).data.blocks[0] as Extract<TypstBlock, { kind: "table" }>;
    expect(tb.colWidths).toEqual([72, 144]);
    expect(tb.rows[0][0].rowspan).toBe(2);
    expect(tb.headerRows).toBe(2);
  });

  it("3b: pictures give index, format, size, keepNext and the bytes in first-use order", () => {
    const assets = new Map([asset("p".repeat(64), "image/png", [1, 2, 3]), asset("j".repeat(64), "image/jpeg", [9, 8])]);
    const content = doc(image("p".repeat(64), "A caption"), image("j".repeat(64)), image("p".repeat(64)));
    const { data, images } = typstData(project(content), assets, plan);
    const [first, caption, second, third] = data.blocks;
    expect(first).toEqual({ kind: "image", index: 0, format: "png", width: 75, height: 37.5, keepNext: true });
    expect((caption as TypstText).runs).toEqual([{ text: "A caption", size: 11 }]);
    expect((caption as TypstText).align).toBe("center");
    expect(second).toMatchObject({ kind: "image", index: 1, format: "jpg", keepNext: false });
    expect(third).toMatchObject({ index: 2, format: "png" });
    expect(images.map((b) => Array.from(b))).toEqual([[1, 2, 3], [9, 8], [1, 2, 3]]);
  });

  const noted = (extra: Record<string, unknown> = {}, ids = ["x1", "x2", "x1"]) => {
    const pr = project(doc(...ids.map((id) => p(t(`Text ${id}.`), { type: "footnoteReference", attrs: { id } }))));
    pr.research = {
      sources: [],
      notes: [],
      footnotes: [
        { id: "x1", text: "Alpha note." },
        { id: "x2", text: "Beta note." },
      ],
    };
    pr.documentSettings = { ...extra };
    return pr;
  };

  it("3c: footnotes point at their entry once; a repeat is a plain superscript", () => {
    const { data } = typstData(noted(), new Map(), plan);
    const bs = data.blocks as TypstText[];
    expect(bs[0].runs).toEqual([{ text: "Text x1." }, { note: 1 }]);
    expect(bs[1].runs).toEqual([{ text: "Text x2." }, { note: 2 }]);
    expect(bs[2].runs).toEqual([{ text: "Text x1." }, { text: "1", sup: true }]);
    expect(data.notes).toEqual([
      { number: 1, paragraphs: [[{ text: "Alpha note." }]] },
      { number: 2, paragraphs: [[{ text: "Beta note." }]] },
    ]);
  });

  it("3c2: per-section numbers restart as the model says, and note text keeps italics", () => {
    const pr = noted({ noteNumbering: "per-section" }, ["x1"]);
    pr.research!.sources = [{ id: "s", kind: "book", title: "A Book", authors: ["Jane Smith"], year: "2026" }];
    pr.research!.footnotes = [{ id: "x1", text: "", sourceId: "s", locator: "4" }];
    pr.entries.push({ ...pr.entries[0], id: "second", title: "", content: doc(p(t("Two"), { type: "footnoteReference", attrs: { id: "x1" } })) });
    pr.order = [pr.entries[0].id, "second"];
    const { data } = typstData(pr, new Map(), plan);
    expect(data.notes.map((n) => n.number)).toEqual([1]);
    const para = data.notes[0].paragraphs[0];
    expect(para.some((r) => r.italic && r.text === "A Book")).toBe(true);
    expect((data.blocks[1] as TypstText).runs.at(-1)).toEqual({ text: "1", sup: true });
  });

  it("3d: endnote mode has no notes and no note runs, and the Notes blocks follow the body", () => {
    const { data } = typstData(noted({ notes: "end" }), new Map(), plan);
    expect(data.notes).toEqual([]);
    expect(JSON.stringify(data.blocks)).not.toContain('"note"');
    const bs = data.blocks;
    const at = bs.findIndex((b) => b.kind === "pageBreak");
    expect(at).toBe(3);
    expect((bs[at + 1] as TypstText).runs).toEqual([{ text: "Notes", bold: true }]);
    expect((bs[at + 1] as TypstText).kind).toBe("heading");
    expect((bs[at + 2] as TypstText).runs).toEqual([{ text: "1", sup: true }, { text: ". " }, { text: "Alpha note." }]);
    expect((bs[at + 2] as TypstText).firstLine).toBe(0);
  });

  it("3e: the bibliography is entries in the model's order, or null", () => {
    const pr = noted({ bibliographyOrder: "type" });
    pr.research!.sources = [
      { id: "s", kind: "book", title: "A Book", authors: ["Jane Smith"], publisher: "Press", year: "2026" },
    ];
    pr.research!.footnotes = [{ id: "x1", text: "", sourceId: "s" }, { id: "x2", text: "Beta note." }];
    const withList = typstData(pr, new Map(), plan).data.bibliography!;
    expect(withList.title).toBe("Bibliography");
    expect(withList.entries[0]).toEqual({ heading: true, runs: [{ text: "Books" }] });
    expect(withList.entries[1].heading).toBe(false);
    expect(withList.entries[1].runs.some((r) => r.italic && (r.text ?? "").includes("A Book"))).toBe(true);
    expect(typstData(noted(), new Map(), plan).data.bibliography).toBeNull();
    pr.documentSettings = { bibliography: false };
    expect(typstData(pr, new Map(), plan).data.bibliography).toBeNull();
  });

  it("3f: the contents block sits after the title page or the title line, else first, and only when asked", () => {
    const content = doc({ type: "heading", attrs: { level: 1 }, content: [t("One")] }, p(t("x")), { type: "pageBreak" }, p(t("y")));
    const kinds = (pr: ExportProject) => typstData(pr, new Map(), plan).data.blocks.map((b) => b.kind);
    expect(kinds(project(content, { documentSettings: { toc: true } }))).toEqual(["contents", "heading", "paragraph", "pageBreak", "paragraph"]);
    expect(kinds(project(content, { documentSettings: { toc: false } }))).not.toContain("contents");
    // A project name that does not print takes no place; the essay template prints it, and the contents follow it.
    const titled = { ...project(content, { documentSettings: { toc: true } }), title: "Whole" };
    expect(kinds(titled)).toEqual(["contents", "heading", "paragraph", "pageBreak", "paragraph"]);
    expect(kinds({ ...titled, templateId: "essay" })).toEqual(["heading", "contents", "heading", "paragraph", "pageBreak", "paragraph"]);
    const chicago = project(doc(p(t("Title page")), { type: "pageBreak" }, { type: "heading", attrs: { level: 1 }, content: [t("One")] }), { documentSettings: { toc: true }, templateId: "chicago" });
    expect(kinds(chicago)).toEqual(["paragraph", "pageBreak", "contents", "heading", "pageBreak"]); // the model ends a Chicago first section with its own break
  });

  it("3f2: an APA Chicago paper keeps its contents after the title page", async () => {
    const pr = parityProject("chicago");
    pr.templateId = "apa";
    pr.research!.citationStyle = "apa";
    const { data } = typstData(await withApaFormatting(pr), new Map(), plan);
    expect(data.blocks.slice(0, 4).map((b) => b.kind)).toEqual(["paragraph", "pageBreak", "contents", "heading"]);
  }, 120_000);

  it("3f3: no typed heading, no contents block, whatever else would print", () => {
    const bare = doc(p(t("x"), { type: "footnoteReference", attrs: { id: "n" } }));
    for (const settings of [{ toc: true, notes: "end" as const }, { toc: true, bibliography: true, bibliographyScope: "all" as const }]) {
      const pr = project(bare, { documentSettings: settings });
      pr.research = { sources: [{ id: "s", kind: "book", title: "A Book", authors: [] }], notes: [], footnotes: [{ id: "n", text: "Note." }] };
      expect(typstData(pr, new Map(), plan).data.blocks.map((b) => b.kind)).not.toContain("contents");
    }
  });

  it("3i: the contents lists by the shared rule: a heading that is only a note is not outlined", () => {
    const pr = project(
      doc(
        { type: "heading", attrs: { level: 1 }, content: [t("Intro  words")] },
        { type: "heading", attrs: { level: 1 }, content: [{ type: "footnoteReference", attrs: { id: "n" } }] },
        { type: "heading", attrs: { level: 3 }, content: [t("Deep")] },
      ),
    );
    pr.research = { sources: [], notes: [], footnotes: [{ id: "n", text: "Note." }] };
    const [intro, note, deep] = bodyOf(typstData(pr, new Map(), plan).data.blocks);
    expect([intro.outlined, intro.plain]).toEqual([true, "Intro words"]);
    expect([note.outlined, note.plain]).toEqual([false, undefined]);
    expect([deep.outlined, deep.plain]).toEqual([false, undefined]);
  });

  it("3j: lowered text and the place of header words alone", () => {
    const pr = project(doc(p(t("H"), t("2", [{ type: "subscript" }]))), { documentSettings: { pageNumberPosition: "bottom-center" } });
    const { data } = typstData(pr, new Map(), plan);
    expect(bodyOf(data.blocks)[0].runs).toEqual([{ text: "H" }, { text: "2", sub: true }]);
    expect(data.settings.numbers.band).toEqual({ alone: true, side: "left" });
  });

  it("3f4: a section that opens with a page break leaves no empty page after the title page or where the body starts", () => {
    const br = { type: "pageBreak" };
    const kinds = (templateId: string, frontMatterEnd?: string) => {
      const pr = project(doc(p(t("Front"))), { templateId, documentSettings: { ...(frontMatterEnd ? { frontMatterEnd } : {}) } });
      const content = doc(br, p(t("Body")), br, br, p(t("After an empty page of the writer's own")));
      pr.entries.push({ ...entry("section", ""), id: "body", content });
      pr.order = [...pr.order, "body"];
      return typstData(pr, new Map(), plan).data.blocks.map((b) => b.kind);
    };
    const rest = ["paragraph", "pageBreak", "pageBreak", "paragraph"];
    expect(kinds("chicago")).toEqual(["paragraph", "pageBreak", ...rest]);
    expect(kinds("chicago", "body")).toEqual(["paragraph", "pageBreak", "bodyStart", ...rest]);
    expect(kinds("blank", "body")).toEqual(["paragraph", "bodyStart", ...rest]);
    // With neither, the break is the only one and stays.
    expect(kinds("blank")).toEqual(["paragraph", "pageBreak", ...rest]);
  });

  it("3g: bodyStart sits before the first body block, only when front matter is set", () => {
    const pr = project(doc(p(t("front"))));
    pr.entries.push({ ...pr.entries[0], id: "body", title: "", content: doc(p(t("body"))) });
    pr.order = [pr.entries[0].id, "body"];
    const kinds = (x: ExportProject) => typstData(x, new Map(), plan).data.blocks.map((b) => b.kind);
    expect(kinds(pr)).toEqual(["paragraph", "paragraph"]);
    pr.documentSettings = { frontMatterEnd: "body" };
    expect(kinds(pr)).toEqual(["paragraph", "bodyStart", "paragraph"]);
    pr.documentSettings = { frontMatterEnd: pr.entries[0].id };
    expect(kinds(pr)).toEqual(["paragraph", "paragraph"]);
  });

  it("3h: hostile text in a bibliography entry, a table cell and a note stays one plain run", () => {
    for (const s of hostileStrings) {
      const pr = noted({}, ["x1"]);
      pr.research!.sources = [{ id: "s", kind: "book", title: s, authors: [] }];
      pr.research!.footnotes = [{ id: "x1", text: s }, { id: "x2", text: "b" }];
      pr.entries[0].content = doc(p(t("a"), { type: "footnoteReference", attrs: { id: "x1" } }), tableOf([cellOf("tableCell", p(t(s)))]));
      pr.research!.footnotes = [{ id: "x1", text: "", sourceId: "s" }];
      pr.documentSettings = { bibliographyScope: "all" };
      const { data } = typstData(pr, new Map(), plan);
      const cellRun = ((data.blocks[1] as Extract<TypstBlock, { kind: "table" }>).rows[0][0].blocks[0] as TypstText).runs;
      expect(cellRun).toEqual([{ text: s }]);
      const entries = data.bibliography!.entries.filter((e) => !e.heading);
      expect(entries.some((e) => e.runs.some((r) => r.text?.includes(s)))).toBe(true);
      for (const e of data.bibliography!.entries) for (const r of e.runs) expect(Object.keys(r).every((k) => ["text", "italic"].includes(k))).toBe(true);
    }
  });
});

describe("typstData under APA (AP-21)", () => {
  const mark = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
  const apaProject = (): ExportProject => {
    const pr = project(doc(p(t("Nurseries are safe, she said"), mark("c1"), t("."))), { templateId: "apa" } as Partial<ExportProject>);
    pr.research = {
      sources: [{ id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Example Press", year: "2019" }],
      notes: [],
      footnotes: [{ id: "c1", text: "", sourceId: "ok", locator: "42" }],
      citationStyle: "apa",
    };
    return pr;
  };

  it("an APA project asks for the APA layout, the References title and a numbered first page", async () => {
    const formatted = await withApaFormatting(apaProject());
    const { data } = typstData(formatted, new Map(), plan);
    expect(data.layout).toEqual({ id: "apa", titlePageFirst: false, bibliographyTitle: "References" });
    expect(data.bibliography!.title).toBe("References");
    expect(data.notes).toEqual([]);
    // The in-text citation is plain body text, in the sentence, before the full stop.
    const body = (data.blocks[0] as TypstText).runs.map((r) => r.text ?? "").join("");
    expect(body).toBe("Nurseries are safe, she said (Okafor, 2019, p. 42).");
    expect((data.blocks[0] as TypstText).runs.some((r) => "note" in r)).toBe(false);
  }, 120_000);

  it("neither an APA nor a Chicago project prints a section's name", async () => {
    const pr = apaProject();
    const method = entry("section", "Method");
    pr.entries.push(method);
    pr.order = [...pr.order, method.id];
    expect(JSON.stringify(typstData(await withApaFormatting(pr), new Map(), plan).data.blocks)).not.toContain("Method");
    const chicago = project(doc(p(t("x"))));
    chicago.entries[0].title = "Introduction";
    expect(JSON.stringify(typstData(chicago, new Map(), plan).data.blocks)).not.toContain("Introduction");
  }, 120_000);

  it("a Chicago project's layout and list title are what they were", () => {
    const chicago = project(doc(p(t("x"))), { templateId: "chicago" } as Partial<ExportProject>);
    const { data } = typstData(chicago, new Map(), plan);
    expect(data.layout).toEqual({ id: "default", titlePageFirst: true, bibliographyTitle: "Bibliography" });
  });
});
