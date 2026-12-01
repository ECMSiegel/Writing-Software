import { expect, it } from "vitest";
import JSZip from "jszip";
import { documentBlocks } from "./document";
import { exportDocx } from "./docx";
import { createExportFixture } from "./export-fixtures";

// MY01 guard: the export fixture's blocks and its Word body must not change by accident.
// Later tasks that move or extend the export code keep these snapshots unchanged.
// A change on purpose updates the snapshot in the same task and says why in its notes.

it("export fixture: documentBlocks stay as recorded", () => {
  expect(documentBlocks(createExportFixture())).toMatchSnapshot();
});

it("export fixture: Word document.xml stays as recorded", async () => {
  const zip = await JSZip.loadAsync(await (await exportDocx(createExportFixture())).arrayBuffer());
  const xml = await zip.file("word/document.xml")!.async("string");
  expect(xml).toMatchSnapshot();
});
