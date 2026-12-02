import { expect, it } from "vitest";
import JSZip from "jszip";
import { newProject } from "../model";
import { defaultDocumentSettings } from "../research/types";
import { documentBlocks, type ExportProject } from "./document";
import { exportDocx } from "./docx";
import { para, text } from "./media-fixtures";

// MY68 guard: a block quote of two paragraphs, a centred line and a list, kept apart from
// createExportFixture so that fixture's snapshot keeps proving default output is unchanged.
function quoteFixture(): ExportProject {
  const project = newProject("Quote snapshot fixture");
  const centred = para(text("Centred title"));
  centred.attrs = { textAlign: "center" };
  project.documentSettings = { ...defaultDocumentSettings, firstLineIndent: true };
  project.entries[0].content = {
    type: "doc",
    content: [
      centred,
      para(text("Body before the quote.")),
      { type: "blockquote", content: [para(text("Quoted one.")), para(text("Quoted two."))] },
      { type: "bulletList", content: [{ type: "listItem", content: [para(text("A list item"))] }] },
      para(text("Body after.")),
    ],
  } as never;
  return project;
}

it("quote fixture: documentBlocks stay as recorded", () => {
  expect(documentBlocks(quoteFixture()).blocks).toMatchSnapshot();
});

it("quote fixture: Word document.xml stays as recorded", async () => {
  const zip = await JSZip.loadAsync(await (await exportDocx(quoteFixture())).arrayBuffer());
  expect(await zip.file("word/document.xml")!.async("string")).toMatchSnapshot();
});
