import { describe, it, expect } from "vitest";
import {
  changedSettings,
  editorSettings,
  exportSettings,
} from "./documentSettingsDefaults";
import { defaultDocumentSettings } from "./types";

describe("document settings fallbacks", () => {
  it("fills in what a project has not stored the same way for the page and the exports", () => {
    expect(editorSettings(undefined)).toEqual(defaultDocumentSettings);
    expect(exportSettings(undefined)).toEqual(defaultDocumentSettings);
    const stored = { pageNumbers: false };
    expect(editorSettings(stored).font).toBe("serif");
    expect(editorSettings(stored)).toEqual(exportSettings(stored));
    expect(editorSettings(stored).pageNumbers).toBe(false);
  });
  it("changedSettings keeps only the differing keys", () => {
    expect(changedSettings(defaultDocumentSettings, { ...defaultDocumentSettings, fontSize: 11 })).toEqual({ fontSize: 11 });
  });
  it("survives a JSON round trip as a partial object", () => {
    expect(JSON.parse(JSON.stringify({ pageNumbers: true }))).toEqual({ pageNumbers: true });
  });
});

import { newProject, validateProject } from "../model";

it("a partial documentSettings survives project validation and JSON", () => {
  const p = newProject("Partial");
  p.documentSettings = { pageNumbers: false };
  validateProject(p);
  const copy = JSON.parse(JSON.stringify(p));
  validateProject(copy);
  expect(copy.documentSettings).toEqual({ pageNumbers: false });
});
