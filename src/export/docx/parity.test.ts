import JSZip from "jszip";
import { describe, expect, it, vi } from "vitest";
import { newProject } from "../../model";
import { defaultDocumentSettings, type DocumentSettings, type ResearchData } from "../../research/types";
import type { ExportProject } from "../document";
import { exportDocx } from "../docx";
// Installs the XML parser that Node lacks.
import "../../import/docxTestKit";
import { previewDocx } from "../../import/docxImport";
import { PARITY_SIDEBAR_NAMES, PARITY_TITLE, parityFacts, parityProject, type ParityCase } from "../parityFixture";

vi.setConfig({ testTimeout: 120_000 });

// `fail` forces the contents onto the path written without page numbers.
const layout = vi.hoisted(() => ({ fail: false }));
vi.mock("docx/layout", async (importOriginal) => {
  const real = await importOriginal<typeof import("docx/layout")>();
  return {
    ...real,
    layoutDocument: (...args: Parameters<typeof real.layoutDocument>) => {
      if (layout.fail) throw new Error("layout forced to fail");
      return real.layoutDocument(...args);
    },
  };
});

/** Every XML part of the packed file, by name. */
async function packed(project: ExportProject): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(await (await exportDocx(project)).arrayBuffer());
  const names = Object.keys(zip.files).filter((n) => n.endsWith(".xml"));
  return Object.fromEntries(await Promise.all(names.map(async (n) => [n, await zip.file(n)!.async("string")])));
}
const part = (files: Record<string, string>, re: RegExp) => Object.entries(files).filter(([n]) => re.test(n)).map(([, xml]) => xml).join("");

const paragraphs = (xml: string) => xml.match(/<w:p>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g) ?? [];
const decode = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
const textOf = (xml: string) => decode([...xml.matchAll(/<w:t(?: [^>]*)?>([^<]*)<\/w:t>/g)].map((m) => m[1]).join(""));
const styleOf = (p: string) => p.match(/<w:pStyle w:val="([^"]+)"\/>/)?.[1];
const runsOf = (p: string) => p.match(/<w:r>(?:(?!<\/w:r>)[\s\S])*<\/w:r>/g) ?? [];
const styleXml = (styles: string, id: string) => styles.match(new RegExp(`<w:style [^>]*w:styleId="${id}"[^>]*>[\\s\\S]*?</w:style>`))?.[0] ?? "";
/** An on/off property (`w:b`, `w:i`): the run's own word, else undefined. */
const flag = (xml: string, tag: string) => {
  const found = xml.match(new RegExp(`<w:${tag}(?: w:val="([^"]+)")?/>`));
  return found ? found[1] !== "false" && found[1] !== "0" : undefined;
};
const half = (xml: string) => xml.match(/<w:sz w:val="(\d+)"\/>/)?.[1];

/** The contents as written: each entry's whole text and level, and whether every entry shows a page number. */
function contentsIn(document: string) {
  const entries = paragraphs(document.match(/<w:sdt>[\s\S]*?<\/w:sdt>/)?.[0] ?? "").filter((p) => /^TOC\d$/.test(styleOf(p) ?? ""));
  return {
    list: entries.map((p) => ({
      level: Number(styleOf(p)!.slice(3)),
      // The page number is the text after the tab; the entry's words are all before it.
      text: textOf(p.split("<w:tab/>")[0]),
    })),
    numbered: entries.length > 0 && entries.every((p) => /PAGEREF _Toc\d+[^<]*<\/w:instrText><w:fldChar w:fldCharType="separate"\/><w:t[^>]*>\d+<\/w:t>/.test(p)),
  };
}

/** Both ways the contents is written, each against the same list. */
async function bothContents(project: ExportProject, want: { level: number; text: string }[]) {
  const numbered = contentsIn((await packed(project))["word/document.xml"]);
  expect(numbered.list, "contents with page numbers").toEqual(want);
  expect(numbered.numbered, "every entry has its page number").toBe(true);
  layout.fail = true;
  try {
    expect(contentsIn((await packed(project))["word/document.xml"]).list, "contents without page numbers").toEqual(want);
  } finally {
    layout.fail = false;
  }
}

describe.each(["blank", "screenplay", "chicago"] as ParityCase[])("Word parity: %s", (which) => {
  const facts = parityFacts[which];
  const made = packed(parityProject(which));

  it("P1: no section name in any part", async () => {
    const all = Object.values(await made).join("");
    for (const name of PARITY_SIDEBAR_NAMES) expect(all).not.toContain(name);
  });

  it("P2: the project-name line only where the template prints it, in a Title style that is no heading", async () => {
    const files = await made;
    const lines = paragraphs(files["word/document.xml"]).filter((p) => textOf(p) === PARITY_TITLE);
    expect(lines).toHaveLength(facts.titleLine ? 1 : 0);
    if (!facts.titleLine) return;
    expect(styleOf(lines[0])).toBe("Title");
    expect(lines[0]).toContain('w:before="0"');
    const styles = files["word/styles.xml"];
    expect(styles.match(/w:styleId="Title"/g)).toHaveLength(1);
    const title = styleXml(styles, "Title");
    expect(title).not.toContain("outlineLvl");
    expect([flag(title, "b"), half(title)]).toEqual([true, "24"]);
  });

  it("Contents stands after the title page, else after the title line, else first", async () => {
    const before = (await made)["word/document.xml"].split("<w:sdt>")[0];
    const want = which === "chicago" ? [undefined, "TOCHeading"] : facts.titleLine ? ["Title", "TOCHeading"] : ["TOCHeading"];
    expect(paragraphs(before).map(styleOf)).toEqual(want);
  });

  it("P4: the writer's raised and lowered words", async () => {
    const runs = paragraphs((await made)["word/document.xml"]).flatMap(runsOf);
    const raised = runs.flatMap((r) => {
      const script = r.match(/<w:vertAlign w:val="(superscript|subscript)"\/>/)?.[1];
      return script ? [{ text: textOf(r), script: script === "superscript" ? "sup" : "sub" }] : [];
    });
    expect(raised).toEqual(facts.raised);
  });

  it("P5, P6, P7: heading size, bold, italic and underline, in Word's heading styles with 9 pt above", async () => {
    const files = await made;
    const styles = files["word/styles.xml"];
    for (const want of facts.headings) {
      const p = paragraphs(files["word/document.xml"]).find((x) => styleOf(x) === `Heading${want.level}` && textOf(x) === want.text);
      expect(p, want.text).toBeDefined();
      expect(p).toContain('w:before="180"');
      const style = styleXml(styles, `Heading${want.level}`);
      const size = String((want.sizePt ?? 12) * 2);
      const bold = want.sizePt === null;
      expect([half(style), flag(style, "b")], `Heading${want.level} style`).toEqual([size, bold]);
      expect(style).toContain('w:before="180"');
      const drawn = runsOf(p!).map((r) => ({
        size: half(r) ?? half(style),
        bold: flag(r, "b") ?? flag(style, "b"),
        italic: !!flag(r, "i"),
        underline: r.includes('<w:u w:val="single"/>'),
        text: textOf(r),
      }));
      for (const run of drawn)
        expect(run, want.text).toEqual({
          size,
          // "Part A" is regular on a plain page but its "A" is the writer's bold.
          bold: bold || run.text === "A",
          italic: want.italic,
          underline: want.underline,
          text: run.text,
        });
    }
  });

  it("P6: a struck heading stays struck", async () => {
    const project = parityProject(which);
    const heading = (project.entries[1].content as { content: { content: { marks?: object[] }[] }[] }).content[0];
    heading.content[0].marks = [{ type: "strike" }];
    const p = paragraphs((await packed(project))["word/document.xml"]).find((x) => styleOf(x) === "Heading1" && textOf(x) === "Chapter One")!;
    expect(flag(p, "strike")).toBe(true);
  });

  it("P8: the header words alone at the top, the number at its own place", async () => {
    const files = await made;
    const header = part(files, /^word\/header\d*\.xml$/);
    const footer = part(files, /^word\/footer\d*\.xml$/);
    expect(textOf(header)).toBe(facts.headerBand.text);
    expect(header).toContain(`<w:jc w:val="${facts.headerBand.side}"/>`);
    expect(header).not.toContain("PAGE");
    expect(footer).toContain(">PAGE<");
    expect(footer).toContain('<w:jc w:val="right"/>');
    expect(footer).not.toContain("Siegel");
  });

  // Word's own endnotes print after the list; per-section notes are gathered before it.
  const [notes, bibliography] = facts.contents.slice(-2);
  it.each([
    ["Word's own endnotes", {}, [...facts.contents.slice(0, -2), bibliography, notes]],
    ["notes gathered", { noteNumbering: "per-section" } as Partial<DocumentSettings>, facts.contents],
  ])("P3, P9: contents with %s lists the shared list, in the order the file prints it", async (_name, over, want) => {
    await bothContents(parityProject(which, over), want);
    const document = (await packed(parityProject(which, over)))["word/document.xml"].replace(/<w:sdt>[\s\S]*?<\/w:sdt>/, "");
    const printed = paragraphs(document).filter((p) => /^Heading[12]$/.test(styleOf(p) ?? "")).map(textOf);
    expect(printed).toEqual(want.map((e) => e.text));
    // The two headings the export writes itself keep the body size under a 20 pt Heading 1.
    for (const name of ["Notes", "Bibliography"]) {
      const p = paragraphs(document).find((x) => styleOf(x) === "Heading1" && textOf(x) === name)!;
      expect(runsOf(p).map(half), name).toEqual(["24"]);
    }
  });
});

type Node = Record<string, unknown>;
const text = (value: string): Node => ({ type: "text", text: value });
const para = (...content: Node[]): Node => ({ type: "paragraph", content });
const heading = (...content: Node[]): Node => ({ type: "heading", attrs: { level: 1 }, content });
const ref: Node = { type: "footnoteReference", attrs: { id: "n" } };

/** One section, endnotes, contents on, no bibliography. */
function small(content: Node[], settings: Partial<DocumentSettings> = {}, research: Partial<ResearchData> = {}): ExportProject {
  const project: ExportProject = newProject("Small");
  project.entries[0].content = { type: "doc", content };
  project.research = { sources: [], notes: [], footnotes: [{ id: "n", text: "A note." }], ...research };
  project.documentSettings = { ...defaultDocumentSettings, notes: "end", toc: true, bibliography: false, ...settings };
  return project;
}
const level1 = (...texts: string[]) => texts.map((t) => ({ level: 1, text: t }));

describe("Word contents follows the shared list", () => {
  const nested = () =>
    small([
      heading(text("Intro")),
      { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [heading(text("CELL"))] }] }] },
      { type: "bulletList", content: [{ type: "listItem", content: [para(text("item")), heading(text("LIST"))] }] },
      { type: "blockquote", content: [heading(text("QUOTE"))] },
      heading(text("Notes")),
    ]);

  it("leaves a heading in a table cell out, in a style of its own", async () => {
    await bothContents(nested(), level1("Intro", "LIST", "QUOTE", "Notes"));
    const files = await packed(nested());
    const cell = paragraphs(files["word/document.xml"]).find((p) => textOf(p) === "CELL")!;
    expect(styleOf(cell)).toBe("TableHeading1");
    for (const level of [1, 2, 3, 4, 5, 6]) {
      const style = styleXml(files["word/styles.xml"], `TableHeading${level}`);
      expect(style, `TableHeading${level}`).toContain(`<w:basedOn w:val="Heading${level}"/>`);
      expect(style).toContain('<w:outlineLvl w:val="9"/>');
    }
  });

  it("lists a heading's words without its note number", async () => {
    const project = small([heading(text("Alpha"), ref, text("Beta")), heading(text("Cats & "), ref, text("<Dogs>"))], { noteNumbering: "per-section" });
    await bothContents(project, level1("AlphaBeta", "Cats & <Dogs>", "Notes"));
    // The words written into the library's entries are escaped: no bare "&" (Word would not open the file).
    expect((await packed(project))["word/document.xml"]).not.toMatch(/&(?!(amp|lt|gt|quot|apos);)/);
  });

  it("lists an APA heading without its citation", async () => {
    await bothContents(
      small(
        [heading(text("Method: "), ref), para(text("Body."))],
        {},
        {
          citationStyle: "apa",
          sources: [{ id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Press", year: "2019" }],
          footnotes: [{ id: "n", text: "", sourceId: "ok" }],
        },
      ),
      level1("Method:"),
    );
  });

  it("lists no heading that is only a note number or a citation, and keeps the page numbers", async () => {
    const bare = (): Node[] => [heading(text("Intro")), heading(ref)];
    const note = small(bare(), { noteNumbering: "per-section" });
    await bothContents(note, level1("Intro", "Notes"));
    const cited = small(bare(), {}, {
      citationStyle: "apa",
      sources: [{ id: "ok", kind: "book", title: "Nurseries", authors: ["Ada Okafor"], publisher: "Press", year: "2019" }],
      footnotes: [{ id: "n", text: "", sourceId: "ok" }],
    });
    await bothContents(cited, level1("Intro"));
    // Still printed, with the heading's look.
    for (const [project, words] of [[note, "1"], [cited, "(Okafor, 2019)"]] as const)
      expect(paragraphs((await packed(project))["word/document.xml"]).filter((p) => textOf(p) === words).map(styleOf)).toEqual(["TableHeading1"]);
  });

  it("writes a tab as a space in the list, and no soft hyphen", async () => {
    await bothContents(small([heading(text("One\ttwo")), heading(text("co\u00ADop"))]), level1("One two", "coop"));
  });

  it("comes back as it was when the file is opened here: headings, also in a table, with no size of their own", async () => {
    const blob = await exportDocx(small([heading(text("Intro")), { type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", content: [heading(text("CELL"))] }] }] }], { toc: false }));
    const { project } = await previewDocx(await blob.arrayBuffer(), "x.docx");
    const [intro, table] = project.entries[0].content.content!;
    const cell = table.content![0].content![0].content![0];
    for (const [node, words] of [[intro, "Intro"], [cell, "CELL"]] as const)
      expect(node).toMatchObject({ type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: words }] });
    expect(JSON.stringify([intro, cell])).not.toContain("fontSize");
  });

  it("keeps raised and lowered words inside a link", async () => {
    const linked = (value: string, script: string): Node => ({ ...text(value), marks: [{ type: script }, { type: "link", attrs: { href: "https://example.org" } }] });
    const document = (await packed(small([para(linked("up", "superscript"), linked("down", "subscript"))])))["word/document.xml"];
    const links = document.match(/<w:hyperlink [\s\S]*?<\/w:hyperlink>/g)?.join("") ?? "";
    expect(runsOf(links).map((r) => [textOf(r), r.match(/<w:vertAlign w:val="(\w+)"\/>/)?.[1]])).toEqual([["up", "superscript"], ["down", "subscript"]]);
  });

  it("prints no Notes page when there are no notes", async () => {
    const project = small([heading(text("Intro")), para(text("No note here."))]);
    await bothContents(project, level1("Intro"));
    expect(textOf((await packed(project))["word/document.xml"])).not.toContain("Notes");
  });
});
