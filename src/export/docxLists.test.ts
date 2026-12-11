import { expect, it } from "vitest";
import { exportDocx } from "./docx";
import { tableFixture } from "./wordFixtures";
import { wordParts } from "./wordParts";

// WD-4: a list inside a table cell must have a numbering definition, or Word shows it without bullets.
it("every list used in document.xml has a numbering definition, also inside table cells", async () => {
  const parts = await wordParts(await exportDocx(tableFixture()));
  const used = [...parts.document.matchAll(/<w:numId w:val="(\d+)"/g)].map((m) => m[1]);
  expect(used.length).toBeGreaterThan(0);
  for (const id of used) expect(parts.numbering).toContain(`<w:num w:numId="${id}"`);
});
