import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";

// Typing straight after making a section or a project arrives (card A4). Every case types with no click into the text,
// and reads what was stored.

const editor = (page: Page) => page.locator(".writer .ProseMirror").first();
const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^${title}$`) });
const plus = (page: Page) => page.getByRole("button", { name: "New section", exact: true }).first();
const title = (page: Page) => page.getByLabel("Title", { exact: true });
const search = (page: Page) => page.getByPlaceholder("Find in project");
const SENTENCE = "Alpha one two three.";

/** The stored paragraphs of the section with this title, one string each. */
const stored = (page: Page, name: string) => page.evaluate((name) => {
  for (const key of Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project."))) {
    const found = JSON.parse(localStorage.getItem(key)!).entries.find((e: { title: string }) => e.title === name);
    if (found) return found.content.content.map((b: { content?: { text?: string }[] }) => (b.content ?? []).map((c) => c.text ?? "").join("")) as string[];
  }
  return null;
}, name);

/** The page is drawn: no dialog, and `heading` is the section on screen. */
async function drawn(page: Page, heading: string) {
  await expect(page.locator(".modal-backdrop")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rename section" }).first()).toHaveText(heading);
  await expect(editor(page)).toBeVisible();
}

async function newProject(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  // Letter by letter: the name box loses none of them to the text.
  await page.getByLabel("Project title").pressSequentially("My long project name", { delay: 20 });
  await expect(page.getByLabel("Project title")).toHaveValue("My long project name");
}

/** What is typed now is all of the new project's first section, in the project of that name. */
async function typedIntoNewProject(page: Page) {
  await expect(page.locator(".modal-backdrop")).toHaveCount(0);
  await expect(editor(page)).toBeVisible();
  await page.keyboard.type(SENTENCE);
  await expect(editor(page)).toHaveText(SENTENCE);
  await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith("folio.preview.project."))
    .map((k) => JSON.parse(localStorage.getItem(k)!)).map((p) => [p.title, p.entries.find((e: { id: string }) => e.id === p.order[0]).text])))
    .toEqual([["My long project name", SENTENCE]]);
}

test("New project, Save: the sentence typed straight after is in it", async ({ page }) => {
  await newProject(page);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await typedIntoNewProject(page);
});

test("New project, Enter in the name box: the same", async ({ page }) => {
  await newProject(page);
  await page.keyboard.press("Enter");
  await typedIntoNewProject(page);
});

/** Makes "Fresh" by the dialog already open and types: all of it is in "Fresh", and Section 1 is as it was. */
async function typedIntoFresh(page: Page) {
  await drawn(page, "Fresh");
  await page.keyboard.type(SENTENCE);
  await expect.poll(() => stored(page, "Fresh")).toEqual([SENTENCE]);
  expect(await stored(page, "Section 1")).toEqual(["Section 1 body text."]);
}

for (const scroll of [false, true]) {
  const mode = scroll ? " (Scroll through sections)" : "";

  test(`"+" a section, Save${mode}: what is typed is in it`, async ({ page }) => {
    await seedSections(page, { count: 3, scroll: scroll || undefined });
    await plus(page).click();
    await title(page).fill("Fresh");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await typedIntoFresh(page);
  });

  test(`"+" by keyboard alone${mode}: what is typed is in it`, async ({ page }) => {
    await seedSections(page, { count: 3, scroll: scroll || undefined });
    await plus(page).focus();
    await page.keyboard.press("Enter");
    await title(page).pressSequentially("Fresh");
    await page.keyboard.press("Enter");
    await typedIntoFresh(page);
  });

  test(`New section by its shortcut, from the text${mode}: what is typed is in it`, async ({ page }) => {
    await seedSections(page, { count: 3, scroll: scroll || undefined });
    await editor(page).click();
    await page.keyboard.press("Meta+Shift+n");
    await title(page).fill("Fresh");
    await page.keyboard.press("Enter");
    await typedIntoFresh(page);
  });
}

test("the sidebar's search keeps what was put there: a new section does not take the keyboard from it", async ({ page }) => {
  await seedSections(page, { count: 3 });
  await search(page).click();
  await page.keyboard.type("zz");
  await page.keyboard.press("Meta+Shift+n");
  await title(page).fill("Fresh");
  await page.keyboard.press("Enter");
  await drawn(page, "Fresh");
  await page.keyboard.type("qq");
  await expect(search(page)).toHaveValue("zzqq");
  await expect(search(page)).toBeFocused();
  await expect.poll(() => stored(page, "Fresh")).toEqual([""]);
});

test("a row's click, then typing with nothing in between: stored in that section", async ({ page }) => {
  await seedSections(page, { count: 3 });
  await row(page, "Section 2").click();
  await page.keyboard.type("ZZZ");
  await expect.poll(async () => (await stored(page, "Section 2"))?.join("")).toContain("ZZZ");
  expect(await stored(page, "Section 1")).toEqual(["Section 1 body text."]);
});

test("Enter on a row opens the section and takes the keyboard there", async ({ page }) => {
  await seedSections(page, { count: 3 });
  await row(page, "Section 2").focus();
  await page.keyboard.press("Enter");
  await expect(editor(page)).toHaveText("Section 2 body text.");
  await expect(editor(page)).toBeFocused();
  await page.keyboard.type("ZZZ");
  await expect.poll(async () => (await stored(page, "Section 2"))?.join("")).toContain("ZZZ");
});

test("arrow keys alone move between rows and take no focus", async ({ page }) => {
  await seedSections(page, { count: 3 });
  await row(page, "Section 1").focus();
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Section 2")).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(row(page, "Section 3")).toBeFocused();
  await page.keyboard.press("ArrowUp");
  await expect(row(page, "Section 2")).toBeFocused();
  await expect(editor(page)).toHaveText("Section 1 body text.");
});

test("the Find bar opened straight after a row's click keeps what is typed into it", async ({ page }) => {
  await seedSections(page, { count: 3 });
  await row(page, "Section 2").click();
  await page.keyboard.press("Meta+f");
  await page.keyboard.type("body");
  await expect(page.getByRole("textbox", { name: "Find", exact: true })).toHaveValue("body");
  expect(await stored(page, "Section 2")).toEqual(["Section 2 body text."]);
});

test("the name box opened by a row's double click keeps every letter", async ({ page }) => {
  await seedSections(page, { count: 3 });
  await row(page, "Section 2").dblclick();
  const box = page.getByRole("dialog").locator("input");
  await box.pressSequentially(" renamed", { delay: 20 });
  await expect(box).toHaveValue("Section 2 renamed");
  await page.keyboard.press("Enter");
  await expect.poll(() => stored(page, "Section 2 renamed")).toEqual(["Section 2 body text."]);
});
