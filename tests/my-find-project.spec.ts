import { expect, test, type Locator, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { setPageView } from "./pages-helpers";
import { goToComments } from "./helpers/goToComments";

// MY57: find across the project from the sidebar search box, then "Replace in project..."
// (one safety snapshot, one Undo, titles only when "Titles too" is ticked).

const SHOTS = process.env.MY_SHOTS;

async function createProject(page: Page, title: string): Promise<Locator> {
  await page.setViewportSize({ width: 1300, height: 850 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toBeVisible();
  return editor;
}

/** Two sections: "Opening" has two matches for "cat", "Cat notes" has one. */
async function seed(page: Page, title = "Find across project"): Promise<Locator> {
  const editor = await createProject(page, title);
  await editor.fill("The cat sat. The cat ran.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Cat notes");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, "Cat notes")).toBeVisible();
  await editor.fill("A cat again.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  return editor;
}

const search = (page: Page, text: string) => page.getByRole("textbox", { name: "Search project" }).fill(text);
const hits = (page: Page) => page.locator(".find-hits");
const hit = (page: Page, text: string) => hits(page).locator(".find-hit", { hasText: text });
const row = (page: Page, title: string) => page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: title });
const notice = (page: Page) => page.locator(".notice");
const main = (page: Page, title: string) => row(page, title).locator(".entry-main");
const replaceRow = (page: Page) => hits(page).getByRole("button", { name: "Replace in project..." });

async function openReplace(page: Page) {
  await replaceRow(page).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Replace in project" })).toBeVisible();
  return dialog;
}

test("sidebar find lists each section with its count and a snippet; a hit opens the section with the find bar holding the query", async ({ page }) => {
  await seed(page);
  await search(page, "cat");
  await expect(hits(page)).toBeVisible();
  await expect(hit(page, "Opening").locator("span").nth(1)).toHaveText("2");
  await expect(hit(page, "Opening").locator("xpath=..").locator(".find-hit-snippet")).toHaveText("The cat sat. The cat ran.");
  await expect(hit(page, "Cat notes").locator("span").nth(1)).toHaveText("1");
  await hit(page, "Cat notes").click();
  await expect(page.getByRole("textbox", { name: "Find", exact: true })).toHaveValue("cat");
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("A cat again.");
});

test("Replace in project replaces every match, the saved copy follows a reload, and a snapshot is kept", async ({ page }) => {
  await seed(page);
  await search(page, "cat");
  const shots = SHOTS;
  if (shots) {
    mkdirSync(shots, { recursive: true });
    await page.screenshot({ path: `${shots}/results-light.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${shots}/results-dark.png` });
    await page.emulateMedia({ colorScheme: "light" });
  }
  const dialog = await openReplace(page);
  await expect(dialog.getByLabel("Find", { exact: true })).toHaveValue("cat");
  await dialog.getByLabel("Replace with").fill("dog");
  await expect(dialog).toContainText("3 matches in the project");
  if (shots) {
    await page.screenshot({ path: `${shots}/replace-dialog-light.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${shots}/replace-dialog-dark.png` });
    await page.emulateMedia({ colorScheme: "light" });
  }
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(notice(page)).toContainText("Replaced 3");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

  // After a reload the stored plain-text copy (used by the sidebar filter) must agree with the document.
  await page.reload();
  await search(page, "dog");
  await expect(row(page, "Opening")).toBeVisible();
  await expect(row(page, "Cat notes")).toBeVisible();
  await search(page, "cat");
  // "Cat notes" stays listed for "cat" because its title still has the word (titles are not replaced here).
  await expect(row(page, "Opening")).toBeHidden();
  await expect(row(page, "Cat notes")).toBeVisible();

  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before replacing “cat” in project/ })).toBeVisible();
});

test("one Undo brings every replaced match back", async ({ page }) => {
  await seed(page);
  await search(page, "cat");
  const dialog = await openReplace(page);
  await dialog.getByLabel("Replace with").fill("dog");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(notice(page)).toContainText("Replaced 3");
  await notice(page).getByRole("button", { name: "Undo", exact: true }).click();
  await expect(hit(page, "Opening").locator("span").nth(1)).toHaveText("2");
  await expect(hit(page, "Cat notes").locator("span").nth(1)).toHaveText("1");
  await hit(page, "Opening").click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toContainText("The cat sat. The cat ran.");
});

test("titles change only when Titles too is ticked", async ({ page }) => {
  await seed(page);
  await search(page, "cat");
  let dialog = await openReplace(page);
  await dialog.getByLabel("Replace with").fill("dog");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(notice(page)).toContainText("Replaced 3");
  await search(page, "");
  await expect(row(page, "Cat notes")).toBeVisible();
  await expect(row(page, "Dog notes")).toBeHidden();

  await notice(page).getByRole("button", { name: "Undo", exact: true }).click();
  await search(page, "cat");
  dialog = await openReplace(page);
  await dialog.getByLabel("Replace with").fill("dog");
  await dialog.getByLabel("Titles too").check();
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(notice(page)).toContainText("Replaced 4");
  await search(page, "");
  await expect(row(page, "Dog notes")).toBeVisible();
});

test("an open section takes the replacement and cannot save the old text back", async ({ page }) => {
  await seed(page);
  await row(page, "Cat notes").click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toContainText("A cat again.");
  await search(page, "cat");
  const dialog = await openReplace(page);
  await dialog.getByLabel("Replace with").fill("dog");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(notice(page)).toContainText("Replaced 3");
  await expect(editor).toContainText("A dog again.");
  // Typing in the open editor is what would write its old copy back: add a letter, then remove it.
  await editor.click();
  await page.keyboard.press("End");
  await page.keyboard.type("x");
  await page.keyboard.press("Backspace");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  await page.reload();
  await row(page, "Cat notes").click();
  await expect(editor).toContainText("A dog again.");
  await expect(editor).not.toContainText("cat");
});

/** ED-5: "Opening" (two "cat") holds a footnote "The cat sat"; "Cat notes" (one "cat") is the open section. */
async function seedWithFootnote(page: Page): Promise<Locator> {
  const editor = await seed(page);
  // New projects open paged; the footnote text is read from the continuous view's note area.
  await setPageView(page, false);
  await row(page, "Opening").click();
  await expect(editor).toContainText("The cat sat. The cat ran.");
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote text", { exact: true }).fill("The cat sat");
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(page.locator(".footnote-area")).toContainText("The cat sat");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  await row(page, "Cat notes").click();
  await expect(editor).toContainText("A cat again.");
  return editor;
}

test("ED-5: a footnote's text is listed as \"Footnote in <section>\" and its hit opens the section with the marker selected", async ({ page }) => {
  const editor = await seedWithFootnote(page);
  await search(page, "cat");
  const note = hits(page).getByRole("button", { name: "Opening footnote -- 1 match" });
  await expect(note).toBeVisible();
  await expect(note).toContainText("Footnote in Opening");
  await expect(note.locator("xpath=..").locator(".find-hit-snippet")).toHaveText("The cat sat");
  await note.click();
  await expect(editor).toContainText("The cat sat. The cat ran.");
  await expect(editor.locator("[data-footnote-id].ProseMirror-selectednode")).toHaveCount(1);
});

test("ED-5: Replace in project changes footnote text too, and one Cmd+Z brings it back", async ({ page }) => {
  const editor = await seedWithFootnote(page);
  await search(page, "cat");
  const dialog = await openReplace(page);
  await dialog.getByLabel("Replace with").fill("dog");
  await expect(dialog).toContainText("4 matches in the project");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(notice(page)).toContainText("Replaced 4");
  await search(page, "dog");
  await hits(page).getByRole("button", { name: "Opening footnote -- 1 match" }).click();
  await expect(editor).toContainText("The dog sat. The dog ran.");
  await expect(page.locator(".footnote-area")).toContainText("The dog sat");
  // A made-up key event (see tests/ed-redo.spec.ts): a real Cmd+Z on a Mac also fires the browser's own undo.
  await row(page, "Opening").locator(".entry-main").focus();
  await page.evaluate(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", metaKey: true, bubbles: true, cancelable: true }));
  });
  await expect(editor).toContainText("The cat sat. The cat ran.");
  await expect(page.locator(".footnote-area")).toContainText("The cat sat");
});

test("ED-6: Replace in project changes the quoted words of a comment, the comment stays attached, and one Cmd+Z puts the old word back", async ({ page }) => {
  const editor = await createProject(page, "Comment quotes");
  await editor.fill("The black cat");
  await editor.focus();
  await editor.press("End");
  for (let i = 0; i < 3; i++) await page.keyboard.press("Shift+ArrowLeft");
  await expect.poll(() => editor.evaluate(() => window.getSelection()?.toString() ?? "")).toBe("cat");
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("cat is wrong");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  const comment = page.locator("article.feature-item").filter({ hasText: "cat is wrong" });
  const openComments = async () => {
    if (!(await comment.isVisible())) await goToComments(page);
    await expect(comment).toBeVisible();
  };
  await openComments();
  await expect(comment.locator("blockquote")).toHaveText("\u201ccat\u201d");
  await expect(comment.getByRole("button", { name: "Go to passage" })).toBeEnabled();

  await search(page, "cat");
  const dialog = await openReplace(page);
  await dialog.getByLabel("Replace with").fill("dog");
  await expect(dialog).toContainText("2 matches in the project (1 in places the page does not show, such as fragment origins and comment quotes)");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(notice(page)).toContainText("Replaced 2");
  // The search hides the sections that no longer match, and the Comments panel stands where the document was:
  // clear the search and go back to the section to read the text, then to the panel.
  await page.getByRole("button", { name: "Clear search" }).click();
  await main(page, "Opening").click();
  await expect(editor).toContainText("The black dog");
  await openComments();
  await expect(comment.locator("blockquote")).toHaveText("\u201cdog\u201d");
  await expect(comment).toContainText("cat is wrong");
  await expect(comment).not.toContainText("Detached from text");
  await expect(comment.getByRole("button", { name: "Go to passage" })).toBeEnabled();

  // A made-up key event (see tests/ed-redo.spec.ts): a real Cmd+Z on a Mac also fires the browser's own undo.
  await row(page, "Opening").locator(".entry-main").focus();
  await page.evaluate(() => {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key: "z", code: "KeyZ", metaKey: true, bubbles: true, cancelable: true }));
  });
  await openComments();
  await expect(comment.locator("blockquote")).toHaveText("\u201ccat\u201d");
  await expect(comment).not.toContainText("Detached from text");
  await expect(comment.getByRole("button", { name: "Go to passage" })).toBeEnabled();
  await main(page, "Opening").click();
  await expect(editor).toContainText("The black cat");
});

type Box = { top: number; bottom: number; height: number; scroll: number; client: number };
const box = (page: Page, selector: string): Promise<Box> =>
  page.locator(selector).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, height: r.height, scroll: el.scrollHeight, client: el.clientHeight };
  });

test("many results scroll inside the sidebar: they never cover the bottom rows or push the sections off screen", async ({ page }) => {
  const editor = await createProject(page, "Many results");
  await page.setViewportSize({ width: 1300, height: 700 });
  await editor.fill("A cat.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  for (let i = 1; i <= 14; i++) {
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(`Part ${i}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(row(page, `Part ${i}`)).toBeVisible();
    await editor.fill(`Another cat ${i}.`);
    await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  }
  await search(page, "cat");
  await expect(hits(page).locator(".find-hit")).toHaveCount(16);
  const list = await box(page, ".find-hits");
  const groups = await box(page, ".sidebar-groups");
  const bottom = await box(page, ".sidebar-bottom-groups");
  // The list really overflows (so this check is not vacuous) and scrolls inside its own box.
  expect(list.scroll, "results overflow their box").toBeGreaterThan(list.client);
  expect(list.bottom, `results end ${list.bottom} above the bottom rows ${bottom.top}`).toBeLessThanOrEqual(bottom.top + 0.5);
  expect(groups.height, "the section list keeps some height").toBeGreaterThan(0);
  expect(groups.bottom, "the section list stays above the bottom rows").toBeLessThanOrEqual(bottom.top + 0.5);
  expect(bottom.bottom, "the bottom rows stay inside the window").toBeLessThanOrEqual(700.5);
  const firstRow = await box(page, '[data-group="manuscript"] .entry-row');
  expect(firstRow.top, "a section row shows").toBeLessThan(groups.bottom);
  expect(firstRow.top).toBeGreaterThanOrEqual(groups.top - 0.5);
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    await page.screenshot({ path: `${SHOTS}/many-results-light.png` });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.screenshot({ path: `${SHOTS}/many-results-dark.png` });
    await page.emulateMedia({ colorScheme: "light" });
  }
});

test("floating sidebar: the bottom rows stay pinned at the bottom, with and without results", async ({ page }) => {
  await page.addInitScript(() => {
    const saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") || "{}");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: true }));
  });
  const editor = await createProject(page, "Floating find");
  await page.setViewportSize({ width: 1900, height: 1000 });
  await editor.fill("The cat sat.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
  for (const query of ["", "cat"]) {
    await search(page, query);
    if (query) await expect(hit(page, "Opening")).toBeVisible();
    const groups = await box(page, ".sidebar-groups");
    const bottom = await box(page, ".sidebar-bottom-groups");
    const gap = bottom.top - groups.bottom;
    expect(gap, `search "${query}": bottom rows start ${bottom.top}, sections end ${groups.bottom}`).toBeGreaterThanOrEqual(-0.5);
    // FP38: pinned to the window's bottom, the same y as the docked sidebar (not following the last section).
    expect(bottom.bottom, `search "${query}": bottom rows end ${bottom.bottom}`).toBeCloseTo(1000, 0);
    if (SHOTS && query) {
      mkdirSync(SHOTS, { recursive: true });
      await page.screenshot({ path: `${SHOTS}/floating-results-light.png` });
      await page.emulateMedia({ colorScheme: "dark" });
      await page.screenshot({ path: `${SHOTS}/floating-results-dark.png` });
      await page.emulateMedia({ colorScheme: "light" });
    }
  }
});
