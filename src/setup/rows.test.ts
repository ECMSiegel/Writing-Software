import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import { onScreenFace } from "../editor/documentFont";
import { defaultPageLayout, screenplayAttributes } from "../editor/formatting";
import { applyLayoutChange } from "../page/applyLayout";
import { marginUnitOf } from "../page/margins";
import type { StoredDocumentSettings } from "../research/documentSettingsDefaults";
import { copyScreenTypeface, exportTypeface, screenTypeface } from "../settings/defs/documentLook";
import { layoutOf, lineSpacingOptions, marginPresets, paragraphsOf, withDocumentSettings, withParagraphs, withTypeface, type ParagraphsMode } from "./rows";

const bare = (): Project => ({ ...newProject("Rows"), documentSettings: undefined, pageLayout: undefined });
const modes: ParagraphsMode[] = ["indent", "space", "none"];

describe("layoutOf", () => {
  it("is the project's own layout, or the writing page's default: continuous view with the project's margin", () => {
    const own = { ...defaultPageLayout, zoom: 130 };
    expect(layoutOf({ ...bare(), pageLayout: own })).toBe(own);
    expect(layoutOf(bare())).toEqual({ ...defaultPageLayout, margin: 96 });
    expect(layoutOf({ ...bare(), documentSettings: { marginInches: 1.5 } }).margin).toBe(144);
  });

  it("keeps the view and the margins of a project with no layout when its paper is picked", () => {
    const p: Project = { ...bare(), documentSettings: { marginInches: 1.5 } };
    const out = applyLayoutChange(p, { ...layoutOf(p), paper: "a4" });
    expect(out.pageLayout).toEqual({ ...defaultPageLayout, mode: "continuous", paper: "a4", margin: 144 });
    expect(out.documentSettings).toBe(p.documentSettings); // no export margin is written
  });
});

describe("paragraphs", () => {
  it("reads the stored look first, then the indent flag", () => {
    expect(paragraphsOf(undefined)).toBe("none");
    expect(paragraphsOf({})).toBe("none");
    expect(paragraphsOf({ firstLineIndent: true })).toBe("indent");
    expect(paragraphsOf({ firstLineIndent: true, paragraphLook: "space" })).toBe("space");
    expect(paragraphsOf({ firstLineIndent: false, paragraphLook: "indent" })).toBe("indent");
  });

  it("writes each choice so that it reads back, from any starting choice", () => {
    for (const from of modes)
      for (const to of modes)
        expect(paragraphsOf(withParagraphs(withParagraphs(bare(), from), to).documentSettings)).toBe(to);
  });

  it("stores exactly what each choice needs", () => {
    const spaced = withParagraphs(bare(), "space");
    expect(spaced.documentSettings).toStrictEqual({ paragraphLook: "space", firstLineIndent: false });
    expect(withParagraphs(spaced, "indent").documentSettings).toStrictEqual({ paragraphLook: "indent", firstLineIndent: true });
    expect(withParagraphs(spaced, "none").documentSettings).toStrictEqual({ firstLineIndent: false });
  });
});

describe("withDocumentSettings", () => {
  it("stores only the patched key on a project with no document settings (HS10)", () => {
    const out = withDocumentSettings(bare(), { pageNumbers: true });
    expect(out.documentSettings).toStrictEqual({ pageNumbers: true });
  });

  it("keeps the other settings, and removes the keys asked for", () => {
    const p = { ...bare(), documentSettings: { fontSize: 11, pageNumberStyle: "n-of-total" as const } };
    const out = withDocumentSettings(p, {}, ["pageNumberStyle"]);
    expect(out.documentSettings).toStrictEqual({ fontSize: 11 });
    expect(p.documentSettings.pageNumberStyle).toBe("n-of-total"); // the input is not changed
  });
});

// Who has the screenplay's tools (the style list, Tab through the styles) after a change of typeface.
// `onScreenFace` answers "mono" exactly when they are there.
describe("withTypeface", () => {
  const paragraph = (attrs?: Record<string, unknown>) => ({ type: "paragraph", ...(attrs && { attrs }), content: [{ type: "text", text: "Words." }] });
  const project = (templateId: string | undefined, block: object, stored?: StoredDocumentSettings): Project => {
    const p = bare();
    return { ...p, templateId, documentSettings: stored, entries: [{ ...p.entries[0], content: { type: "doc", content: [paragraph(), block] } }] };
  };
  const quoted = (style: string) => ({ type: "blockquote", content: [paragraph({ paragraphStyle: style })] });
  const screenplays: Record<string, (stored?: StoredDocumentSettings) => Project> = {
    "the Screenplay template, no style used": (stored) => project("screenplay", paragraph(), stored),
    "the Screenplay template, styles used": (stored) => project("screenplay", paragraph(screenplayAttributes("scene")), stored),
    "no template, a style used": (stored) => project(undefined, paragraph(screenplayAttributes("dialogue")), stored),
    "another template, a style used inside a quotation": (stored) => project("blank", quoted("character"), stored),
  };
  const others: Record<string, (stored?: StoredDocumentSettings) => Project> = {
    "no template, no style": (stored) => project(undefined, paragraph(), stored),
    "the Essay template": (stored) => project("essay", paragraph(), stored),
    "an imported caption, which is no screenplay style": (stored) => project("blank", paragraph({ paragraphStyle: "caption" }), stored),
  };

  // [stored, new face, what a screenplay stores, its tools, what any other project stores (it never has the tools)]
  type Line = [StoredDocumentSettings | undefined, string, StoredDocumentSettings, boolean, StoredDocumentSettings];
  const lines: Line[] = [
    [undefined, "serif", { font: "serif" }, false, { font: "serif" }],
    [undefined, "mono", { font: "mono" }, true, { font: "mono", screenFont: "serif" }],
    [{ font: "serif" }, "sans", { font: "sans" }, false, { font: "sans" }],
    [{ font: "serif" }, "mono", { font: "mono" }, true, { font: "mono", screenFont: "serif" }],
    [{ font: "mono" }, "serif", { font: "serif", screenFont: "mono" }, true, { font: "serif" }],
    [{ font: "mono" }, "Courier Prime", { font: "Courier Prime", screenFont: "mono" }, true, { font: "Courier Prime" }],
    [{ font: "mono" }, "mono", { font: "mono" }, true, { font: "mono", screenFont: "serif" }],
    [{ font: "serif", screenFont: "mono" }, "sans", { font: "sans", screenFont: "mono" }, true, { font: "sans" }],
    [{ font: "serif", screenFont: "mono" }, "serif", { font: "serif", screenFont: "mono" }, true, { font: "serif" }],
    [{ font: "serif", screenFont: "mono" }, "mono", { font: "mono" }, true, { font: "mono", screenFont: "serif" }],
    // The tools were turned off by hand: another face does not bring them back, Mono does (in a screenplay).
    [{ font: "mono", screenFont: "serif" }, "Georgia", { font: "Georgia" }, false, { font: "Georgia" }],
    [{ font: "mono", screenFont: "serif" }, "mono", { font: "mono" }, true, { font: "mono", screenFont: "serif" }],
    [{ font: "Georgia", screenFont: "sans" }, "serif", { font: "serif" }, false, { font: "serif" }],
  ];
  const cases = lines.flatMap(([stored, face, screenplay, tools, other]) => [
    ...Object.entries(screenplays).map(([who, make]) => ({ who, make, stored, face, want: screenplay, tools })),
    ...Object.entries(others).map(([who, make]) => ({ who, make, stored, face, want: other, tools: false })),
  ]);
  const tools = (p: Project) => onScreenFace(p.documentSettings) === "mono";

  it.each(cases)("$who, $stored, to $face", ({ make, stored, face, want, tools: has }) => {
    const p = make(stored);
    const out = withTypeface(p, face);
    expect(out.documentSettings).toStrictEqual(want);
    expect(tools(out)).toBe(has);
    expect(p.documentSettings).toStrictEqual(stored); // the input is not changed
  });

  // The old Settings rows, until Document setup replaces them (F10 deletes them and this case).
  it.each(cases)("the old rows agree: $who, $stored, to $face", ({ who, make, stored, face, want, tools: has }) => {
    const p = make(stored);
    expect(exportTypeface.project!.set(p, face).documentSettings).toStrictEqual(want);
    // Copy gives the page the typeface it has: a screenplay has the tools after it if it had them or is in Mono.
    const copied = copyScreenTypeface.project!.set(p, null);
    expect(copied.documentSettings?.font).toBe(stored?.font ?? "serif");
    expect(tools(copied)).toBe(who in screenplays && (stored?.font === "mono" || stored?.screenFont === "mono"));
    // The on-screen row leaves the page's typeface alone, and the tools go by the same rule.
    const screen = screenTypeface.project!.set(p, face);
    expect(screen.documentSettings?.font).toBe(stored?.font);
    expect(tools(screen)).toBe(has);
  });

  it("holds through one change after another", () => {
    for (const make of Object.values(screenplays)) {
      let p = make({ font: "mono" });
      for (const face of ["Georgia", "serif", "mono", "Courier Prime", "sans"]) expect(tools((p = withTypeface(p, face))), face).toBe(true);
      expect(tools(screenTypeface.project!.set(p, "today"))).toBe(true);
    }
    for (const make of Object.values(others)) {
      let p = make({ font: "sans" });
      for (const face of ["mono", "serif", "mono", "mono", "Georgia"]) expect(tools((p = withTypeface(p, face))), face).toBe(false);
      expect(p.documentSettings).toStrictEqual({ font: "Georgia" });
      expect(tools(screenTypeface.project!.set(make({ font: "mono" }), "today"))).toBe(false);
    }
  });

  it("refuses a blank value, which the project file would not open with", () => {
    const p = { ...bare(), documentSettings: { font: "serif" } };
    expect(withTypeface(p, "")).toBe(p);
    expect(withTypeface(p, "   ")).toBe(p);
  });
});

describe("margin presets", () => {
  it("offers the seven stored values in the paper's unit", () => {
    const stored = ["48", "72", "96", "120", "144", "168", "192"];
    const inches = marginPresets(marginUnitOf("letter"));
    expect(inches.map((o) => o.value)).toEqual(stored);
    expect(inches.map((o) => o.label)).toEqual(["0.5 in", "0.75 in", "1 in", "1.25 in", "1.5 in", "1.75 in", "2 in"]);
    const cm = marginPresets(marginUnitOf("a4"));
    expect(cm.map((o) => o.value)).toEqual(stored);
    expect(cm.map((o) => o.label)).toEqual(["1.27 cm", "1.91 cm", "2.54 cm", "3.18 cm", "3.81 cm", "4.45 cm", "5.08 cm"]);
  });
});

describe("line spacing", () => {
  it("offers Single, 1.15, 1.5 and Double, plus a stored value that is none of them", () => {
    const four = [
      { value: "1", label: "Single" },
      { value: "1.15", label: "1.15" },
      { value: "1.5", label: "1.5" },
      { value: "2", label: "Double" },
    ];
    expect(lineSpacingOptions(2)).toEqual(four);
    expect(lineSpacingOptions(1.3)).toEqual([...four, { value: "1.3", label: "1.3" }]);
  });
});
