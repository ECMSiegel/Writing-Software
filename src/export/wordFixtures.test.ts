import { expect, it } from "vitest";
import { exportDocx } from "./docx";
import { wordFixtures } from "./wordFixtures";
import { wordParts } from "./wordParts";
import { imageAssets } from "./media-fixtures";

it("has exactly the five fixture names", () => {
  expect(Object.keys(wordFixtures).sort()).toEqual(["book", "code", "links", "notes", "table"]);
});

for (const [name, build] of Object.entries(wordFixtures)) {
  it(`${name}: exports to a Word file with a body`, async () => {
    const blob = await exportDocx(build(), imageAssets());
    const parts = await wordParts(blob);
    expect(parts.document.startsWith("<?xml")).toBe(true);
    expect(parts.document).toContain("<w:body>");
  });
}

it("each fixture holds the content its gap class needs", async () => {
  const p = async (n: string) => wordParts(await exportDocx(wordFixtures[n](), imageAssets()));
  const code = await p("code");
  expect(code.document).toContain("indented by a tab");
  const book = await p("book");
  expect(book.endnotes).toContain("<w:endnote ");
  expect(book.document).toContain("TOC");
  const notes = await p("notes");
  expect(notes.footnotes).toContain("Second paragraph");
  const table = await p("table");
  expect(table.document).toContain("<w:tbl>");
  const links = await p("links");
  expect(links.document).toContain("<w:hyperlink");
  expect(links.document).toContain("<w:drawing>");
});
