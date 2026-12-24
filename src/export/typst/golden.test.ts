// A rich test project that uses every feature of the feature table (PLAN-TY), turned into the engine's data.
// The result is kept in `src-tauri/src/typst_export/fixtures/rich.json`, which the cargo test
// `rich_document_compiles_and_every_text_is_found` compiles. With UPDATE_TYPST_GOLDEN=1 this test writes the
// file instead of comparing with it.
import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { JSONContent } from "@tiptap/react";
import { newProject } from "../../model";
import type { ExportProject } from "../document";
import { imageAssets, PNG_ID } from "../media-fixtures";
import { hostileStrings } from "./hostileStrings";
import { PARITY_SIDEBAR_NAMES, PARITY_TITLE, parityFacts, parityProject } from "../parityFixture";
import { typstData } from "./data";
import type { FontPlan, TypstBlock, TypstCell, TypstData, TypstRun, TypstText } from "./types";

const GOLDEN = "src-tauri/src/typst_export/fixtures/rich.json";
const plan: FontPlan = { body: "Times New Roman", mono: "Courier New", runFamily: () => null };

// One hostile string for each text-bearing place (each is carried as plain text, never as markup).
const H = {
  note: hostileStrings[0], // #read("/etc/passwd")
  bibliography: hostileStrings[1], // #import ... *
  cell: hostileStrings[2], // $x^2$
  caption: hostileStrings[3], // *not bold*
  heading: hostileStrings[10], // = not a heading
  listItem: hostileStrings[11], // - not a list
  code: hostileStrings[15], // #{ panic("boom") }
  header: hostileStrings[16], // #eval("1+1")
  title: hostileStrings[17], // #image("/etc/hosts")
};

const t = (text: string, marks?: JSONContent["marks"]): JSONContent => ({ type: "text", text, ...(marks ? { marks } : {}) });
const p = (...content: JSONContent[]): JSONContent => ({ type: "paragraph", content });
const mark = (type: string) => [{ type }];
const ref = (id: string): JSONContent => ({ type: "footnoteReference", attrs: { id } });
const cell = (type: "tableHeader" | "tableCell", attrs: Record<string, unknown>, ...content: JSONContent[]): JSONContent => ({ type, attrs, content });
const row = (...cells: JSONContent[]): JSONContent => ({ type: "tableRow", content: cells });
const li = (...content: JSONContent[]): JSONContent => ({ type: "listItem", content });

function richProject(): ExportProject {
  const pr = newProject("Rich") as ExportProject;
  pr.title = H.title;
  pr.templateId = "essay"; // the template that prints the project's name, so the hostile title stays covered
  pr.entries[0].title = "";
  pr.entries[0].content = {
    type: "doc",
    content: [
      p(t("Front matter, before the body starts.")),
      { type: "pageBreak" },
    ],
  };
  pr.entries.push({
    ...pr.entries[0],
    id: "body",
    title: "",
    content: {
      type: "doc",
      content: [
        { type: "heading", attrs: { level: 1 }, content: [t(H.heading)] },
        p(
          t("Plain, "),
          t("bold", mark("bold")),
          t(", "),
          t("italic", mark("italic")),
          t(", "),
          t("underlined", mark("underline")),
          t(" and "),
          t("struck", mark("strike")),
          t(". A tab\there and a break"),
          { type: "hardBreak" },
          t("after it."),
        ),
        p(t("First note"), ref("n1"), t(" then a second"), ref("n2"), t(" and the first again"), ref("n1"), t(".")),
        { type: "heading", attrs: { level: 2 }, content: [t("A second level heading")] },
        { type: "bulletList", content: [li(p(t(H.listItem))), li(p(t("Second bullet")))] },
        { type: "orderedList", content: [li(p(t("First step"))), li(p(t("Second step")))] },
        { type: "blockquote", content: [p(t("A quoted paragraph of the block quote."))] },
        { type: "codeBlock", content: [t(`line one\n\tindented ${H.code}`)] },
        {
          type: "table",
          content: [
            row(cell("tableHeader", { colspan: 2 }, p(t("Merged header"))), cell("tableHeader", {}, p(t("Third")))),
            row(
              cell("tableCell", {}, p(t(H.cell))),
              cell("tableCell", {}, p(t("Outer cell")), { type: "table", content: [row(cell("tableCell", {}, p(t("Nested cell"))))] }),
              cell("tableCell", {}, p(t("Plain cell"))),
            ),
          ],
        },
        { type: "image", attrs: { assetId: PNG_ID, alt: "", title: null, width: 100, height: 50, caption: H.caption } },
        { type: "heading", attrs: { level: 1 }, content: [t("Other scripts")] },
        p(t("שלום עולם")),
        p(t("عليكم")),
        p(t("Καλημέρα κόσμε")),
        p(t("Привет, мир")),
      ],
    },
  });
  pr.order = [pr.entries[0].id, "body"];
  pr.research = {
    sources: [{ id: "s1", kind: "book", title: H.bibliography, authors: ["Jane Smith"], publisher: "Press", year: "2026" }],
    notes: [],
    footnotes: [
      { id: "n1", text: H.note },
      { id: "n2", text: "", sourceId: "s1", locator: "4" },
    ],
  };
  pr.documentSettings = {
    toc: true,
    frontMatterEnd: "body",
    pageNumbers: true,
    pageHeaderText: H.header,
    bibliography: true,
    bibliographyScope: "all",
  };
  return pr;
}

const rich = () => typstData(richProject(), imageAssets(), plan);

/** Every run of the data, wherever it sits. */
function allRuns(data: TypstData): TypstRun[] {
  const runs: TypstRun[] = [];
  const inBlock = (b: TypstBlock) => {
    if (b.kind === "table") b.rows.forEach((r) => r.forEach((c: TypstCell) => c.blocks.forEach(inBlock)));
    else if ("runs" in b) runs.push(...b.runs);
  };
  data.blocks.forEach(inBlock);
  data.notes.forEach((n) => n.paragraphs.forEach((para) => runs.push(...para)));
  data.bibliography?.entries.forEach((e) => runs.push(...e.runs));
  return runs;
}

describe("the rich test project", () => {
  it("uses every kind of block and run of the data", () => {
    const { data, images } = rich();
    const kinds = new Set<string>();
    const visit = (b: TypstBlock) => {
      kinds.add(b.kind);
      if (b.kind === "table") b.rows.forEach((r) => r.forEach((c) => c.blocks.forEach(visit)));
    };
    data.blocks.forEach(visit);
    for (const k of ["paragraph", "heading", "code", "pageBreak", "image", "table", "contents", "bodyStart"]) expect(kinds.has(k), k).toBe(true);
    const runs = allRuns(data);
    for (const key of ["bold", "italic", "underline", "strike", "tab", "br", "note"] as const) expect(runs.some((r) => key in r), key).toBe(true);
    expect(data.blocks.some((b) => b.kind === "table" && b.rows.some((r) => r.some((c) => c.colspan === 2)))).toBe(true);
    expect(data.notes).toHaveLength(2);
    expect(data.bibliography).not.toBeNull();
    expect(images).toHaveLength(1);
    const langs = new Set((data.blocks.filter((b) => "lang" in b) as TypstText[]).map((b) => b.lang));
    for (const l of ["en", "he", "ar", "el", "ru"]) expect(langs.has(l as TypstText["lang"]), l).toBe(true);
    expect(data.blocks.some((b) => "marker" in b && (b as TypstText).marker === "• ")).toBe(true);
    expect(data.blocks.some((b) => "marker" in b && (b as TypstText).marker === "1. ")).toBe(true);
    expect(data.blocks.some((b) => "indentLeft" in b && (b as TypstText).indentLeft === 36 && (b as TypstText).lineSpacing === 1)).toBe(true);
  });

  it("carries each hostile string as plain text in its own place", () => {
    const { data } = rich();
    const exact = (place: string, needle: string) => {
      const hits = allRuns(data).filter((r) => r.text === needle);
      const inCode = data.blocks.some((b) => b.kind === "code" && b.text?.includes(needle));
      expect(hits.length + (inCode ? 1 : 0), place).toBeGreaterThanOrEqual(1);
    };
    exact("note", H.note);
    exact("heading", H.heading);
    exact("list item", H.listItem);
    exact("table cell", H.cell);
    exact("image caption", H.caption);
    exact("code block", H.code);
    // The title is the first heading; the header text is a setting; the bibliography entry holds the title of a source.
    expect((data.blocks[0] as TypstText).runs).toEqual([{ text: H.title, bold: true }]);
    expect(data.meta.title).toBe(H.title);
    expect(data.settings.numbers.headerText).toBe(H.header);
    expect(allRuns(data).some((r) => r.text === H.bibliography || (r.text ?? "").includes(H.bibliography))).toBe(true);
    // No run ever holds markup the data module made up: every key is a known one.
    const known = new Set(["text", "bold", "italic", "underline", "strike", "sup", "sub", "size", "color", "highlight", "font", "tab", "br", "note"]);
    for (const r of allRuns(data)) expect(Object.keys(r).every((k) => known.has(k))).toBe(true);
  });

  it("matches the golden file the cargo test compiles", () => golden(GOLDEN, rich().data));
});

/** The file holds `data` as it is now; with UPDATE_TYPST_GOLDEN=1 it is written instead. */
function golden(file: string, data: object) {
  const text = JSON.stringify(data, null, 1);
  if (process.env.UPDATE_TYPST_GOLDEN === "1") writeFileSync(file, text);
  else expect(text).toBe(readFileSync(file, "utf8"));
}

// The three parity projects, with what every file must print of them, for `tests_parity.rs` (the template reads none of `facts`).
describe("the parity projects", () => {
  it.each(["blank", "screenplay", "chicago"] as const)("%s matches the golden file the cargo test compiles", (which) => {
    const facts = { ...parityFacts[which], title: PARITY_TITLE, sidebar: PARITY_SIDEBAR_NAMES };
    golden(`src-tauri/src/typst_export/fixtures/parity-${which}.json`, { ...typstData(parityProject(which), new Map(), plan).data, facts });
  });
});
