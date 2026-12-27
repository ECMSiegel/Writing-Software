// "Page break before" on a paragraph inside a table cell: a cell holds no page break, and the file must still come in.
import { expect, it } from "vitest";
import { importDocx, p, r } from "./docxTestKit";

it("a paragraph set to Page break before inside a cell comes in without the break", async () => {
  const broken = `<w:p><w:pPr><w:pageBreakBefore/></w:pPr>${r("In the cell")}</w:p>`;
  const body = `<w:tbl><w:tblPr/><w:tr><w:tc><w:tcPr/>${broken}</w:tc></w:tr></w:tbl>` + broken + p(r("Keep"));
  const draft = await importDocx({ body });
  expect(draft.project.entries[0].text).toBe("In the cell\n\nIn the cell\nKeep"); // the break outside the table is an empty line
  expect(draft.project.entries[0].content.content!.map((b) => b.type)).toEqual(["table", "pageBreak", "paragraph", "paragraph"]);
});
