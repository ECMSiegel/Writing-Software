import { describe, expect, it } from "vitest";
import { getSchema, type JSONContent } from "@tiptap/core";
import { documentExtensions } from "../editor/extensions";
import { headingsOf } from "../editor/headings";
import { newProject, type Entry, type Project } from "../model";
import { contentsOf } from "./contents";

const schema = getSchema(documentExtensions());
const doc = (content: JSONContent[]): JSONContent => ({ type: "doc", content });
const node = (content: JSONContent) => schema.nodeFromJSON(content);
const text = (value: string): JSONContent => ({ type: "text", text: value });
const h = (level: number, value: string): JSONContent => ({
  type: "heading",
  attrs: { level },
  content: value ? [text(value)] : [],
});
const p = (value: string): JSONContent => ({ type: "paragraph", content: [text(value)] });

function projectWithSections(sections: { id: string; title: string; content: JSONContent[] }[]): Project {
  const project = newProject("Contents test");
  const template: Entry = project.entries[0];
  project.entries = sections
    .map(({ id, title, content }) => ({
      ...template,
      id,
      kind: "section" as const,
      title,
      content: doc(content),
    }))
    .reverse();
  project.order = sections.map(({ id }) => id);
  return project;
}

describe("contentsOf", () => {
  it("follows section order, keeps quote and list headings, and skips blank, deep, and table headings", () => {
    const project = projectWithSections([
      {
        id: "section-a",
        title: "Section title is not a contents item",
        content: [
          h(1, " First "),
          h(1, "   "),
          h(3, "Deep heading"),
          { type: "blockquote", content: [h(2, "Quoted heading")] },
          {
            type: "bulletList",
            content: [{ type: "listItem", content: [p("List text"), h(1, "Listed heading")] }],
          },
          {
            type: "table",
            content: [
              {
                type: "tableRow",
                content: [
                  { type: "tableHeader", content: [h(1, "Table header heading")] },
                  { type: "tableCell", content: [h(2, "Table body heading")] },
                ],
              },
            ],
          },
          h(2, "Last in first section"),
        ],
      },
      {
        id: "section-b",
        title: "Second section",
        content: [h(2, "First in second section")],
      },
    ]);

    const items = contentsOf(project);
    expect(items).toEqual([
      { entryId: "section-a", ordinal: 0, level: 1, text: "First" },
      { entryId: "section-a", ordinal: 1, level: 2, text: "Quoted heading" },
      { entryId: "section-a", ordinal: 2, level: 1, text: "Listed heading" },
      { entryId: "section-a", ordinal: 3, level: 2, text: "Last in first section" },
      { entryId: "section-b", ordinal: 0, level: 2, text: "First in second section" },
    ]);
  });

  it("matches headingsOf order and ordinals within each section", () => {
    const project = projectWithSections([
      {
        id: "section-a",
        title: "A",
        content: [
          h(1, "One"),
          { type: "blockquote", content: [h(2, "Two")] },
          {
            type: "table",
            content: [
              {
                type: "tableRow",
                content: [{ type: "tableCell", content: [h(1, "Skipped")] }],
              },
            ],
          },
        ],
      },
      { id: "section-b", title: "B", content: [h(2, "Three")] },
    ]);

    const items = contentsOf(project);
    for (const entry of project.entries) {
      const forEntry = items.filter((item) => item.entryId === entry.id);
      expect(forEntry).toEqual(
        headingsOf(node(entry.content)).map((heading, ordinal) => ({
          entryId: entry.id,
          ordinal,
          level: heading.level,
          text: heading.text,
        })),
      );
    }
  });

  it("agrees with headingsOf on missing and odd levels and on line breaks", () => {
    const br: JSONContent = { type: "hardBreak" };
    const content: JSONContent[] = [
      { type: "heading", content: [text("No attrs")] },
      { type: "heading", attrs: {}, content: [text("Empty attrs")] },
      { type: "heading", attrs: { level: null }, content: [text("Null level")] },
      { type: "heading", attrs: { level: 1.5 }, content: [text("Damaged level")] },
      { type: "heading", attrs: { level: 1 }, content: [text("Chapter One"), br, text("The Beginning")] },
      { type: "heading", attrs: { level: 1 }, content: [br, br] },
      h(2, "Last"),
    ];
    const items = contentsOf(projectWithSections([{ id: "section-a", title: "A", content }]));
    expect(items).toEqual([
      { entryId: "section-a", ordinal: 0, level: 1, text: "No attrs" },
      { entryId: "section-a", ordinal: 1, level: 1, text: "Empty attrs" },
      { entryId: "section-a", ordinal: 2, level: 1, text: "Chapter One The Beginning" },
      { entryId: "section-a", ordinal: 3, level: 2, text: "Last" },
    ]);
    expect(headingsOf(node(doc(content))).map(({ level, text }) => ({ level, text }))).toEqual(
      items.map(({ level, text }) => ({ level, text })),
    );
  });

  it("returns a new list for new entries or a new order", () => {
    const project = projectWithSections([
      { id: "section-a", title: "A", content: [h(1, "One")] },
      { id: "section-b", title: "B", content: [h(1, "Two")] },
    ]);
    const texts = (p: Project) => contentsOf(p).map((item) => item.text);
    expect(texts(project)).toEqual(["One", "Two"]);
    expect(texts({ ...project, order: ["section-b", "section-a"] })).toEqual(["Two", "One"]);
    expect(texts(project)).toEqual(["One", "Two"]);
    const entries = project.entries.map((e) => (e.id === "section-a" ? { ...e, content: doc([h(1, "Changed")]) } : e));
    expect(texts({ ...project, entries })).toEqual(["Changed", "Two"]);
  });

  it("returns the same array for unchanged entry and order references", () => {
    const project = projectWithSections([{ id: "section-a", title: "A", content: [h(1, "One")] }]);
    expect(contentsOf(project)).toBe(contentsOf(project));
  });
});
