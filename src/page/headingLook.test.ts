// The page's typography (G5). The table below was written against the page as it was before `documentType`
// took those values over: it must read the same after, for every stored shape.
import { describe, expect, it } from "vitest";
import { defaultPageLayout, paperGeometry } from "../editor/formatting";
import { documentFontStack } from "../editor/documentFont";
import type { PageLayout } from "../editor/formatting";
import { layoutKeyOf, pageVars, type PageVarsInput } from "../editor/pageVars";
import { editorSettings, type StoredDocumentSettings } from "../research/documentSettingsDefaults";
import {
  documentType,
  headingLook,
  headingStyleOf,
  headingVars,
  installHeadingVars,
  projectType,
  shownSize,
  type HeadingStyle,
} from "./headingLook";

const TYPOGRAPHY = ["--document-font", "--document-size", "--document-line", "--document-indent", "--paragraph-margin"];

/** The typography keys that are there, as CSS reads them. A key that is absent stays absent. */
function typography(vars: object): Record<string, string> {
  return Object.fromEntries(
    Object.entries(vars).filter(([key]) => TYPOGRAPHY.includes(key)).map(([key, value]) => [key, String(value)]),
  );
}

/** The shell's input to `pageVars` for a project that stores `stored`. */
function input(stored: StoredDocumentSettings | undefined, layout: PageLayout = defaultPageLayout, headings: HeadingStyle = "plain"): PageVarsInput {
  const look = editorSettings(stored);
  return {
    layout,
    headings,
    geometry: paperGeometry(layout),
    defaultFont: documentFontStack(look.font),
    defaultSize: look.fontSize,
    shownTopGap: 0,
    sheets: 1,
    fitScale: 1,
    caretColourValue: null,
    selectionColourValue: null,
    documentSettings: stored,
  };
}

/** What the writing page sets (WriterShell's one call). */
const onThePage = (stored: StoredDocumentSettings | undefined) => pageVars(input(stored));

const SERIF = "Times New Roman, serif";
const plain = { "--document-font": SERIF, "--document-size": "12pt", "--document-line": "2", "--document-indent": "0.5in" };
const spaced = { "--document-indent": "0", "--paragraph-margin": "0 0 1em" };

const SHAPES: [string, StoredDocumentSettings | undefined, Record<string, string>][] = [
  ["nothing stored", undefined, plain],
  ["an empty record", {}, plain],
  ["first-line indent on", { firstLineIndent: true }, plain],
  ["first-line indent off", { firstLineIndent: false }, { ...plain, "--document-indent": "0" }],
  ["look indent", { paragraphLook: "indent" }, plain],
  ["look indent over indent on", { paragraphLook: "indent", firstLineIndent: true }, plain],
  ["look indent over indent off", { paragraphLook: "indent", firstLineIndent: false }, plain],
  ["look space", { paragraphLook: "space" }, { ...plain, ...spaced }],
  ["look space over indent on", { paragraphLook: "space", firstLineIndent: true }, { ...plain, ...spaced }],
  ["look space over indent off", { paragraphLook: "space", firstLineIndent: false }, { ...plain, ...spaced }],
  ["sans", { font: "sans" }, { ...plain, "--document-font": "Arial, sans-serif" }],
  ["serif", { font: "serif" }, plain],
  ["mono", { font: "mono" }, { ...plain, "--document-font": "Courier New, monospace" }],
  ["a chosen family", { font: "Georgia" }, { ...plain, "--document-font": '"Georgia", system-ui, sans-serif' }],
  ["a family with an on-screen face stored", { font: "serif", screenFont: "mono" }, plain],
  ["size 11", { fontSize: 11 }, { ...plain, "--document-size": "11pt" }],
  ["size 14.5", { fontSize: 14.5 }, { ...plain, "--document-size": "14.5pt" }],
  ["spacing 1", { lineSpacing: 1 }, { ...plain, "--document-line": "1" }],
  ["spacing 1.15", { lineSpacing: 1.15 }, { ...plain, "--document-line": "1.15" }],
  ["spacing 1.5", { lineSpacing: 1.5 }, { ...plain, "--document-line": "1.5" }],
  [
    "a Blank project",
    { font: "sans", lineSpacing: 1.5, firstLineIndent: false },
    { "--document-font": "Arial, sans-serif", "--document-size": "12pt", "--document-line": "1.5", "--document-indent": "0" },
  ],
  [
    "everything at once",
    { font: "mono", fontSize: 18, lineSpacing: 1, firstLineIndent: false, paragraphLook: "space", hyphenate: true },
    { "--document-font": "Courier New, monospace", "--document-size": "18pt", "--document-line": "1", ...spaced },
  ],
];

describe("the page's typography, shape by shape", () => {
  it.each(SHAPES)("%s", (_, stored, expected) => {
    expect(typography(onThePage(stored))).toStrictEqual(expected);
  });
});

describe("one helper for every sheet", () => {
  it.each(SHAPES)("%s reads the same as the page", (_, stored, expected) => {
    for (const style of ["plain", "chicago", "apa"] as const) {
      expect(typography(documentType(stored, style))).toStrictEqual(expected);
    }
  });

  it("gives the page the same heading keys", () => {
    const vars = onThePage({ fontSize: 14 }) as Record<string, unknown>;
    for (const [key, value] of Object.entries(headingVars("plain", 14))) expect(vars[key]).toBe(value);
  });

  const five = (size: [string, string, string], weight: string, before: string) => ({
    "--heading-1-size": size[0],
    "--heading-2-size": size[1],
    "--heading-3-size": size[2],
    "--heading-weight": weight,
    "--heading-space-before": before,
  });

  it("a Chicago project: body size and bold", () => {
    expect(projectType({ templateId: "chicago", documentSettings: { fontSize: 14 } })).toStrictEqual({
      "--document-font": SERIF,
      "--document-size": "14pt",
      "--document-line": "2",
      "--document-indent": "0.5in",
      ...five(["14pt", "14pt", "14pt"], "700", "9pt"),
    });
  });

  it("a Blank project: the plain sizes", () => {
    const vars = projectType({ templateId: "blank", documentSettings: { font: "mono", fontSize: 11, lineSpacing: 1.15 } });
    expect(vars).toMatchObject({
      "--document-font": "Courier New, monospace",
      "--document-size": "11pt",
      "--document-line": "1.15",
      ...five(["20pt", "16pt", "14pt"], "400", "9pt"),
    });
  });

  it("a project with nothing saved reads as the editor's fallbacks", () => {
    const look = editorSettings(undefined);
    expect(projectType({})).toStrictEqual({
      "--document-font": documentFontStack(look.font),
      "--document-size": `${look.fontSize}pt`,
      "--document-line": String(look.lineSpacing),
      "--document-indent": "0.5in",
      ...five(["20pt", "16pt", "14pt"], "400", "9pt"),
    });
  });

  it("the APA citation style makes APA headings on any template", () => {
    expect(projectType({ templateId: "chicago", research: { citationStyle: "apa" } })).toMatchObject(
      five(["12pt", "12pt", "12pt"], "700", "0pt"),
    );
  });

  it("paragraph look: indent, then spaced", () => {
    expect(documentType({ paragraphLook: "indent" }, "plain")["--document-indent"]).toBe("0.5in");
    const spacedVars = documentType({ paragraphLook: "space" }, "plain");
    expect(spacedVars["--document-indent"]).toBe("0");
    expect(spacedVars["--paragraph-margin"]).toBe("0 0 1em");
  });
});

describe("headingLook", () => {
  for (const bodyPt of [12, 14]) {
    it.each([1, 2, 3, 4, 5, 6])(`level %i at body ${bodyPt}`, (level) => {
      const plainSize = level === 1 ? 20 : level === 2 ? 16 : level === 3 ? 14 : bodyPt;
      expect(headingLook(level, "plain", bodyPt)).toStrictEqual({ sizePt: plainSize, spaceBeforePt: 9, bold: false });
      expect(headingLook(level, "chicago", bodyPt)).toStrictEqual({ sizePt: bodyPt, spaceBeforePt: 9, bold: true });
      expect(headingLook(level, "apa", bodyPt)).toStrictEqual({ sizePt: bodyPt, spaceBeforePt: 0, bold: true });
    });
  }

  it("says which style a project's headings take", () => {
    expect(headingStyleOf("chicago")).toBe("chicago");
    expect(headingStyleOf("blank", "apa")).toBe("apa");
    expect(headingStyleOf("chicago", "apa")).toBe("apa");
    expect(headingStyleOf("apa")).toBe("plain");
    expect(headingStyleOf("blank", "plain")).toBe("plain");
    expect(headingStyleOf(undefined)).toBe("plain");
  });

  it("puts the plain look on the root for a surface with no project variables", () => {
    const set: [string, string][] = [];
    installHeadingVars({ style: { setProperty: (name: string, value: string) => set.push([name, value]) } });
    expect(Object.fromEntries(set)).toStrictEqual(headingVars("plain", 12));
    expect(set).toHaveLength(5);
    expect(headingVars("plain", 12)).toStrictEqual({
      "--heading-1-size": "20pt",
      "--heading-2-size": "16pt",
      "--heading-3-size": "14pt",
      "--heading-weight": "400",
      "--heading-space-before": "9pt",
    });
  });

  const editorAt = (level: number | null, fontSize?: string) =>
    ({
      isActive: (name: string) => name === "heading" && level !== null,
      getAttributes: (name: string) => (name === "textFormat" ? { fontSize } : name === "heading" ? { level } : {}),
    }) as never;

  it("tells the Font size box the size that is drawn", () => {
    expect(shownSize(editorAt(1), "plain", 12)).toBe(20);
    expect(shownSize(editorAt(2), "plain", 12)).toBe(16);
    expect(shownSize(editorAt(3), "plain", 12)).toBe(14);
    expect(shownSize(editorAt(4), "plain", 12)).toBe(12);
    expect(shownSize(editorAt(1), "chicago", 13)).toBe(13);
    expect(shownSize(editorAt(1), "apa", 12)).toBe(12);
    expect(shownSize(editorAt(null), "plain", 11)).toBe(11);
    expect(shownSize(editorAt(1, "18pt"), "plain", 12)).toBe(18);
  });
});

describe("the layout key says when words may have moved", () => {
  const key = (
    stored: StoredDocumentSettings = {},
    layout: Partial<PageLayout> = {},
    headings: HeadingStyle = "plain",
    more: Partial<PageVarsInput> = {},
    above = [false, false],
  ) => {
    const page = { ...defaultPageLayout, ...layout };
    const vars = pageVars({ ...input(stored, page, headings), ...more });
    return layoutKeyOf(page, stored, vars, above);
  };

  it("is the same string for the same page", () => {
    expect(key()).toBe(key());
  });

  it.each<[string, string]>([
    ["Paragraph look: space between", key({ paragraphLook: "space" })],
    ["Paragraph look: first line, over no indent", key({ paragraphLook: "indent", firstLineIndent: false })],
    ["first-line indent off", key({ firstLineIndent: false })],
    ["Hyphenate words", key({ hyphenate: true })],
    ["the top gap", key({}, {}, "plain", { shownTopGap: 24 })],
    ["the top gap saved in the layout", key({}, { topGap: 24 })],
    ["line length", key({}, { lineLength: 70 })],
    ["heading looks: Chicago", key({}, {}, "chicago")],
    ["heading looks: APA", key({}, {}, "apa")],
    ["typeface", key({ font: "mono" })],
    ["size", key({ fontSize: 13 })],
    ["line spacing", key({ lineSpacing: 1 })],
    ["zoom", key({}, { zoom: 125 })],
    ["page view", key({}, { mode: defaultPageLayout.mode === "pages" ? "continuous" : "pages" })],
    ["paper", key({}, { paper: defaultPageLayout.paper === "a4" ? "letter" : "a4" })],
    ["margins", key({}, { margin: 144 })],
    ["the fitted scale", key({}, {}, "plain", { fitScale: 0.5 })],
    ["endnotes", key({ notes: "end" })],
    ["the top ruler", key({}, {}, "plain", {}, [true, false])],
    ["Focus mode without its bar", key({}, {}, "plain", {}, [false, true])],
  ])("changes with %s", (_, changed) => {
    expect(changed).not.toBe(key());
  });

  it("stays the same when typing adds a page", () => {
    expect(key({}, {}, "plain", { sheets: 2 })).toBe(key());
  });
});
