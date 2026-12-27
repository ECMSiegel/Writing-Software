import { test, expect, type Page } from "@playwright/test";
import JSZip from "jszip";

// The writer's way to what src/import/docxShownWords.test.ts proves on a stand-in: the engine's own XML reader, the
// bundled import, the preview, and the page.
const DOCX = "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
const NS =
  'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
  'xmlns:mc="http://schemas.openxmlformats.org/markup-compatibility/2006" ' +
  'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" ' +
  'xmlns:w16se="http://schemas.microsoft.com/office/word/2015/wordml/symex"';
const run = (text: string, rPr = "") => `<w:r>${rPr ? `<w:rPr>${rPr}</w:rPr>` : ""}<w:t xml:space="preserve">${text}</w:t></w:r>`;
const para = (inside: string, pPr = "") => `<w:p>${pPr ? `<w:pPr>${pPr}</w:pPr>` : ""}${inside}</w:p>`;
const heading = '<w:pStyle w:val="Heading1"/>';

async function choose(page: Page, body: string, footnotes = "") {
  const zip = new JSZip();
  const part = (name: string, root: string, inside: string) => zip.file(name, `<?xml version="1.0" encoding="UTF-8"?><w:${root} ${NS}>${inside}</w:${root}>`);
  part("word/document.xml", "document", `<w:body>${body}</w:body>`);
  part("word/footnotes.xml", "footnotes", footnotes);
  part(
    "word/styles.xml",
    "styles",
    '<w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/></w:style>' +
      '<w:style w:type="character" w:styleId="Strong"><w:name w:val="Strong"/><w:rPr><w:b/></w:rPr></w:style>',
  );
  part(
    "word/numbering.xml",
    "numbering",
    '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num>',
  );
  await page.goto("/");
  await page.locator("#import-writing-text").setInputFiles({ name: "shown.docx", mimeType: DOCX, buffer: await zip.generateAsync({ type: "nodebuffer" }) });
}
const confirm = (page: Page) => page.getByRole("dialog", { name: "Import writing" }).getByRole("button", { name: "Import", exact: true }).click();

test("a Word file's bold heading word stays bold, and its footnote says all that Word shows", async ({ page }) => {
  const emoji =
    '<w:r><mc:AlternateContent><mc:Choice Requires="w16se"><w16se:symEx w16se:char="1F642"/></mc:Choice>' +
    '<mc:Fallback><w:t xml:space="preserve"> 🙂</w:t></mc:Fallback></mc:AlternateContent></w:r>';
  const note = para(`<w:r><w:t>New</w:t><w:br/><w:t>York</w:t></w:r><w:moveTo>${run(" moved")}</w:moveTo>${emoji}`);
  const table = `<w:tbl><w:tr><w:tc>${para(run("In a table"))}</w:tc></w:tr></w:tbl>`;
  await choose(
    page,
    para(run("Loud", '<w:rStyle w:val="Strong"/>') + run(" harbour"), heading) +
      para(`<w:dir w:val="rtl">${run("Within a direction")}</w:dir><w:r><w:footnoteReference w:id="1"/></w:r>`),
    `<w:footnote w:id="1">${note}${table}</w:footnote>`,
  );
  await confirm(page);

  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor.locator("h1")).toHaveText("Loud harbour");
  await expect(editor.locator("h1 strong")).toHaveText("Loud");
  await expect(editor.locator("h1")).toHaveCSS("font-weight", "400");
  await expect(editor.locator("h1 strong")).toHaveCSS("font-weight", "700");
  await expect(editor).toContainText("Within a direction");
  await expect(page.locator(".page-footnotes")).toContainText(/New\s+York moved 🙂\s*In a table/);
});

test("a Word file with a numbered heading and an equation on its own line comes in, and both losses are said", async ({ page }) => {
  await choose(
    page,
    para(run("Harbour"), `${heading}<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>`) +
      para(run("As follows:")) +
      "<m:oMathPara><m:oMath><m:r><m:t>x2</m:t></m:r></m:oMath></m:oMathPara>",
  );
  const warnings = page.locator(".import-warnings");
  await expect(warnings).toContainText("Heading numbers that Word counts itself were not imported.");
  await expect(warnings).toContainText("Unsupported elements (such as equations or shapes) were omitted.");
  await confirm(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor.locator("h1")).toHaveText("Harbour");
  await expect(editor).not.toContainText("x2");
});

test("a table row deleted under Track Changes stays out of a Word file's writing, and the preview says so", async ({ page }) => {
  const row = (text: string, trPr = "") => `<w:tr>${trPr && `<w:trPr>${trPr}</w:trPr>`}<w:tc>${para(run(text))}</w:tc></w:tr>`;
  await choose(page, `<w:tbl>${row("Current")}${row("Obsolete", '<w:del w:id="1" w:author="x"/>')}</w:tbl>` + para(run("Keep")));
  await expect(page.locator(".import-warnings")).toContainText("Document contains tracked changes");
  await expect(page.getByRole("dialog", { name: "Import writing" })).not.toContainText("Obsolete");
  await confirm(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor.locator("table tr")).toHaveText(["Current"]);
  await expect(editor).toContainText("Keep");
  await expect(editor).not.toContainText("Obsolete");
});
