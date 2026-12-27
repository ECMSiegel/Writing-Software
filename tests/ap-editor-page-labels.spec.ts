import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { showTuckedSidebar } from "./helpers/settings";
import { chooseCitationStyle, citeBook } from "./helpers/research";
import { create as newProject } from "./pages-helpers";

// AP-13b: in page view the editor's own page numbers follow the project's layout: an APA paper numbers its title
// page 1, a Chicago project leaves the first sheet bare (as before).

async function create(page: Page, title: string, template: string) {
  await newProject(page, title, template);
  await expect(page.locator(".page-sheet").first()).toBeAttached();
}

const first = (page: Page) => page.locator('.page-label[data-page="0"]:not([data-footer])');

test("Chicago project: the first sheet has no label, and switching to APA numbers it 1", async ({ page }) => {
  await create(page, "Chicago labels", "Chicago");
  await expect(first(page)).toHaveCount(0);
  await expect(page.locator('.page-label[data-page="1"]:not([data-footer])')).toHaveCount(0);
  await chooseCitationStyle(page, "APA 7");
  await expect(first(page)).toHaveText("1");
  await chooseCitationStyle(page, "Chicago");
  await expect(first(page)).toHaveCount(0);
});

// RD-4 (L102): the SIT2 APA recipe -- a new paper from the APA template, two paragraphs typed into Introduction.
const PARAGRAPHS = [
  "Students who plan their study time tend to report less stress before exams, and the plans they make in the first week of term are the ones they keep longest.",
  "This paper looks at two recent studies of that link and asks whether the effect lasts once the exams are over and the plans are no longer needed.",
];

async function apaIntroduction(page: Page, title: string) {
  await create(page, title, "APA 7 student paper");
  return typeIntroduction(page);
}

async function typeIntroduction(page: Page) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.type(PARAGRAPHS[0]);
  await page.keyboard.press("Enter");
  await page.keyboard.type(PARAGRAPHS[1]);
  await expect(editor.locator("p")).toHaveCount(2);
  return editor;
}

// As the L102 picture: each paragraph ends with a Cite here citation (entered manually, as tests/ap-references.spec.ts).
test("APA paper: two paragraphs that each end in a citation both indent their first line half an inch", async ({ page }) => {
  await create(page, "APA cited indent", "APA 7 student paper");
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.type("Students who plan their study time tend to report less stress before exams.");
  await citeBook(page, "Tunde Okafor", "Planning to Learn", "2019");
  await expect(editor).toContainText("(Okafor, 2019)", { timeout: 5000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("This paper looks at two recent studies of that link.");
  await citeBook(page, "Mara Adler", "Study plans and exams", "2021");
  await expect(editor).toContainText("(Adler, 2021)", { timeout: 5000 });
  const paragraphs = editor.locator("p");
  await expect(paragraphs).toHaveCount(2);
  expect(await paragraphs.evaluateAll((ps) => ps.map((p) => getComputedStyle(p).textIndent))).toEqual(["48px", "48px"]);
});

test("APA paper: the sheet's page number is set in the paper's typeface, size and text colour", async ({ page }) => {
  const editor = await apaIntroduction(page, "APA number look");
  const look = (el: Element) => {
    const s = getComputedStyle(el);
    return { font: s.fontFamily, size: s.fontSize, colour: s.color };
  };
  const text = await editor.locator("p").first().evaluate(look);
  await expect(first(page)).toHaveText("1");
  expect(await first(page).evaluate(look)).toEqual(text);
});

test("Chicago project: the page number keeps the interface look", async ({ page }) => {
  await create(page, "Chicago number look", "Chicago");
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editorCaughtUp(editor);
  await page.keyboard.type("A first page.");
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("A second page.");
  const label = page.locator('.page-label[data-page="1"]:not([data-footer])');
  await expect(label).toHaveText("1");
  const ui = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  const p = await editor.locator("p").first().evaluate((el) => getComputedStyle(el).fontFamily);
  const font = await label.evaluate((el) => getComputedStyle(el).fontFamily);
  expect(font).not.toBe(p);
  expect(font).toBe(ui);
});
