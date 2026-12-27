import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { addSection } from "./helpers/sidebar";

// The palette lists these commands in this order.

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
  "Paste without formatting⇧⌘V",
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
  "Insert table",
  "Insert page break⇧↩",
  "Insert footnote",
  "Bold⌘B",
  "Italic⌘I",
  "Underline⌘U",
  "Strikethrough⇧⌘X",
  "Raised text",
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
  "Edit page header",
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
  "Go to Fragments",
  "Go to Research",
  "Go to Snapshots & history",
  "Go to Settings⌘,",
  "Peek at note",
  "User guide", // K10 (Help group)
  "Go to Opening",
  "Go to Alpha",
  "Go to Beta",
  "Go to Loose idea",
];
async function build(page: Page) {
  await create(page, "Palette list");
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
  await page.keyboard.type("go to settings");
  await page.keyboard.press("Enter");
  await expect(palette(page)).toHaveCount(0);
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.keyboard.press("Escape");
  await openPalette(page);
  await expect(options(page).first()).toContainText("Go to Settings");
});
