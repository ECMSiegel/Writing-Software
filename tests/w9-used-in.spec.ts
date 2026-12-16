import { test, expect, type Locator, type Page } from "@playwright/test";

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
}

// Section "Two" holds a footnote marker; section "One" is the one shown first.
async function fixture(page: Page) {
  await page.goto("/");
  await createProject(page, "Used in fixture");
  await addSection(page, "One");
  await addSection(page, "Two");
  await row(page, "Two").click();
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Second section text.");
  await openResearch(page);
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote 1 text").fill("A cited note");
  await row(page, "One").click();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("Used in names the section that holds the footnote, and Go to selects its marker", async ({ page }) => {
  await fixture(page);
  await openResearch(page);
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await expect(page.locator(".footnote-where")).toContainText("in Two");

  await page.getByRole("button", { name: "Go to", exact: true }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Two");
  const marker = page.locator(".ProseMirror-selectednode");
  await expect(marker).toHaveCount(1);
  const box = await marker.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  // The Research panel stays open.
  await expect(page.locator(".research-aside")).toBeVisible();
});

test("Go to in a split focuses the pane already showing the section and changes no entry", async ({ page }) => {
  await fixture(page);
  await row(page, "One").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
  await expect(page.locator('.split-pane[data-side="left"]')).toHaveAttribute("data-focused", "");

  await openResearch(page);
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Go to", exact: true }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveAttribute("data-focused", "");
  await expect(page.locator('.split-pane[data-side="left"] .split-pane-title')).toHaveText("One");
  await expect(page.locator('.split-pane[data-side="right"] .split-pane-title')).toHaveText("Two");
});

test("Go to works from the keyboard", async ({ page }) => {
  await fixture(page);
  await openResearch(page);
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  const button = page.getByRole("button", { name: "Go to", exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Two");
  await expect(page.locator(".ProseMirror-selectednode")).toHaveCount(1);
});

test("a source's Used in row names the section and Go to works from it", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Used in source");
  await addSection(page, "One");
  await addSection(page, "Two");
  await row(page, "Two").click();
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Second section text.");
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Title", { exact: true }).fill("Lamps and Ledgers");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
  await row(page, "One").click();
  await openResearch(page);
  // WS-18: reopened in the same session the panel shows the source that was open when it closed (here the one
  // just entered), so open it only if it is not open already.
  const toggle = page.locator(".source-item").filter({ hasText: "Lamps and Ledgers" }).locator(".source-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await expect(toggle).toHaveAttribute("aria-expanded", "true");

  const usedIn = page.getByRole("region", { name: "Used in" });
  await expect(usedIn.locator(".footnote-where")).toContainText("in Two");
  await usedIn.getByRole("button", { name: "Go to", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Two");
  const marker = page.locator(".ProseMirror-selectednode");
  await expect(marker).toHaveCount(1);
  const box = await marker.boundingBox();
  const viewport = page.viewportSize()!;
  expect(box).not.toBeNull();
  expect(box!.y).toBeGreaterThanOrEqual(0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  await expect(page.locator(".research-aside")).toBeVisible();
});

// FX-8: "Used in" and the count list only the citations that are still in the text.
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

async function citeOnce(page: Page, title: string) {
  await page.goto("/");
  await createProject(page, title);
  const editor = editorOf(page);
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  await openResearch(page);
  const panel = page.locator(".research-panel");
  await panel.getByRole("button", { name: "Enter manually" }).click();
  await panel.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await panel.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await panel.getByLabel("Year", { exact: true }).fill("2019");
  // The editor folds edits made less than half a second apart into one undo step; the pause keeps the typing and the citation apart.
  await page.waitForTimeout(700);
  await panel.getByRole("button", { name: "Cite here", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await page.waitForTimeout(700);
  return { editor, panel };
}

/** A second citation after more text. The editor groups edits made less than half a second apart into one undo step, so the
 *  pauses keep the first citation, the new text and the second citation as separate steps, as a person's typing would. */
async function citeAgain(page: Page, editor: Locator, panel: Locator) {
  await page.waitForTimeout(700);
  await editor.click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" More evidence.");
  await page.waitForTimeout(700);
  await panel.getByRole("button", { name: "Cite here", exact: true }).click();
  await page.waitForTimeout(700);
}

test("a citation taken back with Undo leaves \"Used in\" and the count; Redo brings both back", async ({ page }) => {
  const { editor, panel } = await citeOnce(page, "Used in undo");
  const item = panel.locator(".source-item").first();
  const usedIn = panel.getByLabel("Footnotes from this source").locator(".footnote-item");
  await expect(item).toContainText("1 footnote");
  await expect(usedIn).toHaveCount(1);
  // The caret goes into the new note's box after Cite here.
  await expect(panel.locator('textarea[aria-label="Footnote text"]')).toBeFocused();

  const paragraph = editor.locator("p").first();
  const markerId = await editor.locator("[data-footnote-id]").getAttribute("data-footnote-id");
  const before = await paragraph.innerHTML();
  await editor.click();
  await page.keyboard.press("Meta+z");
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(0);
  await expect(paragraph).toHaveText("Evidence here.");
  await expect(item).toContainText("0 footnotes");
  await expect(usedIn).toHaveCount(0);

  await page.keyboard.press("Meta+Shift+z");
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  // The marker is back at the same place, with the same id.
  await expect(editor.locator("[data-footnote-id]")).toHaveAttribute("data-footnote-id", markerId!);
  expect(await paragraph.innerHTML()).toBe(before);
  await expect(item).toContainText("1 footnote");
  await expect(usedIn).toHaveCount(1);
});

test("two citations of one source: taking the second back leaves exactly the first in \"Used in\"", async ({ page }, testInfo) => {
  const { editor, panel } = await citeOnce(page, "Used in two");
  const usedIn = panel.getByLabel("Footnotes from this source").locator(".footnote-item");
  await citeAgain(page, editor, panel);
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(2);
  await expect(usedIn).toHaveCount(2);
  const ids = await editor.locator("[data-footnote-id]").evaluateAll((els) => els.map((e) => e.getAttribute("data-footnote-id")));
  await page.screenshot({ path: testInfo.outputPath("used-in-two.png") });

  await editor.click();
  await page.keyboard.press("Meta+z");
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
  await expect(usedIn).toHaveCount(1);
  await expect(usedIn.first()).toHaveAttribute("data-research-row", ids[0]!);
  await page.screenshot({ path: testInfo.outputPath("used-in-one.png") });
});

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`FX-8 screenshots: a source with two citations, before and after the second is taken back ${size.width}x${size.height} ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      const { editor, panel } = await citeOnce(page, `Used in shots ${size.width} ${scheme}`);
      const usedIn = panel.getByLabel("Footnotes from this source").locator(".footnote-item");
      await citeAgain(page, editor, panel);
      await expect(usedIn).toHaveCount(2);
      await page.screenshot({ path: testInfo.outputPath(`used-in-two-${size.width}-${scheme}.png`) });
      await editor.click();
      await page.keyboard.press("Meta+z");
      await expect(usedIn).toHaveCount(1);
      await page.screenshot({ path: testInfo.outputPath(`used-in-one-${size.width}-${scheme}.png`) });
    });
  }
}
