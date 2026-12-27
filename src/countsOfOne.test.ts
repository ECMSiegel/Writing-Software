import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { PaneFooter } from "./components/PaneFooter";
import { ImportPreview } from "./import/ImportPreview";
import { newProject } from "./model";
import { CslImportPreview } from "./research/CslImportPreview";
import { GoalsBlock } from "./settings/GoalsBlock";

// The dialogs note where the keyboard stood as they are made.
beforeAll(() => vi.stubGlobal("document", { activeElement: null }));
afterAll(() => vi.unstubAllGlobals());

const nothing = () => {};
const footer = (words: number, characters: number) =>
  renderToStaticMarkup(h(PaneFooter, { words, characters, items: ["words", "characters"] }));

describe("a count of one is said in the singular", () => {
  it("in the footer: words, characters and the tip over the words", () => {
    expect(footer(1, 1)).toContain('title="1 character">1 word</span><span>1 character</span>');
    expect(footer(2, 0)).toContain('title="0 characters">2 words</span><span>0 characters</span>');
  });

  it("over the sources to import", () => {
    const preview = (invalid: number) =>
      renderToStaticMarkup(
        h(CslImportPreview, {
          result: {
            sources: [{ kind: "book", title: "One", authors: [] }],
            existingSources: [],
            review: { exactDuplicates: [], possibleMatches: [] },
            skipped: { invalid },
            warnings: [],
          } as never,
          onCancel: nothing,
          onAdd: nothing,
        }),
      );
    expect(preview(1)).toContain("<p>1 source to add</p>");
    expect(preview(1)).toContain("<li>1 CSL item</li>");
    expect(preview(2)).toContain("<li>2 CSL items</li>");
  });

  it("over the writing to import", () => {
    const counts = (paragraphs: number) =>
      renderToStaticMarkup(
        h(ImportPreview, {
          preview: {
            filename: "a.txt",
            format: "Plain text",
            project: newProject("A"),
            counts: { paragraphs, images: 0, tables: 0, notes: 0 },
            warnings: [],
          } as never,
          busy: false,
          onCancel: nothing,
          onImport: nothing,
        }),
      ).replaceAll("\u00a0", " ");
    expect(counts(1)).toContain(">1 paragraph</span>");
    expect(counts(2)).toContain(">2 paragraphs</span>");
    // Thousands are marked, as in the footer.
    expect(counts(1004)).toContain(`>${(1004).toLocaleString()} paragraphs</span>`);
  });

  it("under the goals", () => {
    const baseline = (baselineWords: number) =>
      renderToStaticMarkup(
        h(GoalsBlock, {
          project: newProject("A"),
          goalScope: "manuscript",
          goalDay: "2026-12-24",
          baselineWords,
          onPatchGoal: nothing,
          onPatchGoalPreference: nothing,
        }),
      );
    expect(baseline(1)).toContain("Current baseline: 1 word on ");
    expect(baseline(2)).toContain("Current baseline: 2 words on ");
  });
});
