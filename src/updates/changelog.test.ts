import { describe, expect, it } from "vitest";
import { changelogHighlights } from "./changelog";

const LOG = [
  "# Changelog",
  "",
  "## 0.5.0",
  "",
  "Intro text.",
  "",
  "### Highlights",
  "",
  "- A **bold** first point",
  "- A second point with `code` and [a link](x.md)",
  "",
  "### Details",
  "",
  "- Detail one",
  "",
  "## 0.4.0",
  "",
  "- Old one",
  "",
  "## 0.3.0",
  "",
  "### Highlights",
  "- Last section highlight",
].join("\n");

describe("changelogHighlights", () => {
  it("returns the plain bullet lines under ### Highlights", () => {
    expect(changelogHighlights("0.5.0", LOG)).toEqual(["A bold first point", "A second point with code and a link"]);
  });
  it("stops at the next ### heading, and at the end of the file", () => {
    expect(changelogHighlights("0.5.0", LOG)).not.toContain("Detail one");
    expect(changelogHighlights("0.3.0", LOG)).toEqual(["Last section highlight"]);
  });
  it("is null for a section with no highlights", () => {
    expect(changelogHighlights("0.4.0", LOG)).toBeNull();
  });
  it("is null for a missing version", () => {
    expect(changelogHighlights("9.9.9", LOG)).toBeNull();
  });
  it("is null when the heading has no bullets", () => {
    expect(changelogHighlights("1.0.0", "## 1.0.0\n\n### Highlights\n\nJust prose.\n\n### Other\n- x")).toBeNull();
  });
  it("does not read a Highlights heading that belongs to another version", () => {
    expect(changelogHighlights("0.4.0", LOG)).toBeNull();
  });
});
