import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const rows = (page: Page) =>
  page.locator('[data-group="manuscript"] .entry-row .entry-main > span');
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });

async function runPaletteAction(page: Page, label: string) {
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.getByRole("combobox", { name: "Search commands" }).fill(label);
  const option = palette(page).getByRole("option").filter({ hasText: label });
  await expect(option).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
}

// What the saved project holds, read from the browser preview's storage: [title, text] per entry in order.
async function stored(page: Page) {
  return page.evaluate(() => {
    for (const key of Object.keys(localStorage)) {
      if (!key.startsWith("folio.preview.project.")) continue;
      const p = JSON.parse(localStorage.getItem(key)!);
      return p.order.map((id: string) => {
        const e = p.entries.find((x: { id: string }) => x.id === id);
        return [e.title, e.text];
      }) as string[][];
    }
    return [];
  });
}

async function splitAtMiddle(page: Page) {
  await editor(page).fill("Alpha beta");
  // The editor reads its caret from the page after a selectionchange; the palette takes focus, so open it only once
  // the editor has read the arrows' caret (a person is never that fast, a scripted key press is). CI-3s1.
  await editorCaughtUp(editor(page));
  for (let i = 0; i < 4; i++) await editor(page).press("ArrowLeft");
  await editorCaughtUp(editor(page));
  expect(await editor(page).evaluate((el: any) => el.editor.state.selection.head)).toBe(7); // "Alpha |beta"
  await runPaletteAction(page, "Split section at cursor");
  await expect(rows(page)).toHaveText(["Opening", "New section"]);
  await expect(editor(page)).toHaveText("beta");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha "], ["New section", "beta"]]);
}

test("split and merge section actions keep both passages", async ({ page }) => {
  await create(page, "Split and merge actions");
  await splitAtMiddle(page);

  await page.locator('[data-group="manuscript"] .entry-row').first().click();
  await expect(editor(page)).toHaveText("Alpha ");
  await runPaletteAction(page, "Merge with next section");
  await expect(rows(page)).toHaveText(["Opening"]);
  await expect(editor(page)).toHaveText("Alpha beta");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha \nbeta"]]); // the second passage joins as its own paragraph
});

test("splitting a section can be undone", async ({ page }) => {
  await create(page, "Undo split");
  await splitAtMiddle(page);
  await editor(page).press("ControlOrMeta+z");
  await expect(rows(page)).toHaveText(["Opening"]);
  await expect(editor(page)).toHaveText("Alpha beta");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha beta"]]);
});

test("merging two sections can be undone, and typing after the split is kept", async ({ page }) => {
  await create(page, "Undo merge");
  await splitAtMiddle(page);
  await editor(page).fill("beta!");
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha "], ["New section", "beta!"]]);
  await page.locator('[data-group="manuscript"] .entry-row').first().click();
  await runPaletteAction(page, "Merge with next section");
  await expect(rows(page)).toHaveText(["Opening"]);
  await expect(editor(page)).toHaveText("Alpha beta!");
  await editor(page).press("ControlOrMeta+z");
  await expect(rows(page)).toHaveText(["Opening", "New section"]);
  await expect.poll(() => stored(page)).toEqual([["Opening", "Alpha "], ["New section", "beta!"]]);
});
