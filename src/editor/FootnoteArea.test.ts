import { describe, it, expect, vi } from "vitest";
import React from "react";
import { Editor } from "@tiptap/core";
import { documentExtensions } from "./extensions";
import { useSectionNotes } from "./useSectionNotes";
import { renderToStaticMarkup } from "react-dom/server";
import { newProject, entry, type Project } from "../model";
import { FootnoteBlock, noteAreaLabel, type FootnoteNote } from "./FootnoteArea";
import { footnoteParts } from "../research/citations";
import { Cite } from "../research/Cite";
import { VersionPages } from "../history/VersionPages";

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

  it("Cite stays the one place that turns parts into <em>", () => {
    expect(renderToStaticMarkup(React.createElement(Cite, { parts: [{ text: "A" }, { text: "B", italic: true }] }))).toBe("<span>A</span><em>B</em>");
  });
});

it("labels the editor note area according to the placement setting", () => {
  expect(noteAreaLabel()).toBe("Footnotes");
  expect(noteAreaLabel("foot")).toBe("Footnotes");
  expect(noteAreaLabel("end")).toBe("Notes");
});

describe("an empty footnote of a section drawn before its editor is there (Scroll through sections)", () => {
  it("is not taken for a new one: its box stays closed; one added afterwards still opens", async () => {
    // No DOM library: React draws nothing here, it only runs the hook and its effects.
    const events = { addEventListener() {}, removeEventListener() {} };
    vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
    vi.stubGlobal("window", { ...events, HTMLIFrameElement: class {} });
    const container = { ...events, nodeType: 1, nodeName: "DIV", tagName: "DIV", ownerDocument: { ...events, nodeType: 9 } };
    const { createRoot } = await import("react-dom/client");
    const reference = (id: string) => ({ type: "footnoteReference", attrs: { id } });
    const section = (...ids: string[]) =>
      new Editor({ element: null, extensions: documentExtensions(), content: { type: "doc", content: [{ type: "paragraph", content: ids.map(reference) }] } });

    for (const old of [["kept-1"], []]) {
      const editor = section(...old);
      const footnotes: FootnoteNote[] = [...old, "added-" + old.length].map((id, i) => ({ id, number: i + 1, text: "", citation: [], editable: true, sourced: false }));
      let open: string | null = null;
      let redraw = () => {};
      function Body() {
        // As KeptSectionBody: no editor on the first draw, then one from a layout effect.
        const [shown, setShown] = React.useState<Editor | null>(null);
        const [, setTick] = React.useState(0);
        redraw = () => setTick((tick) => tick + 1);
        React.useLayoutEffect(() => setShown(editor), []);
        open = useSectionNotes({
          editor: shown, itemId: "s" + old.length, footnotes, restartPerSection: false, layout: { mode: "continuous" } as never,
          geometry: {} as never, paperRef: { current: null }, pages: 1,
        }).editingNote;
        return null;
      }
      const root = createRoot(container as never);
      await React.act(async () => root.render(React.createElement(Body)));
      expect(open, `${old.length} old notes`).toBeNull();
      editor.commands.insertContentAt(1, reference("added-" + old.length));
      await React.act(async () => redraw());
      expect(open).toBe("added-" + old.length);
      await React.act(async () => root.unmount());
      editor.destroy();
    }
    vi.unstubAllGlobals();
  });
});
