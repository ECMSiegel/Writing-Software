import { describe, it, expect } from "vitest";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { newProject, entry, type Project } from "../model";
import { FootnoteBlock, noteAreaLabel, type FootnoteNote } from "./FootnoteArea";
import { footnoteParts } from "../research/citations";
import { Cite } from "../research/Cite";
import { VersionPages } from "../history/VersionPages";
import { ReadView } from "../app/ReadView";

function withBookNote(): Project {
  const project = newProject("Notes");
  const section = entry("section", "One");
  section.content = {
    type: "doc",
    content: [{ type: "paragraph", content: [{ type: "footnoteReference", attrs: { id: "n1" } }] }],
  };
  project.entries = [section];
  project.order = [section.id];
  project.research = {
    sources: [{ id: "b", kind: "book", title: "Interior Chinatown", authors: ["Charles Yu"], publisher: "Pantheon Books", year: "2020" }],
    notes: [],
    footnotes: [{ id: "n1", text: "", sourceId: "b" }],
  };
  return project;
}

const noop = () => {};

describe("book titles are italic in note lists", () => {
  it("the editor's note area draws the title in <em>", () => {
    const project = withBookNote();
    const note: FootnoteNote = {
      id: "n1",
      number: 1,
      text: "",
      citation: footnoteParts(project.research!.footnotes[0], project.research!),
      editable: true,
      sourced: true,
    };
    const html = renderToStaticMarkup(React.createElement(FootnoteBlock, {
      notes: [note], className: "x", label: "Footnotes", editingId: null, onEdit: noop, onEditEnd: noop,
    }));
    expect(html).toContain("<em>Interior Chinatown</em>");
  });

  it("a version page draws the title in <em>", () => {
    const project = withBookNote();
    const html = renderToStaticMarkup(React.createElement(VersionPages, {
      version: project, name: "v", current: null, onRestore: noop, onRestoreEntry: noop, onClose: noop,
    }));
    expect(html).toContain("<em>Interior Chinatown</em>");
  });

  it("the Read view notes draw the title in <em>, in page and continuous view", () => {
    const project = withBookNote();
    for (const paged of [true, false]) {
      const html = renderToStaticMarkup(React.createElement(ReadView, {
        bibliography: [], citationContext: {}, download: noop, footnoteNumbers: { n1: 1 }, openEntry: noop,
        peekNote: () => null, project, reader: { font: "var(--ui-font)", size: 16, spacing: 1.5, paged } as any,
        resolveAsset: async () => null, sections: project.entries, setMode: noop, setReader: noop,
      }));
      expect(html).toContain("<em>Interior Chinatown</em>");
    }
  });

  it("Cite stays the one place that turns parts into <em>", () => {
    expect(renderToStaticMarkup(React.createElement(Cite, { parts: [{ text: "A" }, { text: "B", italic: true }] }))).toBe("<span>A</span><em>B</em>");
  });
});

it("labels the editor note area according to the placement setting", () => {
  expect(noteAreaLabel()).toBe("Footnotes");
  expect(noteAreaLabel("foot")).toBe("Footnotes");
  expect(noteAreaLabel("end")).toBe("Notes");
});
