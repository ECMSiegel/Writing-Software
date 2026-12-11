import { expect, it } from "vitest";
import { exportDocx } from "./docx";
import { bookFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

// WD-8: a page break followed by a paragraph is folded into that paragraph, so no blank line starts the page.
const paragraphs = (xml: string) => [...xml.matchAll(/<w:p>(?:(?!<\/w:p>)[\s\S])*<\/w:p>/g)].map((m) => m[0]);
const isEmpty = (p: string) => !/<w:t[ >]/.test(p.replace(/<w:t xml:space="preserve"><\/w:t>/g, "")) && !p.includes("<w:drawing") && !p.includes("fldChar");
const breaks = (p: string) => p.includes("<w:pageBreakBefore") || p.includes('<w:br w:type="page"/>');

it("no empty paragraph carries a page break, except the last of its Word section", async () => {
  const { document } = await wordParts(await exportDocx(bookFixture()));
  const list = paragraphs(document);
  const bad = list.filter((p) => isEmpty(p) && breaks(p) && !p.includes("<w:sectPr"));
  expect(bad).toEqual([]);
  // The paragraphs that followed a break now carry it: the contents title and the heading after the author's break.
  const carries = (text: string) => list.find((p) => p.includes(`>${text}</w:t>`) && !/pStyle w:val="TOC[12]"/.test(p))!;
  expect(carries("Contents")).toContain("<w:pageBreakBefore/>");
  expect(carries("After the page break")).toContain("<w:pageBreakBefore/>");
});

it("the empty break that closes a Word section is kept", async () => {
  const { document } = await wordParts(await exportDocx(bookFixture()));
  const kept = paragraphs(document).filter((p) => isEmpty(p) && breaks(p) && p.includes("<w:sectPr"));
  expect(kept.length).toBe(1);
});
