import { expect, test, type Page } from "@playwright/test";
import { create, storedFootnotes as stored } from "./pages-helpers";

// K9: "Insert footnote" in the palette (and assignable in Settings > Shortcuts), backed by L4's insertTextFootnote.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const paletteOf = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const optionsOf = (page: Page) => paletteOf(page).getByRole("option");

async function runPaletteFootnote(page: Page) {
  await page.keyboard.press("Meta+Shift+p");
  await expect(paletteOf(page)).toBeVisible();
  await page.keyboard.type("footnote");
  await expect(optionsOf(page)).toHaveCount(1);
  await expect(optionsOf(page).first()).toHaveText(/^\s*Insert footnote\s*$/);
  await page.keyboard.press("Enter");
  await expect(paletteOf(page)).toHaveCount(0);
}

test("palette \"footnote\" inserts a mark and record as one Undo step and focuses the note box", async ({ page }) => {
  await create(page, "K9 palette footnote");
  await editorOf(page).click();
  await page.keyboard.type("word");
  await expect.poll(async () => (await stored(page)).words).toBe("word");
  const before = (await stored(page)).records;

  await runPaletteFootnote(page);

  await expect(editorOf(page).locator("[data-footnote-id]")).toHaveCount(1);
  await expect(page.getByLabel("Footnote 1 text")).toBeFocused();
  await expect.poll(async () => (await stored(page)).marks.length).toBe(1);
  const after = await stored(page);
  expect(after.records.length).toBe(before.length + 1);
  const id = after.marks[0];
  expect(after.records.at(-1)!.id).toBe(id);

  // Research > Notes lists the same footnote.
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.locator(".research-panel").getByRole("navigation", { name: "Research sections" }).getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.locator(`.research-panel textarea[data-research-id="${id}"]`)).toBeVisible();

  // One Undo removes the mark and its record together while keeping the typed word; one Redo restores both with the same id.
  await editorOf(page).focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(async () => (await stored(page)).marks).toEqual([]);
  expect((await stored(page)).records).toEqual(before);
  expect((await stored(page)).words).toBe("word");
  await expect(editorOf(page)).toContainText("word");

  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect.poll(async () => (await stored(page)).marks).toEqual(after.marks);
  expect((await stored(page)).records).toEqual(after.records);
});

test("when the editor refuses the change, the palette command leaves text and saved records untouched", async ({ page }) => {
  await create(page, "K9 refused");
  await editorOf(page).click();
  await page.keyboard.type("word");
  await expect.poll(async () => (await stored(page)).words).toBe("word");
  const before = await stored(page);

  await page.locator(".ProseMirror").first().evaluate((el) => (el as any).editor.view.setProps({ dispatchTransaction: () => {} }));
  await runPaletteFootnote(page);

  // Longer than the save waits, so a stray record written without its mark would be on disk.
  await page.waitForTimeout(1200);
  const now = await stored(page);
  expect(now.records).toEqual(before.records);
  expect(now.marks).toEqual([]);
  expect(now.words).toBe("word");
  await expect(editorOf(page)).toHaveText("word");
});

test("a key assigned in Settings > Shortcuts inserts a footnote and shows in the palette", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await create(page, "K9 shortcut");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const shortcuts = page.getByRole("region", { name: "Shortcuts" });
  await shortcuts.getByRole("button", { name: "Insert", exact: true }).click();
  const row = shortcuts.locator('[data-shortcut="footnote.insert"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+Alt+j");
  await expect(row.locator(".shortcut-chord")).toHaveText("⌥⌘J");
  await page.keyboard.press("Escape");

  await page.getByRole("button", { name: "Manuscript", exact: true }).first().click();
  await editorOf(page).click();
  await page.keyboard.type("hello");
  await page.keyboard.press("Meta+Alt+j");

  await expect(editorOf(page).locator("[data-footnote-id]")).toHaveCount(1);
  await expect(page.getByLabel("Footnote 1 text")).toBeFocused();
  await expect.poll(async () => (await stored(page)).marks.length).toBe(1);
  const after = await stored(page);
  expect(after.records).toHaveLength(1);
  expect(after.records[0].id).toBe(after.marks[0]);

  await editorOf(page).focus();
  await page.keyboard.press("Meta+Shift+p");
  await page.keyboard.type("footnote");
  await expect(optionsOf(page).first().locator(".command-palette-hint")).toHaveText("⌥⌘J");
  await page.keyboard.press("Escape");
});

// A1: the mark goes right after the selected words, which stay (they were deleted before).
for (const way of ["Insert footnote", "Cite here"] as const)
  test(`${way} with words selected keeps them, and one Undo takes only the mark back`, async ({ page }) => {
    await create(page, "A1 selected words");
    const editor = editorOf(page);
    await editor.click();
    await page.keyboard.type("He left. All men are free");
    // Chosen backwards, by key.
    for (let i = 0; i < "All men are free".length; i++) await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(async () => (await stored(page)).words).toBe("He left. All men are free");

    if (way === "Insert footnote") {
      await runPaletteFootnote(page);
      await expect(page.getByLabel("Footnote 1 text")).toBeFocused();
    } else {
      await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
      await page.getByRole("button", { name: "Enter manually" }).click();
      await page.getByLabel("Title", { exact: true }).fill("Coastal Methods");
      await page.getByRole("button", { name: "Cite here", exact: true }).click();
    }
    await expect(editor).toHaveText("He left. All men are free1");
    await expect.poll(async () => (await stored(page)).marks.length).toBe(1);
    expect((await stored(page)).words).toBe("He left. All men are free");
    expect((await stored(page)).records).toHaveLength(1);

    // The cursor stands after the mark. The app's own focus: after a scripted one WebKit's caret is at the start for 20 ms.
    await editor.evaluate((el) => (el as any).editor.view.focus());
    await page.keyboard.type("!");
    await expect(editor).toHaveText("He left. All men are free1!");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor).toHaveText("He left. All men are free1");
    await page.keyboard.press("ControlOrMeta+z");
    await expect(editor).toHaveText("He left. All men are free");
    await expect.poll(async () => (await stored(page)).records).toEqual([]);
    expect((await stored(page)).marks).toEqual([]);
  });
