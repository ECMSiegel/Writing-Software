import { test, expect, type Page } from "@playwright/test";

// W0-10b: the command palette list is a pure move out of App.tsx. These cases record
// the exact list (order and text) before the move and compare after it.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText(title);
}

const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const options = (page: Page) => palette(page).getByRole("option");

async function openPalette(page: Page) {
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await expect(options(page).first()).toBeVisible();
}

const norm = (list: string[]) => list.map((t) => t.replace(/\s+/g, " ").trim());

// SC-18: a build with VITE_SC_DISABLED=1 never registers the action, so its palette has no such row.
const expected = (list: string[]) => (process.env.VITE_SC_DISABLED === "1" ? list.filter((t) => t !== "Scroll through sections") : list);

const EXPECTED_FRESH: string[] = [
  "Save⌘S",
  "Take snapshot⌥⌘S",
  "Export...⇧⌘E",
  "Document setup...",
  "Document setup: Paper and margins",
  "Document setup: Text",
  "Document setup: Header and footer",
  "Document setup: Page numbers",
  "Document setup: Writing view",
  "New section⇧⌘N",
  "New fragment",
  "Add header",
  "Print...",
  "Undo⌘Z",
  "Paste without formatting⇧⌘V", // D6
  "Find...⌘F",
  "Find and replace...⌥⌘F",
  "Replace in project...",
  "Focus mode⇧⌘F",
  "Go to formatting bar⌥⌘T",
  "Page view",
  "Scroll through sections", // SC-18 (absent from a build with VITE_SC_DISABLED=1)
  "Toggle sidebar⌘\\",
  "Comment view⌥⇧⌘M", // C13 (the other four comment commands are offered only when there are comments)
  "Switch light or dark⇧⌘L",
  "Zoom in⌘=",
  "Zoom out⌘-",
  "Add link",
  "Insert table", // MN-11
  "Insert page break⇧↩",
  "Insert footnote", // K9
  "Bold⌘B",
  "Italic⌘I",
  "Underline⌘U",
  "Strikethrough⇧⌘X",
  "Raised text", // D10
  "Lowered text",
  "Bullet list⇧⌘8",
  "Numbered list⇧⌘7",
  "Block quote⇧⌘B",
  "Normal text⌥⌘0",
  "Heading 1⌥⌘1",
  "Heading 2⌥⌘2",
  "Align left",
  "Align centre",
  "Align right",
  "Justify",
  "Edit page header", // F8
  "Edit page footer",
  "Text colour red",
  "Text colour orange",
  "Text colour yellow",
  "Text colour green",
  "Text colour teal",
  "Text colour blue",
  "Text colour purple",
  "Text colour pink",
  "Highlight red",
  "Highlight orange",
  "Highlight yellow",
  "Highlight green",
  "Highlight teal",
  "Highlight blue",
  "Highlight purple",
  "Highlight pink",
  "Clear text colour",
  "Clear highlight",
  "Find in project⌘K",
  "Go to Research",
  "Go to Read",
  "Go to Comments",
  "Go to Snapshots & history",
  "Go to Settings⌘,",
  "Peek at note",
  "User guide", // K10 (Help group)
  "Go to Opening",
  "Go to Alpha",
  "Go to Beta",
  "Go to Loose idea",
];
const EXPECTED_AFTER_RUN: string[] = [
  "Go to Read",
  "Find in project⌘K",
  "Go to Research",
  "Go to Comments",
  "Go to Snapshots & history",
  "Go to Settings⌘,",
  "Peek at note",
  "Save⌘S",
  "Take snapshot⌥⌘S",
  "Export...⇧⌘E",
  "Document setup...",
  "Document setup: Paper and margins",
  "Document setup: Text",
  "Document setup: Header and footer",
  "Document setup: Page numbers",
  "Document setup: Writing view",
  "New section⇧⌘N",
  "New fragment",
  "Add header",
  "Print...",
  "Undo⌘Z",
  "Paste without formatting⇧⌘V", // D6
  "Find...⌘F",
  "Find and replace...⌥⌘F",
  "Replace in project...",
  "Focus mode⇧⌘F",
  "Go to formatting bar⌥⌘T",
  "Page view",
  "Scroll through sections", // SC-18 (absent from a build with VITE_SC_DISABLED=1)
  "Toggle sidebar⌘\\",
  "Comment view⌥⇧⌘M", // C13 (the other four comment commands are offered only when there are comments)
  "Switch light or dark⇧⌘L",
  "Zoom in⌘=",
  "Zoom out⌘-",
  "Add link",
  "Insert table", // MN-11
  "Insert page break⇧↩",
  "Insert footnote", // K9
  "Bold⌘B",
  "Italic⌘I",
  "Underline⌘U",
  "Strikethrough⇧⌘X",
  "Raised text", // D10
  "Lowered text",
  "Bullet list⇧⌘8",
  "Numbered list⇧⌘7",
  "Block quote⇧⌘B",
  "Normal text⌥⌘0",
  "Heading 1⌥⌘1",
  "Heading 2⌥⌘2",
  "Align left",
  "Align centre",
  "Align right",
  "Justify",
  "Edit page header", // F8
  "Edit page footer",
  "Text colour red",
  "Text colour orange",
  "Text colour yellow",
  "Text colour green",
  "Text colour teal",
  "Text colour blue",
  "Text colour purple",
  "Text colour pink",
  "Highlight red",
  "Highlight orange",
  "Highlight yellow",
  "Highlight green",
  "Highlight teal",
  "Highlight blue",
  "Highlight purple",
  "Highlight pink",
  "Clear text colour",
  "Clear highlight",
  "User guide", // K10 (Help group)
  "Go to Opening",
  "Go to Alpha",
  "Go to Beta",
  "Go to Loose idea",
];

async function build(page: Page) {
  await createProject(page, "Palette list");
  await addSection(page, "Alpha");
  await addSection(page, "Beta");
  await page.getByRole("button", { name: "New fragment", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Loose idea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Delete fragment" })).toBeVisible();
}

test("the palette lists the same commands in the same order", async ({ page }) => {
  await build(page);
  await openPalette(page);
  expect(norm(await options(page).allTextContents())).toEqual(expected(EXPECTED_FRESH));
});

test("an action run from the palette moves to the top next time", async ({ page }) => {
  await build(page);
  await openPalette(page);
  await page.keyboard.type("go to read");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Manuscript", exact: true }).first().click();
  await openPalette(page);
  expect(norm(await options(page).allTextContents())).toEqual(expected(EXPECTED_AFTER_RUN));
});

test("a fresh project has nothing to undo", async ({ page }) => {
  await createProject(page, "Nothing to undo");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  const sections = page.locator('[data-group="manuscript"] .entry-row');
  await expect(sections).toHaveCount(1);
  await expect(sections.first()).toContainText("Opening");
  await expect(editor).toHaveText("");

  await openPalette(page);
  await page.keyboard.type("Undo");
  await expect(options(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await editor.click();
  await page.keyboard.press("Meta+z");
  await expect(sections).toHaveCount(1);
  await expect(sections.first()).toContainText("Opening");
  await expect(editor).toHaveText("");
});

test("MN-11 reach: the palette row \"Insert table\" puts a 3 by 3 table at the caret", async ({ page }) => {
  await createProject(page, "Palette table");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await openPalette(page);
  await page.keyboard.type("Insert table");
  await expect(options(page).first()).toHaveText(/^\s*Insert table\s*$/);
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  const table = editor.locator("table");
  await expect(table).toHaveCount(1);
  await expect(table.locator("tr")).toHaveCount(3);
  await expect(table.locator("tr").first().locator("th")).toHaveCount(3);
  await expect(table.locator("td")).toHaveCount(6);
  // The caret is in the first cell: what is typed next lands there.
  await page.keyboard.type("Cell");
  await expect(table.locator("th").first()).toHaveText("Cell");
});
