import { describe, expect, it } from "vitest";
import { exportTemplateFile, parseDocumentSettingsPart, readTemplateFile, withoutRunningKeys } from "./templateFile";
import { defaultDocumentSettings } from "../research/types";
import { writingTemplates, type WritingTemplate } from "../templates";
import { buildProjectFromTemplate, templateFromProject } from "./buildProject";
import { validateProject } from "../model";

describe("running keys", () => {
  it("withoutRunningKeys returns a copy without them, keeps the rest, and leaves the input alone", () => {
    const part = { lineSpacing: 1, pageHeaderText: "Siegel", pageFooterText: "Draft", frontMatterEnd: "Contents", screenFont: "Georgia" };
    expect(withoutRunningKeys(part)).toEqual({ lineSpacing: 1 });
    expect(part.pageHeaderText).toBe("Siegel");
  });
});

const T: WritingTemplate = {
  id: "t1", name: "Thesis", description: "Chapters.", custom: true,
  settings: { ...defaultDocumentSettings },
  sections: [{ title: "Chapter 1", content: { type: "doc", content: [{ type: "paragraph" }] } }],
};
const wrap = (over: object) => JSON.stringify({ format: "personal-word-template", version: 1, template: T, ...over });

describe("template file", () => {
  it.each(["__proto__", "constructor"])(
    "refuses the settings key %s cleanly and stores nothing",
    (key) => {
      const text = `{"format":"personal-word-template","version":1,"template":{"name":"x","sections":[{"title":"a","content":{"type":"doc","content":[{"type":"paragraph"}]}}],"settings":{"${key}":1}}}`;
      let r: ReturnType<typeof readTemplateFile> | undefined;
      expect(() => { r = readTemplateFile(text); }).not.toThrow();
      expect(r?.ok).toBe(false);
    },
  );
  it("screenFont must be a safe family name, as validateProject needs", () => {
    expect(parseDocumentSettingsPart({ screenFont: "Source Sans 3" })).toEqual({ screenFont: "Source Sans 3" });
    expect(parseDocumentSettingsPart({ screenFont: "a;b" })).toBeNull();
    expect(parseDocumentSettingsPart({ screenFont: "x{y}" })).toBeNull();
  });
  it("refuses a file over 1 MB", () => {
    expect(readTemplateFile(wrap({}) + " ".repeat(1_000_001)).ok).toBe(false);
    expect(readTemplateFile(wrap({})).ok).toBe(true);
  });
  it("loads what the app saves as a template: a long name, a long section title and more than 200 sections", () => {
    const project = buildProjectFromTemplate("Long", { ...T, sections: Array.from({ length: 201 }, () => T.sections[0]) });
    project.entries[0].title = "t".repeat(201);
    validateProject(project);
    const r = readTemplateFile(exportTemplateFile(templateFromProject("n".repeat(70), project)));
    expect(r).toMatchObject({ ok: true, template: { name: "n".repeat(70) } });
    expect(r.ok && [r.template.sections.length, r.template.sections[0].title.length]).toEqual([201, 201]);
  });
  it("keeps the citation style through the file into a new project", () => {
    const apa = writingTemplates.find((x) => x.id === "apa")!;
    const r = readTemplateFile(exportTemplateFile(apa));
    expect(r.ok && r.template.citationStyle).toBe("apa");
    expect(r.ok && buildProjectFromTemplate("Paper", r.template).research?.citationStyle).toBe("apa");
  });
  it("opens a file without a citation style as before: Chicago", () => {
    const r = readTemplateFile(wrap({}));
    expect(r.ok && "citationStyle" in r.template).toBe(false);
    expect(r.ok && buildProjectFromTemplate("Paper", r.template).research?.citationStyle).toBeUndefined();
  });
  it("gives back every field the file holds", () => {
    const full: WritingTemplate = { ...T, citationStyle: "apa", settings: { ...defaultDocumentSettings, screenFont: "Georgia", pageHeaderText: "H", margins: { top: 1, right: 1, bottom: 1, left: 1 } } };
    const { id: _id, ...written } = JSON.parse(exportTemplateFile(full)).template as WritingTemplate;
    const r = readTemplateFile(exportTemplateFile(full));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const { id: _fresh, ...back } = r.template;
    expect(back).toEqual(written);
  });
  it.each([["apa7"]])("refuses the citation style %j", (citationStyle) => {
    const r = readTemplateFile(wrap({ template: { ...T, citationStyle } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(5);
  });
  it("gives the loaded template a new id and marks it custom", () => {
    const r = readTemplateFile(wrap({ template: { ...T, id: "chicago", custom: false } }));
    expect(r.ok && r.template.id).not.toBe("chicago");
    expect(r.ok && r.template.custom).toBe(true);
  });
  it.each([
    ["not JSON", "{"],
    ["another format", wrap({ format: "personal-word-look" })],
    ["a newer version", wrap({ version: 2 })],
    ["no sections", wrap({ template: { ...T, sections: [] } })],
    ["a section without a title", wrap({ template: { ...T, sections: [{ content: { type: "doc" } }] } })],
    ["content that is not a document", wrap({ template: { ...T, sections: [{ title: "x", content: { type: "image" } }] } })],
    ["settings of the wrong kind", wrap({ template: { ...T, settings: { ...T.settings, fontSize: "big" } } })],
    ["unknown settings", wrap({ template: { ...T, settings: { ...T.settings, evil: 1 } } })],
    ["an unknown paper", wrap({ template: { ...T, page: { paper: "a3" } } })],
    ["a page without a paper", wrap({ template: { ...T, page: { marginsLinked: false } } })],
    ["page margins with a side missing", wrap({ template: { ...T, page: { paper: "a4", margins: { top: 96 } } } })],
    ["a page that is not a page", wrap({ template: { ...T, page: "a4" } })],
    ["a blank font", wrap({ template: { ...T, settings: { ...T.settings, font: "  " } } })],
    ["a negative font size", wrap({ template: { ...T, settings: { ...T.settings, fontSize: -4 } } })],
    ["a huge line spacing", wrap({ template: { ...T, settings: { ...T.settings, lineSpacing: 1e9 } } })],
    ["a negative margin", wrap({ template: { ...T, settings: { ...T.settings, marginInches: -2 } } })],
    ["negative four-side margins", wrap({ template: { ...T, settings: { ...T.settings, margins: { top: -1, right: 1, bottom: 1, left: 1 } } } })],
    ["a section with no content list", wrap({ template: { ...T, sections: [{ title: "x", content: { type: "doc" } }] } })],
    ["a blank section title", wrap({ template: { ...T, sections: [{ title: "  ", content: T.sections[0].content }] } })],
    ["an unknown node", wrap({ template: { ...T, sections: [{ title: "x", content: { type: "doc", content: [{ type: "script" }] } }] } })],
    ["an unknown mark", wrap({ template: { ...T, sections: [{ title: "x", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "a", marks: [{ type: "evil" }] }] }] } }] } })],
    ["text directly under the document", wrap({ template: { ...T, sections: [{ title: "x", content: { type: "doc", content: [{ type: "text", text: "a" }] } }] } })],
  ])("refuses %s", (_n, text) => {
    const r = readTemplateFile(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(5);
  });
});

// Content the native save (store.rs validate_node) would refuse is refused here too.
describe("template content the Mac could not save", () => {
  const para = { type: "paragraph" };
  const cell = (attrs: Record<string, unknown> = {}) => ({ type: "tableCell", attrs, content: [para] });
  const row = (...cells: object[]) => ({ type: "tableRow", content: cells });
  const table = (...rows: object[]) => ({ type: "table", content: rows });
  const nest = (n: number): object => (n === 0 ? para : { type: "blockquote", content: [nest(n - 1)] });
  const withContent = (...blocks: object[]) =>
    wrap({ template: { ...T, sections: [{ title: "x", content: { type: "doc", content: blocks } }] } });
  it.each([
    ["60 nested quotes", withContent(nest(60))],
    ["a colspan of 99", withContent(table(row(cell({ colspan: 99 }))))],
    ["a rowspan of 0", withContent(table(row(cell({ rowspan: 0 }))))],
    ["a ragged table", withContent(table(row(cell(), cell()), row(cell())))],
    ["a negative column width", withContent(table(row(cell({ colwidth: [-1] }))))],
    ["a column width that is not a number", withContent(table(row(cell({ colwidth: ["x"] }))))],
    ["a column width that is not a list", withContent(table(row(cell({ colwidth: "x" }))))],
  ])("refuses %s", (_n, text) => {
    const r = readTemplateFile(text);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason.length).toBeGreaterThan(5);
  });
  it("accepts 40 nested quotes and a merged table whose spans fill the grid", () => {
    expect(readTemplateFile(withContent(nest(40))).ok).toBe(true);
    expect(readTemplateFile(withContent(table(row(cell({ colspan: 2, colwidth: [100, 120] })), row(cell(), cell())))).ok).toBe(true);
  });
  it("refuses 20000 nested quotes without throwing", () => {
    let text = JSON.stringify(para);
    for (let i = 0; i < 20000; i++) text = `{"type":"blockquote","content":[${text}]}`;
    let r: ReturnType<typeof readTemplateFile> | undefined;
    expect(() => { r = readTemplateFile(withContent().replace('"content":[]', `"content":[${text}]`)); }).not.toThrow();
    expect(r?.ok).toBe(false);
  });
});
