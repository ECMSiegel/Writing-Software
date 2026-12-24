import { describe, expect, it } from "vitest";
import { W, importDocx, p, r } from "./docxTestKit"; // also installs the parser stand-in
import { validateProject } from "../model";
import type { JSONContent } from "@tiptap/react";

const align = (val: string) => `<w:vertAlign w:val="${val}"/>`;
const runs = (content: JSONContent) => (content.content![0].content ?? []).map((n) => [n.text ?? n.type, (n.marks ?? []).map((m) => m.type)]);
const comments = (count: number) => ({
  "word/comments.xml": `<w:comments xmlns:w="${W}">${Array.from({ length: count }, (_, i) => `<w:comment w:id="${i}">${p(r("Note"))}</w:comment>`).join("")}</w:comments>`,
});

describe("Word's raised and lowered text (D8)", () => {
  it("a run's vertAlign gives the mark, baseline gives none", async () => {
    const body = p(r("x"), r("2", align("superscript")), r(" H"), r("2", align("subscript")), r("O", align("baseline")));
    const draft = await importDocx({ body });
    expect(runs(draft.project.entries[0].content)).toEqual([
      ["x", []], ["2", ["superscript"]], [" H", []], ["2", ["subscript"]], ["O", []],
    ]);
    // Saved and opened again: the model's check of saved text keeps the marks.
    const reopened = JSON.parse(JSON.stringify(draft.project));
    validateProject(reopened);
    expect(reopened.entries[0].content).toEqual(draft.project.entries[0].content);
  });

  it("a character style's vertAlign is not read", async () => {
    const styles = `<w:style w:type="character" w:styleId="Up"><w:rPr>${align("superscript")}</w:rPr></w:style>`;
    const draft = await importDocx({ body: p(r("body", '<w:rStyle w:val="Up"/>')), styles });
    expect(runs(draft.project.entries[0].content)).toEqual([["body", []]]);
  });

  it("a footnote reference run with its own vertAlign is still a bare note", async () => {
    const draft = await importDocx({
      body: p(r("x"), `<w:r><w:rPr>${align("superscript")}</w:rPr><w:footnoteReference w:id="1"/></w:r>`),
      footnotes: `<w:footnote w:id="1">${p(r("The note."))}</w:footnote>`,
    });
    expect(runs(draft.project.entries[0].content)).toEqual([["x", []], ["footnoteReference", []]]);
  });
});

describe("Word's comments (D9)", () => {
  it.each([[1, "1 comment came in; 1 could not be placed on words."], [2, "2 comments came in; 2 could not be placed on words."]])("%i with no range", async (count, warning) => {
    const draft = await importDocx({ body: p(r("x")), extra: comments(count) });
    expect(draft.warnings).toContain(warning);
    expect(draft.project.annotations).toHaveLength(count);
  });

  it("says nothing without comments", async () => {
    for (const extra of [undefined, comments(0)]) {
      const draft = await importDocx({ body: p(r("x")), extra });
      expect(draft.warnings.filter((w) => /comment/i.test(w))).toEqual([]);
    }
  });
});
