import { expect, it } from "vitest";
import { exportDocx } from "./docx";
import { codeFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

const count = (s: string, needle: string) => s.split(needle).length - 1;
const codeParagraph = (xml: string) => {
  const ps = xml.match(/<w:p>[\s\S]*?<\/w:p>|<w:p [\s\S]*?<\/w:p>/g) ?? [];
  return ps.find((p) => p.includes("indented by a tab")) ?? "";
};

it("a code block is written as lines: breaks, a tab, preserved leading spaces", async () => {
  const { document } = await wordParts(await exportDocx(codeFixture()));
  const p = codeParagraph(document);
  expect(p).not.toBe("");
  for (const t of p.match(/<w:t[ >][^<]*<\/w:t>/g) ?? []) {
    expect(t).not.toContain("\n");
    expect(t).not.toContain("\t");
  }
  expect(count(p, "<w:br/>")).toBe(4);
  expect(count(p, "<w:tab/>")).toBe(1);
  expect(p).toContain('<w:t xml:space="preserve">    four spaces</w:t>');
});

it("soft hyphen and no-break hyphen become Word elements; a no-break space stays a character", async () => {
  const { document } = await wordParts(await exportDocx(codeFixture()));
  expect(count(document, "<w:softHyphen/>")).toBe(1);
  expect(count(document, "<w:noBreakHyphen/>")).toBe(1);
  expect(document).toContain("non breaking");
  expect(document).not.toContain("­");
  expect(document).not.toContain("‑");
});
