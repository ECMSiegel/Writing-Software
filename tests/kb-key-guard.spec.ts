import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { openSettingsGroup } from "./helpers/settings";
import { create } from "./pages-helpers";

// K5: a key pressed on a button, or on another control that takes no writing, must not reach the words selected in the
// page: see the page-guard in components/keepKeyFromText.ts. WebKit (the Mac app) sends such a key to the text;
// Chromium never does, so each case also asks whether the key was stopped, which fails in both engines.
test.use({ viewport: { width: 1600, height: 900 } });

const WORDS = "one two three four";
/** Keys that would write over the words or move the selection off them. */
const KEYS = ["q", "Shift+Q", "Backspace", "Delete", "Alt+Backspace", "Meta+Backspace", "Control+h", "Control+d", "Control+o", "ArrowDown", "ArrowLeft", "Shift+ArrowLeft", "Shift+Home"];
const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const selected = (page: Page) => page.evaluate(() => getSelection()?.toString());
const bar = (page: Page, name: string) => page.locator(".format-bar").getByRole("button", { name, exact: true });
const words = (prefix: string, count: number) => Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`).join(" ");

async function start(page: Page) {
  await create(page, "Key guard");
  await editorOf(page).fill(WORDS);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

/** Selects the last word of the writing without giving the writing the keyboard, then gives the keyboard to `control`. */
async function aim(page: Page, control: Locator) {
  await editorOf(page).evaluate((box, text) => {
    const { commands } = (box as unknown as { editor: { commands: { setContent: (html: string) => void; setTextSelection: (range: { from: number; to: number }) => void } } }).editor;
    // A key that got through must not hide what the next one does.
    if (box.textContent !== text) commands.setContent(`<p>${text}</p>`);
    // The editor's own selection too: on taking the keyboard it puts that one back on the page.
    commands.setTextSelection({ from: text.length - 3, to: text.length + 1 });
    let node: Node = box.querySelector("p")!;
    while (node.firstChild) node = node.firstChild; // the words of a comment being written stand in a highlight
    getSelection()!.setBaseAndExtent(node, text.length - 4, node, text.length);
  }, WORDS);
  await control.evaluate((el: HTMLElement) => el.focus());
  await expect(control).toBeFocused();
  expect(await selected(page), "the words are still selected").toBe("four");
}

/** Presses `key`; true when something on the page stopped it. */
async function stopped(page: Page, key: string) {
  await page.evaluate(() => {
    const w = window as unknown as { keyStopped?: boolean };
    w.keyStopped = undefined;
    const last = (event: KeyboardEvent) => {
      if (["Alt", "Meta", "Shift", "Control"].includes(event.key)) return;
      w.keyStopped = event.defaultPrevented;
      window.removeEventListener("keydown", last);
    };
    window.addEventListener("keydown", last);
  });
  await page.keyboard.press(key);
  return page.evaluate(() => (window as unknown as { keyStopped?: boolean }).keyStopped);
}

async function leaves(page: Page, control: Locator, keys = KEYS) {
  for (const key of keys) {
    await aim(page, control);
    expect.soft(await stopped(page, key), `${key} is kept from the text`).toBe(true);
    await expect.soft(editorOf(page), `the words after ${key}`).toHaveText(WORDS, { timeout: 500 });
    expect.soft(await selected(page), `the selection after ${key}`).toBe("four");
  }
}

test("top bar, format bar and sidebar row", async ({ page }) => {
  await start(page);
  await leaves(page, page.getByRole("button", { name: "Export", exact: true }));
  await leaves(page, bar(page, "Undo"));
  await leaves(page, page.locator('[data-group="manuscript"] .entry-main').first());
});

test("More, shut and open", async ({ page }) => {
  await page.setViewportSize({ width: 720, height: 700 });
  await start(page);
  const more = page.getByRole("button", { name: "More formatting", exact: true });
  await leaves(page, more);
  await more.click();
  await leaves(page, page.locator(".toolbar-popover.is-more button:enabled").first());
});

test("the Fragments and Research panels", async ({ page }) => {
  await start(page);
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  const fragments = page.locator(".fragment-aside");
  await leaves(page, fragments.locator("button:enabled").first());
  // The panel itself: Space and Enter press nothing there.
  await fragments.evaluate((el: HTMLElement) => { el.tabIndex = -1; });
  await leaves(page, fragments, [...KEYS, "Space", "Enter", "Shift+Enter"]);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await leaves(page, page.locator(".research-aside button:enabled").first());
});

test("the Find bar and the project's search results", async ({ page }) => {
  await start(page);
  await editorOf(page).press("Meta+f");
  await leaves(page, page.locator(".find-bar button:enabled").first());
  await page.getByRole("textbox", { name: "Search project" }).fill("two");
  await leaves(page, page.locator(".find-hits button").first());
});

test("the comment box", async ({ page }) => {
  await start(page);
  await editorOf(page).press("Meta+a");
  await page.getByRole("button", { name: "Comment on selection" }).click();
  // The card takes the keyboard into its field first: the words are chosen again only after that.
  await expect(page.getByLabel("Comment", { exact: true })).toBeFocused();
  await leaves(page, page.locator(".comment-layer").getByRole("button", { name: "Cancel", exact: true }));
});

test("Settings: a tab, a switch and the slider", async ({ page }) => {
  await start(page);
  await openSettingsGroup(page, "Writing", "Focus mode");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await leaves(page, dialog.getByRole("checkbox").first());
  // A slider uses the arrows itself: only the writing keys. So does a tab strip, last: they leave the tab.
  await leaves(page, dialog.getByRole("slider", { name: "Dimmed text opacity" }), [...KEYS.filter((key) => !/Arrow|Home/.test(key)), "Space"]);
  await leaves(page, dialog.getByRole("tab", { name: "Writing", exact: true }), KEYS.filter((key) => !/Left|Home/.test(key)));
});

test("the PDF pane", async ({ page }) => {
  const pdf = Buffer.from(await textPdf([["Source PDF page one"]]));
  await start(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "source.pdf", mimeType: "application/pdf", buffer: pdf });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await source.getByRole("button", { name: "Open beside" }).click();
  const viewer = page.locator('[role="region"][aria-label="PDF: source.pdf"]');
  await expect(viewer.locator(".pdf-page")).toHaveCount(1);
  await leaves(page, page.locator('.split-pane[data-side="right"] button:enabled').first());
});

test("the export preview", async ({ page }) => {
  await start(page);
  await page.getByRole("button", { name: "Export", exact: true }).click();
  await page.getByRole("menuitem", { name: "Preview PDF" }).click();
  const preview = page.getByRole("dialog", { name: "PDF preview" });
  await expect(preview.locator("canvas").first()).toBeVisible({ timeout: 30_000 });
  await leaves(page, preview.getByRole("button", { name: "Close", exact: true }));
});

test("Space and Enter still press what has the focus", async ({ page }) => {
  await start(page);
  const exportButton = page.getByRole("button", { name: "Export", exact: true });
  for (const key of ["Enter", "Space"]) {
    await aim(page, exportButton);
    expect.soft(await stopped(page, key), `${key} on Export`).toBe(false);
    await expect(page.getByRole("menu", { name: "Export" })).toBeVisible();
    await page.mouse.click(800, 700);
    await expect(page.getByRole("menu", { name: "Export" })).toHaveCount(0);
  }
  await expect(editorOf(page)).toHaveText(WORDS);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const list = page.locator(".research-aside details", { has: page.locator("summary", { hasText: "Bibliography" }) });
  await aim(page, list.locator("summary"));
  expect.soft(await stopped(page, "Enter"), "Enter on a summary").toBe(false);
  await expect(list).toHaveAttribute("open", "");
});

test("arrows still move in a bar, a list and a tab strip, and move a slider", async ({ page }) => {
  await start(page);
  await aim(page, bar(page, "Undo"));
  await page.keyboard.press("ArrowRight");
  await expect(bar(page, "Undo")).not.toBeFocused();
  await expect(page.locator(".format-bar :focus")).toHaveCount(1);
  const row = page.locator('[data-group="manuscript"] .entry-main').first();
  await aim(page, row);
  await page.keyboard.press("ArrowRight");
  await expect(row).not.toBeFocused();
  await expect(page.locator(".sidebar :focus")).toHaveCount(1);
  await openSettingsGroup(page, "Writing", "Focus mode");
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await aim(page, dialog.getByRole("tab", { name: "Writing", exact: true }));
  await page.keyboard.press("ArrowRight");
  await expect(dialog.getByRole("tab", { name: "Writing", exact: true })).not.toBeFocused();
  await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  const slider = dialog.getByRole("slider", { name: "Dimmed text opacity" });
  const before = await slider.inputValue();
  await aim(page, slider);
  await page.keyboard.press("ArrowRight");
  await expect(slider).not.toHaveValue(before);
  await expect(editorOf(page)).toHaveText(WORDS);
});

test("Cmd shortcuts, Tab, function and page keys pass", async ({ page }) => {
  await start(page);
  const button = page.getByRole("button", { name: "Export", exact: true });
  for (const key of ["Meta+c", "Meta+ArrowDown", "Tab", "Shift+Tab", "F5", "PageDown", "Home", "End"]) {
    await aim(page, button);
    expect.soft(await stopped(page, key), `${key} passes`).toBe(false);
  }
});

test("a key the writer chose still runs its command, and writes nothing", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({
    snapshot: { key: "h", alt: true }, newSection: { key: "d", ctrl: true },
  })));
  await start(page);
  for (const [key, name] of [["Alt+h", "Take snapshot"], ["Control+d", "New section"]]) {
    await aim(page, bar(page, "Undo"));
    await page.keyboard.press(key);
    await expect(page.getByRole("dialog", { name })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(editorOf(page)).toHaveText(WORDS);
  }
});

test("typing in the writing and in a field goes on working", async ({ page }) => {
  await start(page);
  await editorOf(page).press("End");
  await page.keyboard.type(" five");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  await page.keyboard.type("six");
  await expect(editorOf(page).locator("p")).toHaveText(["one two three four fiv", "six"]);
  const search = page.getByRole("textbox", { name: "Search project" });
  await search.click();
  await page.keyboard.type("tw o");
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Backspace");
  await expect(search).toHaveValue("two");
});

test("with only a caret behind, a key goes where it always went", async ({ page, browserName }) => {
  await start(page);
  await editorOf(page).press("End");
  // The keyboard on a row (Tab's way there; a click now gives it to the text); in WebKit (the Mac app) the writer
  // types on in the text all the same.
  const row = page.locator('[data-group="manuscript"] .entry-main').first();
  await row.focus();
  await expect(row).toBeFocused();
  expect(await stopped(page, "q")).toBe(false);
  if (browserName === "webkit") await expect(editorOf(page)).toHaveText(`${WORDS}q`);
});

test("a key that is part of a composed letter is left alone", async ({ page }) => {
  await start(page);
  await aim(page, bar(page, "Undo"));
  const prevented = await bar(page, "Undo").evaluate((el) =>
    !el.dispatchEvent(new KeyboardEvent("keydown", { key: "a", isComposing: true, bubbles: true, cancelable: true })));
  expect(prevented).toBe(false);
});

test("a long panel still scrolls by keys, with words selected beside it", async ({ page }) => {
  await start(page);
  await editorOf(page).fill(words("alpha", 900));
  await editorOf(page).press("Meta+a");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await editorOf(page).fill(WORDS);
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  const panel = page.locator(".fragment-aside");
  await panel.locator('button[aria-expanded="false"]').first().click();
  await panel.evaluate((el: HTMLElement) => { el.tabIndex = -1; });
  const top = () => panel.evaluate((el) => el.scrollTop);
  expect(await panel.evaluate((el) => el.scrollHeight - el.clientHeight), "the panel has something to scroll").toBeGreaterThan(200);
  for (const [key, moved] of [["ArrowDown", "down"], ["Space", "down"], ["PageDown", "down"], ["End", "down"], ["ArrowUp", "up"], ["Shift+Space", "up"], ["PageUp", "up"], ["Home", "up"]] as const) {
    await panel.evaluate((el, way) => { el.scrollTop = way === "down" ? 0 : el.scrollHeight; }, moved);
    const from = await top();
    await aim(page, panel);
    await page.keyboard.press(key);
    if (moved === "down") await expect.poll(top, `${key} scrolls down`).toBeGreaterThan(from);
    else await expect.poll(top, `${key} scrolls up`).toBeLessThan(from);
    await expect.soft(editorOf(page)).toHaveText(WORDS);
    expect.soft(await selected(page), `the selection after ${key}`).toBe("four");
    await page.waitForTimeout(400); // the browser's own scrolling glides: let it end before the next key
  }
});

test("with no words behind, every key is left as it was", async ({ page }) => {
  await create(page, "Key guard", "Chicago"); // a Chicago project has a Bibliography to go to
  // The Bibliography takes the writing's place: there is none on screen to protect.
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("go to bibliography");
  await page.getByRole("option", { name: /Go to Bibliography/ }).click();
  await expect(page.locator(".ProseMirror")).toHaveCount(0);
  const control = page.getByRole("checkbox", { name: "Include uncited sources" });
  // (Not Backspace: Playwright's WebKit goes back a page on it.)
  for (const key of ["q", "Space", "ArrowDown", "Shift+Home", "Control+h"]) {
    await control.focus();
    await expect(control).toBeFocused();
    expect.soft(await stopped(page, key), `${key} passes`).toBe(false);
  }
});
