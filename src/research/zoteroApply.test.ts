import { describe, expect, it } from "vitest";
import { applyZoteroOutcome } from "./zoteroApply";
import { newProject, validateProject } from "../model";
import { footnoteText } from "./citations";
import type { ResearchData, Source } from "./types";
import type { ZoteroRefreshInfo } from "./zotero";

const src = (id: string, extra: Partial<Source> = {}): Source => ({ id, kind: "book", title: `Title ${id}`, authors: ["Jo Doe"], year: "2001", ...extra });
const info = (extra: Partial<ZoteroRefreshInfo> = {}): ZoteroRefreshInfo => ({ mode: "full", version: 42, removedSourceIds: [], backSourceIds: [], ...extra });
const research = (extra: Partial<ResearchData> = {}): ResearchData => ({
  sources: [src("a"), src("b", { notInZotero: true }), src("c")],
  notes: [],
  footnotes: [],
  ...extra,
});

describe("applyZoteroOutcome", () => {
  it("sets the library version, marks removed sources and clears the flag on returned ones", () => {
    const next = applyZoteroOutcome(research(), info({ removedSourceIds: ["a"], backSourceIds: ["b"] }));
    expect(next.zoteroVersion).toBe(42);
    expect(next.sources.find((s) => s.id === "a")?.notInZotero).toBe(true);
    expect(next.sources.find((s) => s.id === "b")?.notInZotero).toBeUndefined();
    expect(next.sources.find((s) => s.id === "c")).toEqual(src("c"));
  });

  it("never deletes a source, note or footnote, and a cited source stays cited", () => {
    const data = research({
      footnotes: [{ id: "n1", text: "", sourceId: "a" }],
      notes: [{ id: "r1", kind: "quote", text: "text", sourceId: "a" }],
    });
    const next = applyZoteroOutcome(data, info({ removedSourceIds: ["a"] }));
    expect(next.sources).toHaveLength(3);
    expect(next.notes).toEqual(data.notes);
    expect(next.footnotes).toEqual(data.footnotes);
    expect(next.sources.some((s) => s.id === next.footnotes[0].sourceId)).toBe(true);
    expect(footnoteText(next.footnotes[0], next)).toContain("Title a");
  });

  it("gives a project that validateProject accepts", () => {
    const project = newProject("Zotero");
    project.research = research({ footnotes: [{ id: "n1", text: "", sourceId: "a" }] });
    project.research = applyZoteroOutcome(project.research, info({ removedSourceIds: ["a", "c"], backSourceIds: ["b"] }));
    expect(() => validateProject(project)).not.toThrow();
  });

  it("returns the same object for an unchanged outcome, even if ids are listed", () => {
    const data = research();
    expect(applyZoteroOutcome(data, info({ mode: "unchanged", version: 99, removedSourceIds: ["a"] }))).toBe(data);
    expect(data.zoteroVersion).toBeUndefined();
  });

  it("leaves the version alone when the outcome carries none", () => {
    const next = applyZoteroOutcome(research({ zoteroVersion: 7 }), info({ version: undefined, removedSourceIds: ["a"] }));
    expect(next.zoteroVersion).toBe(7);
    expect(next.sources.find((s) => s.id === "a")?.notInZotero).toBe(true);
  });

  it("does not change the input and ignores ids that are not sources", () => {
    const data = research();
    const copy = JSON.parse(JSON.stringify(data));
    const next = applyZoteroOutcome(data, info({ removedSourceIds: ["missing"], backSourceIds: ["missing2"] }));
    expect(data).toEqual(copy);
    expect(next.sources).toEqual(data.sources);
    expect(next.zoteroVersion).toBe(42);
  });
});
