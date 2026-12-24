import { expect, test, type Page } from "@playwright/test";

// K9: "Insert footnote" in the palette (and assignable in Settings > Shortcuts), backed by L4's insertTextFootnote.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const paletteOf = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const optionsOf = (page: Page) => paletteOf(page).getByRole("option");

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    const marks: string[] = [];
    let words = "";
    const walk = (node: any) => {
      if (node?.type === "footnoteReference") marks.push(node.attrs.id);
      if (node?.type === "text") words += node.text;
      node?.content?.forEach(walk);
    };
    project.entries.forEach((entry: any) => walk(entry.content));
    return {
      records: (project.research?.footnotes ?? []) as { id: string }[],
      marks,
      words,
    };
  });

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
  await createProject(page, "K9 palette footnote");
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
  await createProject(page, "K9 refused");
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
  await createProject(page, "K9 shortcut");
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
