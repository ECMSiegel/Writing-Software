// D9: the import preview of a Word file, with all five counts (four-digit ones among them) and its warnings.
// Also the small Word files tests/import-word-comments.spec.ts imports.
import { expect, type Page } from "@playwright/test";
import JSZip from "jszip";
import type { LookSurface } from "./types";

const NS = [
  ["w", "http://schemas.openxmlformats.org/wordprocessingml/2006/main"],
  ["r", "http://schemas.openxmlformats.org/officeDocument/2006/relationships"],
  ["wp", "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"],
  ["a", "http://schemas.openxmlformats.org/drawingml/2006/main"],
].map(([prefix, url]) => `xmlns:${prefix}="${url}"`).join(" ");
const PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

export const run = (text: string) => `<w:r><w:t xml:space="preserve">${text}</w:t></w:r>`;
export const para = (...runs: string[]) => `<w:p>${runs.join("")}</w:p>`;
const reference = (id: number) => `<w:r><w:commentReference w:id="${id}"/></w:r>`;
/** Comment `id` on these runs. */
export const on = (id: number, ...runs: string[]) =>
  `<w:commentRangeStart w:id="${id}"/>${runs.join("")}<w:commentRangeEnd w:id="${id}"/>${reference(id)}`;
export const comment = (id: number, text: string, author = "Ann") =>
  `<w:comment w:id="${id}" w:author="${author}">${para(run(text))}</w:comment>`;

export async function wordFile(body: string, comments: string[], extra: Record<string, string | [string, "base64"]> = {}) {
  const zip = new JSZip();
  zip.file("word/document.xml", `<w:document ${NS}><w:body>${body}</w:body></w:document>`);
  zip.file("word/comments.xml", `<w:comments ${NS}>${comments.join("")}</w:comments>`);
  for (const [name, data] of Object.entries(extra)) {
    if (typeof data === "string") zip.file(name, data);
    else zip.file(name, data[0], { base64: true });
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

/** 1,000 and some paragraphs, 1,000 notes, an image, a table, three comments (one with no words) and a tracked change. */
export async function longWordFile() {
  const picture = `<w:r><w:drawing><wp:inline><wp:extent cx="95250" cy="95250"/><wp:docPr id="1" name="p"/>` +
    `<a:graphic><a:graphicData><a:blip r:embed="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;
  const notes = Array.from({ length: 1000 }, (_, i) => i + 1);
  const body = [
    para(on(0, run("Harbour"))),
    para(on(1, run("tide")), `<w:commentRangeStart w:id="2"/><w:commentRangeEnd w:id="2"/>${reference(2)}`),
    para(`<w:ins>${run("added")}</w:ins>`),
    para(picture),
    `<w:tbl><w:tr><w:tc>${para(run("cell"))}</w:tc></w:tr></w:tbl>`,
    ...notes.map((n) => para(run("line"), `<w:r><w:footnoteReference w:id="${n}"/></w:r>`)),
  ].join("");
  return wordFile(body, [0, 1, 2].map((id) => comment(id, `Note ${id}`)), {
    "word/footnotes.xml": `<w:footnotes ${NS}>${notes.map((n) => `<w:footnote w:id="${n}">${para(run("Note"))}</w:footnote>`).join("")}</w:footnotes>`,
    "word/_rels/document.xml.rels": `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
      `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/p.png"/></Relationships>`,
    "word/media/p.png": [PNG, "base64"],
  });
}

/** Chooses the file on the Projects page and waits for its preview. */
export async function chooseWordFile(page: Page, buffer: Buffer) {
  await page.locator("#import-writing-text").setInputFiles({
    name: "Harbour.docx", mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document", buffer,
  });
  await expect(page.locator(".import-counts-bar")).toBeVisible();
}

const surfaces: LookSurface[] = [
  {
    name: "import-preview",
    async open(page) {
      await page.goto("/");
      await chooseWordFile(page, await longWordFile());
      await expect(page.locator(".import-counts-bar .count-pill")).toHaveCount(5);
      await expect(page.locator(".import-warnings li")).toHaveCount(2);
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [".dialog > h2", ".import-counts-bar"] },
      { kind: "apart", items: [".import-counts-bar .count-pill"] },
      // Not the whole dialog: a long preview scrolls it. Each count and warning is whole within it.
      { kind: "inside", items: [".import-counts-bar .count-pill", ".import-warnings li"] },
    ],
  },
];

export default surfaces;
