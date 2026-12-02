import { describe, it, expect } from "vitest";
import { getSchema } from "@tiptap/core";
import { documentExtensions } from "./extensions";
import { paperGeometry, defaultPageLayout, TextFormat } from "./formatting";
import { newProject, validateProject } from "../model";
import { COLOUR_NAMES, COLOURS, contrast, isColourName, printColour, printHighlight } from "./colours";
describe("document formatting schema", () => {
  it("round trips typography, paragraph spacing, explicit page breaks and footnote ids", () => {
    const schema = getSchema(documentExtensions());
    const json = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { lineHeight: "2", spaceBefore: "6pt", spaceAfter: "12pt" },
          content: [
            {
              type: "text",
              text: "Text",
              marks: [
                {
                  type: "textFormat",
                  attrs: { fontFamily: "Arial, sans-serif", fontSize: "16pt" },
                },
              ],
            },
            { type: "footnoteReference", attrs: { id: "note-1" } },
          ],
        },
        { type: "pageBreak" },
      ],
    };
    const doc = schema.nodeFromJSON(json);
    expect(doc.firstChild?.attrs.lineHeight).toBe("2");
    expect(doc.firstChild?.firstChild?.marks[0].attrs.fontSize).toBe("16pt");
    expect(doc.firstChild?.lastChild?.attrs.id).toBe("note-1");
    expect(doc.lastChild?.type.name).toBe("pageBreak");
    expect(schema.nodeFromJSON(doc.toJSON()).eq(doc)).toBe(true);
  });
  it("clamps unsafe margins to the 0.25in--2in export range", () => {
    expect(paperGeometry({ ...defaultPageLayout, margin: 500 }).margin).toBe(
      192,
    );
    expect(paperGeometry({ ...defaultPageLayout, margin: 192 }).margin).toBe(
      192,
    );
    expect(paperGeometry({ ...defaultPageLayout, margin: 1 }).margin).toBe(24);
  });
  it("uses all four page margins for content geometry", () => {
    const legacy = paperGeometry(defaultPageLayout);
    expect(legacy.margins).toEqual({ top: 96, right: 96, bottom: 96, left: 96 });
    expect(legacy.contentWidth).toBe(816 - 192);
    const asymmetric = paperGeometry({
      ...defaultPageLayout,
      margins: { top: 48, right: 72, bottom: 120, left: 144 },
    });
    expect(asymmetric.margins).toEqual({ top: 48, right: 72, bottom: 120, left: 144 });
    expect(asymmetric.contentWidth).toBe(816 - 72 - 144);
    expect(asymmetric.contentHeight).toBe(1056 - 48 - 120);
  });
  it("keeps page separation fixed and defaults the continuous top gap to 32px", () => {
    expect(paperGeometry(defaultPageLayout).gap).toBe(32);
    expect(paperGeometry(defaultPageLayout).topGap).toBe(32);
    expect(paperGeometry({ ...defaultPageLayout, topGap: 0 }).topGap).toBe(0);
    expect(paperGeometry({ ...defaultPageLayout, topGap: 120 }).topGap).toBe(120);
    expect(paperGeometry({ ...defaultPageLayout, topGap: 120 }).gap).toBe(32);
  });
  it("rejects invalid topGap values in project validation", () => {
    const valid = newProject("Gap");
    expect(() => validateProject(valid)).not.toThrow();
    expect(() =>
      validateProject({ ...valid, pageLayout: { ...defaultPageLayout } }),
    ).not.toThrow();
    for (const topGap of [0, 32, 200])
      expect(() =>
        validateProject({ ...valid, pageLayout: { ...defaultPageLayout, topGap } }),
      ).not.toThrow();
    for (const topGap of [-1, 201, Number.NaN, Infinity, "32"])
      expect(() =>
        validateProject({ ...valid, pageLayout: { ...defaultPageLayout, topGap } }),
      ).toThrow("Invalid page settings.");
  });
});

describe("text colour and highlight (MY24)", () => {
  // The mark's attribute specs, called the way the editor calls them (no DOM in this test environment).
  type Spec = { default: unknown; parseHTML: (el: unknown) => unknown; renderHTML: (a: Record<string, unknown>) => Record<string, string> };
  const specs = (TextFormat.config.addAttributes as unknown as () => Record<string, Spec>).call({});
  const element = (attrs: Record<string, string>) => ({
    getAttribute: (n: string) => attrs[n] ?? null,
    style: {} as Record<string, string>,
  });
  it("adds color and highlight beside fontFamily and fontSize, both null by default", () => {
    expect(Object.keys(specs).sort()).toEqual(["color", "fontFamily", "fontSize", "highlight"]);
    expect(specs.color.default).toBeNull();
    expect(specs.highlight.default).toBeNull();
  });
  it("reads a colour name back from the page and writes it through light-dark tokens", () => {
    expect(specs.color.parseHTML(element({ "data-colour": "red" }))).toBe("red");
    expect(specs.highlight.parseHTML(element({ "data-highlight": "yellow" }))).toBe("yellow");
    const c = specs.color.renderHTML({ color: "red" });
    expect(c["data-colour"]).toBe("red");
    expect(c.style).toContain("light-dark(");
    const h = specs.highlight.renderHTML({ highlight: "yellow" });
    expect(h["data-highlight"]).toBe("yellow");
    expect(h.style).toContain("background-color: light-dark(");
    expect(specs.color.renderHTML({ color: null })).toEqual({});
    expect(specs.highlight.renderHTML({ highlight: null })).toEqual({});
  });
  it("ignores a colour name that is not on the palette", () => {
    expect(specs.color.parseHTML(element({ "data-colour": "chartreuse" }))).toBeNull();
    expect(specs.color.renderHTML({ color: "chartreuse" })).toEqual({});
    expect(specs.highlight.parseHTML(element({}))).toBeNull();
  });
  it("saves a mark with both attributes in the schema and keeps it on a round trip", () => {
    const schema = getSchema(documentExtensions());
    const json = {
      type: "doc",
      content: [
        {
          type: "paragraph",
          attrs: { textAlign: "justify" },
          content: [
            { type: "text", text: "marked", marks: [{ type: "textFormat", attrs: { color: "red", highlight: "yellow", fontSize: "14pt" } }] },
          ],
        },
      ],
    };
    const doc = schema.nodeFromJSON(json);
    const mark = doc.firstChild?.firstChild?.marks[0];
    expect(mark?.attrs.color).toBe("red");
    expect(mark?.attrs.highlight).toBe("yellow");
    expect(doc.firstChild?.attrs.textAlign).toBe("justify");
    expect(schema.nodeFromJSON(doc.toJSON()).eq(doc)).toBe(true);
  });
  it("has eight swatches, each readable on the light and the dark page", () => {
    expect(COLOUR_NAMES).toHaveLength(8);
    for (const name of COLOUR_NAMES) {
      expect(isColourName(name)).toBe(true);
      const c = COLOURS[name];
      expect(contrast(c.text.light, "#ffffff"), `${name} text on light page`).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.text.dark, "#202023"), `${name} text on dark page`).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#242428", c.highlight.light), `${name} highlight, light`).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#ededf0", c.highlight.dark), `${name} highlight, dark`).toBeGreaterThanOrEqual(4.5);
      expect(printColour(name)).toBe(c.text.light);
      expect(printHighlight(name)).toBe(c.highlight.light);
    }
    expect(printColour("nope")).toBeUndefined();
  });
});

describe("text-format font values agree with the model (MY62b)", () => {
  type Spec = { parseHTML: (el: unknown) => unknown; renderHTML: (a: Record<string, unknown>) => Record<string, string> };
  const specs = (TextFormat.config.addAttributes as unknown as () => Record<string, Spec>).call({});
  const families = [
    "Georgia", "Times New Roman", "宋体", "Mrs. Saint Delafield", "M+ 1p", "Font_Awesome", "AT&T Font", "Calibri (Body)",
    '"Source Sans 3", sans-serif', "'Noto Serif', serif",
    '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, "Noto Sans", sans-serif',
  ];
  const sizes = ["8pt", "12pt", "7.5pt", "10.5pt", "96pt", "0.5pt", "500pt", "1638pt", "16px", "1.2em", "120%", "medium", "x-large"];
  const hostile = [
    "x; background: url(https://evil.example/a.png)", "URL(https://evil.example)", "a{b}", "a}", "a\\b", "a<b>", "a\nb",
    "a\u0000b", "a\u007fb", "   ", "", 12, '12pt"x', "12pt'x",
  ];
  // What the model does to a mark with this one font value, and what the editor mark parses and renders for it.
  const modelFamily = (v: unknown) => {
    const p = newProject("Fonts");
    p.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "textFormat", attrs: { fontFamily: v } }] }] }] } as never;
    p.entries[0].text = "x";
    validateProject(p);
    return (p.entries[0].content as never as { content: { content: { marks: { attrs: { fontFamily: unknown } }[] }[] }[] }).content[0].content[0].marks[0].attrs.fontFamily;
  };
  const modelSize = (v: unknown) => {
    const p = newProject("Fonts");
    p.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "textFormat", attrs: { fontSize: v } }] }] }] } as never;
    p.entries[0].text = "x";
    validateProject(p);
    return (p.entries[0].content as never as { content: { content: { marks: { attrs: { fontSize: unknown } }[] }[] }[] }).content[0].content[0].marks[0].attrs.fontSize;
  };
  const cases: [string, unknown][] = [...families.map((v) => ["family", v] as [string, unknown]), ...sizes.map((v) => ["size", v] as [string, unknown]),
    ...hostile.flatMap((v) => [["family", v], ["size", v]] as [string, unknown][])];
  it("renders, parses and sanitises every value exactly as the model does", () => {
    const table: string[] = [];
    for (const [kind, v] of cases) {
      const attr = kind === "family" ? "fontFamily" : "fontSize";
      const css = kind === "family" ? "font-family" : "font-size";
      const kept = kind === "family" ? modelFamily(v) : modelSize(v);
      const rendered = specs[attr].renderHTML({ [attr]: v });
      const parsed = specs[attr].parseHTML({ style: { [attr]: v } });
      expect(kept === null || kept === v).toBe(true);
      expect(rendered, `${kind} ${JSON.stringify(v)} render`).toEqual(kept === null ? {} : { style: `${css}: ${v}` });
      expect(parsed, `${kind} ${JSON.stringify(v)} parse`).toBe(kept);
      table.push(`${kind}\t${JSON.stringify(v)}\t${kept === null ? "blank" : "keep"}`);
    }
    // The two quote-mark values are blanked as sizes only; a family may hold quotes.
    expect(table.filter((r) => r.endsWith("keep"))).toHaveLength(families.length + sizes.length + 2);
  });
  it("leaves a document that holds only safe values as the same object", () => {
    const p = newProject("Fonts");
    p.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "x", marks: [{ type: "textFormat", attrs: { fontFamily: "Georgia", fontSize: "12pt" } }] }] }] } as never;
    p.entries[0].text = "x";
    const content = p.entries[0].content;
    const before = JSON.stringify(p);
    validateProject(p);
    expect(p.entries[0].content).toBe(content);
    expect(JSON.stringify(p)).toBe(before);
  });
});
