import { describe, expect, it } from "vitest";
import { newProject, type Project } from "../model";
import { emptyResearch, type Source } from "./types";
import { showBibliography } from "./showBibliography";

const project = (templateId: string, research?: Project["research"]): Project => ({
  ...newProject("Test"),
  templateId,
  research,
});
const source = (): Source => ({ id: "s1", kind: "book", title: "A book", authors: [] });

describe("showBibliography", () => {
  it("is true for the chicago template with no sources", () => {
    expect(showBibliography(project("chicago"))).toBe(true);
  });
  it("is false for another template with no sources and no cited footnote", () => {
    expect(showBibliography(project("blank", { ...emptyResearch(), footnotes: [{ id: "f1", text: "plain" }] }))).toBe(false);
  });
  it("is true for another template with one source", () => {
    expect(showBibliography(project("blank", { ...emptyResearch(), sources: [source()] }))).toBe(true);
  });
  it("is true for another template with a footnote that has a sourceId", () => {
    expect(showBibliography(project("blank", { ...emptyResearch(), footnotes: [{ id: "f1", text: "x", sourceId: "s1" }] }))).toBe(true);
  });
});
