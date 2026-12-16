import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { closeSettings, openSettings, showTuckedSidebar } from "./helpers/settings";

// AP-13b: in page view the editor's own page numbers follow the project's layout: an APA paper numbers its title
// page 1, a Chicago project leaves the first sheet bare (as before).

async function create(page: Page, title: string, template: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.locator(".page-sheet").first()).toBeAttached();
}

const first = (page: Page) => page.locator('.page-label[data-page="0"]:not([data-footer])');

async function setStyle(page: Page, style: "APA 7" | "Chicago") {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: style, exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

test("APA paper: the first sheet's page label reads 1 in page view", async ({ page }) => {
  await create(page, "APA labels", "APA 7 student paper");
  await expect(first(page)).toHaveText("1");
});

test("Chicago project: the first sheet has no label, and switching to APA numbers it 1", async ({ page }) => {
  await create(page, "Chicago labels", "Chicago");
  await expect(first(page)).toHaveCount(0);
  await expect(page.locator('.page-label[data-page="1"]:not([data-footer])')).toHaveCount(0);
  await setStyle(page, "APA 7");
  await expect(first(page)).toHaveText("1");
  await setStyle(page, "Chicago");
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

test("APA paper: a typed second paragraph in Introduction indents its first line half an inch", async ({ page }) => {
  const editor = await apaIntroduction(page, "APA indent");
  const second = editor.locator("p").nth(1);
  await expect(second).toHaveText(PARAGRAPHS[1]);
  expect(await second.evaluate((p) => getComputedStyle(p).textIndent)).toBe("48px");
});

// As the L102 picture: each paragraph ends with a Cite here citation (entered manually, as tests/ap-references.spec.ts).
async function citeBook(page: Page, author: string, title: string, year: string) {
  const panel = page.locator(".research-panel");
  if (!(await panel.isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panel).toBeVisible();
  const manual = page.getByRole("button", { name: "Enter manually" });
  if (!(await manual.isVisible())) await page.getByRole("button", { name: "Add sources" }).click();
  await manual.click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill(author);
  await page.getByLabel("Year", { exact: true }).fill(year);
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
}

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

// SHOTS (RD-4): the APA editor at the top of Introduction in Page view, light and dark, Plain and Color.
// Question: is the second paragraph's first line indented half an inch, and is the page number in the paper's typeface?
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: APA Introduction in Page view, ${palette} palette`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    await create(page, `APA shots ${palette}`, "APA 7 student paper");
    const dialog = await openSettings(page, "Appearance");
    await dialog.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await closeSettings(page);
    // Typed last, so focus is in the editor and a narrower window tucks the sidebar away from the page.
    await typeIntroduction(page);
    for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height });
        await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
        await page.locator(".editor-viewport").first().evaluate((el) => el.scrollTo(0, 0));
        await page.mouse.move(width - 10, Math.round(height / 2));
        await page.waitForTimeout(150);
        await page.screenshot({ path: testInfo.outputPath(`apa-intro-${palette}-${scheme}-${width}x${height}.png`) });
      }
    }
  });
}

// SHOTS: the first sheet's page label, APA and Chicago, light and dark, three widths.
test("SHOTS: first sheet page label", async ({ page }, testInfo) => {
  test.setTimeout(240_000);
  for (const [template, tag] of [["APA 7 student paper", "apa"], ["Chicago", "chicago"]] as const) {
    await create(page, `Labels ${tag}`, template);
    for (const width of [1600, 1280, 900]) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height: 1000 });
        await page.waitForTimeout(200);
        await page.screenshot({ path: testInfo.outputPath(`${tag}-${scheme}-${width}.png`) });
      }
    }
  }
});
