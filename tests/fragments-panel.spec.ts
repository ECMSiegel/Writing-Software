import { test, expect, type Page } from "@playwright/test";
import { setPageView, setZoom } from "./pages-helpers";
import { editorCaughtUp } from "./editor-sync";

const words = (prefix: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${prefix}${i + 1}`).join(" ");

async function create(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(
    page.getByRole("textbox", { name: "Writing editor" }),
  ).toBeVisible();
}

async function keepAsFragment(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill(text);
  await editor.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await expect(editor).not.toContainText(text.split(" ")[0]);
}

/** A tucked sidebar (narrow windows, 850 x 600) is shown from its edge first, as a writer would (as tests/ws-fit.spec.ts). */
async function showSidebar(page: Page) {
  if (await page.locator(".sidebar-shell.is-overlay").count()) {
    await page.getByRole("button", { name: "Show sidebar" }).click();
    await expect(page.locator(".sidebar")).toBeVisible();
  }
}

async function openFragments(page: Page) {
  await showSidebar(page);
  await page
    .locator(".group-title")
    .filter({ hasText: /^Fragments$/ })
    .click();
  await expect(page.locator(".fragment-library")).toBeVisible();
}

/** Every fragment starts closed; this opens the one with that title (click on the title). */
async function openFragment(page: Page, title: string | RegExp) {
  const head = page
    .locator(".fragment-library .fragment-item")
    .filter({ hasText: title })
    .first()
    .getByRole("button", { name: title, exact: typeof title === "string" });
  await head.click();
  await expect(head).toHaveAttribute("aria-expanded", "true");
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
});

test("fragments panel shows the whole fragment, a count, and search", async ({
  page,
}) => {
  await create(page, "Fragments panel");
  await keepAsFragment(page, words("alpha", 200));
  await openFragments(page);

  await expect(page.locator(".fragment-count")).toHaveText("1 fragment");
  await openFragment(page, /^alpha1 /);
  const text = page.locator(".fragment-library .fragment-text").first();
  await expect(text).toContainText("alpha1 ");
  await expect(text).toContainText("alpha200");
  expect(
    await text.evaluate((node) => getComputedStyle(node).webkitLineClamp),
  ).toBe("none");
  await expect(page.locator(".fragment-library .fragment-body")).not.toHaveClass(
    /is-collapsed/,
  );
  await expect(page.getByRole("button", { name: "Show all" })).toHaveCount(0);

  const search = page.getByRole("textbox", { name: "Search fragments" });
  await search.fill("alpha200");
  await expect(page.locator(".fragment-count")).toHaveText("1 fragment");
  await search.fill("nothing like this");
  await expect(page.locator(".fragment-count")).toHaveText("0 fragments");
  await expect(page.locator(".fragment-empty")).toContainText(
    "No fragments match “nothing like this”.",
  );
  await search.fill("");
  await expect(page.locator(".fragment-count")).toHaveText("1 fragment");
});

test("empty library explains how to make a fragment", async ({ page }) => {
  await create(page, "Empty fragments");
  await openFragments(page);
  await expect(page.locator(".fragment-count")).toHaveText("0 fragments");
  await expect(page.locator(".fragment-empty")).toContainText(
    "No fragments yet. Select text in a section and choose Move to Fragments",
  );
});

test("two fragments both start closed: title and one preview line, nothing else", async ({
  page,
}) => {
  await create(page, "Two fragments");
  await keepAsFragment(page, "First idea " + words("one", 80));
  await keepAsFragment(page, "Second idea " + words("two", 80));
  await openFragments(page);

  const items = page.locator(".fragment-item");
  await expect(items).toHaveCount(2);
  for (const i of [0, 1]) {
    const item = items.nth(i);
    await expect(item.locator(".fragment-title")).toHaveAttribute("aria-expanded", "false");
    await expect(item.locator(".fragment-preview")).toBeVisible();
    // one line only
    const box = await item.locator(".fragment-preview").boundingBox();
    const lh = await item
      .locator(".fragment-preview")
      .evaluate((n) => parseFloat(getComputedStyle(n).lineHeight));
    expect(box!.height).toBeLessThanOrEqual(lh + 1);
    await expect(item.locator(".fragment-text")).toHaveCount(0);
    await expect(item.locator(".fragment-meta")).toHaveCount(0);
  }
  const lib = page.locator(".fragment-library");
  await expect(lib.getByRole("button", { name: /Insert .* at cursor/ })).toHaveCount(0);
  await expect(lib.getByRole("button", { name: /^Append / })).toHaveCount(0);
  await expect(lib.getByRole("button", { name: "Open in editor" })).toHaveCount(0);
  await expect(lib.getByRole("button", { name: /^Delete / })).toHaveCount(0);
  await expect(lib.getByLabel(/^Tags for /)).toHaveCount(0);
  await expect(lib.getByRole("button", { name: "Show all" })).toHaveCount(0);

  // Opening one does not open the other.
  await items.first().locator(".fragment-title").click();
  await expect(items.first().locator(".fragment-title")).toHaveAttribute("aria-expanded", "true");
  await expect(items.nth(1).locator(".fragment-title")).toHaveAttribute("aria-expanded", "false");
  await expect(items.first().getByRole("button", { name: "Open in editor" })).toBeVisible();
  await expect(items.first().getByLabel(/^Tags for /)).toBeVisible();
  await expect(items.nth(1).getByRole("button", { name: "Open in editor" })).toHaveCount(0);
  await expect(items.first().locator(".fragment-text")).toContainText("one80");
});

test("a three-word fragment has a title and no duplicate preview", async ({ page }) => {
  await create(page, "Short fragment");
  await keepAsFragment(page, "Three short words.");
  await openFragments(page);
  const item = page.locator(".fragment-item").first();
  await expect(item.locator(".fragment-title")).toHaveText("Three short words.");
  await expect(item.locator(".fragment-preview")).toHaveCount(0);
});

test("renamed and automatic fragment titles remain distinct from their previews", async ({ page }) => {
  await create(page, "Renamed and automatic fragments");
  await keepAsFragment(page, "A second review is planned for the following spring.");
  await keepAsFragment(page, "The second automatic title starts here and continues afterward.");
  const renamed = page.locator('.sidebar-groups [data-group="fragments"] .entry-row').first();
  await renamed.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Title", { exact: true }).fill("Spring");
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  await openFragments(page);

  const items = page.locator(".fragment-item");
  await expect(items).toHaveCount(2);
  await expect(items.nth(0).locator(".fragment-title")).toHaveText("Spring");
  await expect(items.nth(0).locator(".fragment-preview")).toHaveText("A second review is planned for the following spring.");
  await expect(items.nth(1).locator(".fragment-title")).toHaveText("The second automatic title starts here and…");
  await expect(items.nth(1).locator(".fragment-preview")).toHaveText("continues afterward.");
});

// The card's project title: 120 characters, words a panel can wrap between.
const LONG_TITLE = "Long name ".repeat(12).trim().padEnd(120, "x");

test("a long project title wraps in fragment details without moving the list", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await create(page, LONG_TITLE);
  await keepAsFragment(page, "First fragment " + words("alpha", 30));
  await keepAsFragment(page, "Second fragment " + words("beta", 30));
  await openFragments(page);
  const panel = page.locator(".fragment-aside");
  const items = page.locator(".fragment-item");
  const orderBefore = await items.locator(".fragment-title").allTextContents();
  const scrollBefore = await panel.evaluate((node) => (node as HTMLElement).scrollTop);
  const title = items.first().locator(".fragment-title");
  const titleBefore = await title.textContent();
  await title.click();
  const meta = items.first().locator(".fragment-meta");
  await expect(meta).toContainText(LONG_TITLE);
  const panelBox = (await panel.boundingBox())!;
  const metaBox = (await meta.boundingBox())!;
  // One line's height: the computed line-height, or about 1.2 em where it is "normal".
  const lineHeight = await meta.evaluate((node) => {
    const style = getComputedStyle(node);
    return parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2;
  });
  expect(metaBox.height, "the meta line wraps").toBeGreaterThan(lineHeight * 1.5);
  expect(metaBox.x + metaBox.width).toBeLessThanOrEqual(panelBox.x + panelBox.width + 0.5);
  expect(await panel.evaluate((node) => (node as HTMLElement).scrollWidth <= (node as HTMLElement).clientWidth)).toBe(true);
  await expect(title).toHaveText(titleBefore!);
  // There and back: closing the row leaves the list where it was, in the same order.
  await title.click();
  await expect(items.first().locator(".fragment-meta")).toHaveCount(0);
  expect(await panel.evaluate((node) => (node as HTMLElement).scrollTop)).toBe(scrollBefore);
  await expect(items.locator(".fragment-title")).toHaveText(orderBefore);
});

// HS-2 pictures: three fragments in a project with a 120-character title (an automatic title, one renamed "Spring",
// and a long one); the library closed, then the renamed fragment open; light and dark.
for (const [width, height] of [[2560, 1415], [850, 600]] as const) {
  test(`HS-2 shots: fragment titles at ${width} x ${height}, closed and the renamed one open, light and dark`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await create(page, LONG_TITLE);
    await keepAsFragment(page, "A second review is planned for the following spring.");
    await keepAsFragment(page, "The second automatic title starts here and continues afterward.");
    await keepAsFragment(page, "A longer fragment " + words("gamma", 40));
    await showSidebar(page);
    const renamed = page.locator('.sidebar-groups [data-group="fragments"] .entry-row').first();
    await renamed.click({ button: "right" });
    await page.getByRole("menuitem", { name: "Rename", exact: true }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Title", { exact: true }).fill("Spring");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await openFragments(page);
    await expect(page.locator(".fragment-item")).toHaveCount(3);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`hs2-${width}-closed-${scheme}.png`) });
    }
    await openFragment(page, "Spring");
    await expect(page.locator(".fragment-item").first().locator(".fragment-meta")).toContainText(LONG_TITLE);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`hs2-${width}-spring-open-${scheme}.png`) });
    }
  });
}

test("the keyboard opens and closes a fragment from its title", async ({ page }) => {
  await create(page, "Keys fragments");
  await keepAsFragment(page, "Keyed idea " + words("k", 30));
  await openFragments(page);
  const title = page.locator(".fragment-item .fragment-title").first();
  await title.focus();
  await page.keyboard.press("Enter");
  await expect(title).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("button", { name: "Open in editor" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(title).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("button", { name: "Open in editor" })).toHaveCount(0);
});

// The next two tests depend on the App wiring the new FragmentLibrary props
// (onEdit, onInsert, activeId). They fail until the integrator passes them.
test("insert at cursor puts the whole fragment into the main editor (needs App wiring)", async ({
  page,
}) => {
  await create(page, "Insert fragment");
  await keepAsFragment(page, words("gamma", 200));
  await openFragments(page);
  await openFragment(page, /^gamma1 /);
  const insert = page.getByRole("button", {
    name: /Insert .* at cursor/,
  });
  await expect(insert).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await insert.click();
  await expect(editor).toContainText("gamma200");
});

test("inline edits in the panel are saved to the fragment (needs App wiring)", async ({
  page,
}) => {
  await create(page, "Inline fragment");
  await keepAsFragment(page, "Original fragment words.");
  await openFragments(page);
  await openFragment(page, "Original fragment words.");
  const text = page.getByRole("textbox", {
    name: "Fragment text: Original fragment words.",
  });
  await text.click();
  await page.keyboard.press("End");
  await page.keyboard.type(" Edited inline.");
  await expect(text).toContainText("Edited inline.");
  await page.getByRole("button", { name: "Close fragment library" }).click();
  await openFragments(page);
  // HS-2: the text now runs on past the saved title, so the library reads "Original fragment words.…" with the rest
  // ("Edited inline.") under it; the item's text holds both, so the pattern is anchored at the start only.
  await openFragment(page, /^Original fragment words\.…/);
  await expect(
    page.locator(".fragment-library .fragment-text").first(),
  ).toContainText("Edited inline.");
});

test("an unsplit fragment opens in the editor without a restore strip", async ({
  page,
}) => {
  await create(page, "Restore strip");
  await keepAsFragment(page, words("delta", 40));
  await openFragments(page);
  await openFragment(page, /^delta1 /);
  await page.getByRole("button", { name: "Open in editor" }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText(words("delta", 40));
  await expect(page.getByText("Give these words a home")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Append to section" })).toHaveCount(0);
});

// FX-6: Move to Fragments is one project step. Cmd+Z takes back the text and the new fragment
// together, and each extraction is its own step however quickly the next follows. B4: the line goes with
// its paragraph, and undo selects the passage again.
const fragmentRows = (page: Page) =>
  page.locator('.sidebar-group[data-group="fragments"] .entry-row');

/** The editor's paragraphs (empty ones included) and the titles of the sidebar's fragment rows. */
async function textAndRows(page: Page) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraphs = await editor.evaluate((el: any) => {
    const out: string[] = [];
    el.editor.state.doc.forEach((node: any) => out.push(node.textContent));
    return out;
  });
  const rows = (await fragmentRows(page).allInnerTexts()).map((t) => t.trim());
  return { paragraphs, rows };
}

/** The words the editor has selected, and whether it has the keyboard. */
const selection = (page: Page) =>
  page.getByRole("textbox", { name: "Writing editor" }).evaluate((el: any) => {
    const { view, state } = el.editor;
    return { text: state.doc.textBetween(state.selection.from, state.selection.to, "\n"), focused: view.hasFocus() };
  });

/** Select one paragraph as a person would (triple click) and wait until the editor has read it. */
async function selectParagraph(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.locator("p", { hasText: text }).click({ clickCount: 3 });
  await editorCaughtUp(editor);
  await expect
    .poll(() => editor.evaluate((el: any) => {
      const { from, to } = el.editor.state.selection;
      return el.editor.state.doc.textBetween(from, to, "\n");
    }))
    .toBe(text);
}

async function twoParagraphs(page: Page, first: string, second: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  // Focus, not a click: ProseMirror counts a click within 500 ms and 10 px of the last one as the next of a double or
  // triple click, so a click here could turn selectParagraph's triple click into a single click and the browser's
  // own triple click would also take the paragraph break ("One.\n").
  await editor.focus();
  await page.keyboard.type(first);
  await page.keyboard.press("Enter");
  await page.keyboard.type(second);
  await expect.poll(() => textAndRows(page)).toEqual({ paragraphs: [first, second], rows: [] });
}

test("FX-6 (a): Cmd+Z takes back Move to Fragments whole, once, and Shift+Cmd+Z puts it back", async ({ page }) => {
  await create(page, "Fragment undo");
  await twoParagraphs(page, "Keep this line.", "Take this away.");
  await selectParagraph(page, "Take this away.");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await expect.poll(() => textAndRows(page)).toEqual({ paragraphs: ["Keep this line."], rows: ["Take this away."] });
  await expect(page.locator(".notice")).toContainText("Moved to Fragments.");

  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.locator("p", { hasText: "Keep this line." }).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => textAndRows(page)).toEqual({ paragraphs: ["Keep this line.", "Take this away."], rows: [] });
  await expect.poll(() => selection(page)).toEqual({ text: "Take this away.", focused: true });

  await page.keyboard.press("Shift+ControlOrMeta+z");
  await expect.poll(() => textAndRows(page)).toEqual({ paragraphs: ["Keep this line."], rows: ["Take this away."] });
});

test("FX-6 (b): two extractions within a second are two steps, undone and redone one at a time", async ({ page }) => {
  await create(page, "Fragment undo twice");
  await twoParagraphs(page, "One.", "Two.");
  const keep = page.getByRole("button", { name: "Move to Fragments" });

  // The time between the two clicks, as the page sees them.
  await page.evaluate(() => {
    const w = window as unknown as { __keepClicks: number[] };
    w.__keepClicks = [];
    document.addEventListener("click", (event) => {
      if ((event.target as Element).closest?.('button[aria-label="Move to Fragments"]')) w.__keepClicks.push(performance.now());
    }, true);
  });
  await selectParagraph(page, "One.");
  await keep.click();
  // The second selection is set through the editor in one step (not a triple click) so that, on a
  // loaded machine, the second click still lands inside the undo stack's one-second fold.
  await page.getByRole("textbox", { name: "Writing editor" }).evaluate((el: any) => {
    const doc = el.editor.state.doc;
    let from = -1;
    doc.forEach((node: any, offset: number) => { if (node.textContent === "Two.") from = offset + 1; });
    el.editor.commands.setTextSelection({ from, to: from + "Two.".length });
  });
  await keep.click();
  const clicks = await page.evaluate(() => (window as unknown as { __keepClicks: number[] }).__keepClicks);
  expect(clicks).toHaveLength(2);
  // The case only means something if the two extractions were inside the undo stack's one-second fold.
  expect(clicks[1] - clicks[0], "not run: the two extractions were not within 900 ms").toBeLessThan(900);
  // The first line went with its text; the last one left is kept.
  await expect.poll(() => textAndRows(page)).toEqual({ paragraphs: [""], rows: ["One.", "Two."] });

  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => textAndRows(page), { message: "undo 1" }).toEqual({ paragraphs: ["Two."], rows: ["One."] });
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => textAndRows(page), { message: "undo 2" }).toEqual({ paragraphs: ["One.", "Two."], rows: [] });
  await page.keyboard.press("Shift+ControlOrMeta+z");
  await expect.poll(() => textAndRows(page), { message: "redo 1" }).toEqual({ paragraphs: ["Two."], rows: ["One."] });
  await page.keyboard.press("Shift+ControlOrMeta+z");
  await expect.poll(() => textAndRows(page), { message: "redo 2" }).toEqual({ paragraphs: [""], rows: ["One.", "Two."] });
});

test.describe("FP39 screenshots", () => {
  test.skip(!process.env.FP39_SHOTS, "set FP39_SHOTS=1 to write screenshots");
  for (const floating of [false, true]) {
    for (const scheme of ["light", "dark"] as const) {
      test(`six fragments closed, one open: ${floating ? "floating" : "docked"} ${scheme}`, async ({ page }, testInfo) => {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        await page.addInitScript((on) => {
          const saved = JSON.parse(localStorage.getItem("folio.workspace.sidebar") ?? "{}") ?? {};
          localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ ...saved, floating: on }));
        }, floating);
        await page.setViewportSize({ width: floating ? 1600 : 1280, height: 800 });
        await page.goto("/");
        await create(page, "Shots");
        for (let i = 1; i <= 6; i++)
          await keepAsFragment(page, `Idea ${i} ` + words(`w${i}x`, 60));
        await openFragments(page);
        await page.screenshot({ path: testInfo.outputPath(`fp39-closed-${floating ? "floating" : "docked"}-${scheme}.png`) });
        await openFragment(page, /^Idea 2 /);
        await page.screenshot({ path: testInfo.outputPath(`fp39-open-${floating ? "floating" : "docked"}-${scheme}.png`) });
      });
    }
  }
});

for (const paged of [true, false]) {
  test(`fragment origin wraps within the paper at both zooms, paged=${paged}`, async ({ page }, info) => {
    await page.setViewportSize({ width: 2560, height: 1415 });
    await page.goto("/");
    await create(page, "Fragment origin");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("A long section title ".repeat(5).trim());
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await keepAsFragment(page, "Three short words.");
    await page.locator("aside.sidebar").getByText("Three short words.").first().click();
    const origin = page.locator(".origin");
    await expect(origin).toContainText("Kept from");
    await setPageView(page, paged);
    for (const zoom of [75, 125]) {
      await setZoom(page, zoom);
      for (const size of [{ width: 2560, height: 1415 }, { width: 850, height: 600 }]) {
        await page.setViewportSize(size);
        await page.mouse.move(size.width - 20, size.height / 2);
        await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
        for (const scheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme: scheme });
          await expect.poll(() => origin.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
          await expect(origin).toBeInViewport();
          await page.screenshot({ path: info.outputPath(`origin-${size.width}-${zoom}-${scheme}.png`) });
        }
      }
    }
  });
}

// B8: what the library does to the project is a step of undo.

/** What is saved of the sections and of the one fragment. */
const savedWork = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const fragment = p.entries.find((e: any) => e.kind === "fragment");
    return {
      // A step remakes `text` with one newline between paragraphs, the editor writes two.
      sections: p.order.map((id: string) => p.entries.find((e: any) => e.id === id).text.trim().replace(/\n+/g, "\n")),
      uses: (fragment.uses ?? []).length as number,
      tags: (fragment.tags ?? []).join(","),
    };
  });

/** One fragment, open in the library beside the section that `before` words were then typed in. */
async function library(page: Page, before: string) {
  await keepAsFragment(page, "Borrowed words.");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type(before);
  await openFragments(page);
  await openFragment(page, "Borrowed words.");
  return editor;
}

/** The change just made is taken back by one press, and put back by one. */
async function undoneAndRedone(page: Page, before: object, after: object) {
  await expect.poll(() => savedWork(page)).toEqual(after);
  await page.keyboard.press("ControlOrMeta+z");
  await expect.poll(() => savedWork(page), { message: "undo" }).toEqual(before);
  await page.keyboard.press("Shift+ControlOrMeta+z");
  await expect.poll(() => savedWork(page), { message: "redo" }).toEqual(after);
}

test("insert at cursor is one step: one press takes back the words and the use", async ({ page }) => {
  await create(page, "Undo an insert");
  const editor = await library(page, "Mine.");
  const before = { sections: ["Mine."], uses: 0, tags: "" };
  await expect.poll(() => savedWork(page)).toEqual(before);
  await page.getByRole("button", { name: /Insert .* at cursor/ }).click();
  await expect(editor).toContainText("Borrowed words.");
  await expect.poll(async () => (await savedWork(page)).uses).toBe(1);
  await undoneAndRedone(page, before, await savedWork(page));
});

test("append to the open section is one step", async ({ page }) => {
  await create(page, "Undo an append");
  const editor = await library(page, "Mine.");
  const before = { sections: ["Mine."], uses: 0, tags: "" };
  await expect.poll(() => savedWork(page)).toEqual(before);
  await page.getByRole("button", { name: /Append .* to section/ }).click();
  await expect(editor).toContainText("Borrowed words.");
  await expect.poll(async () => (await savedWork(page)).uses).toBe(1);
  await undoneAndRedone(page, before, await savedWork(page));
});

test("append to a section that is not open is one step", async ({ page }) => {
  await create(page, "Undo a closed append");
  await keepAsFragment(page, "Borrowed words.");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await editor.fill("Other.");
  await page.locator('[data-group="manuscript"] .entry-main').first().click();
  await openFragments(page);
  await openFragment(page, "Borrowed words.");
  await page.getByRole("button", { name: /Section to append/ }).click();
  await page.getByRole("option", { name: "Second" }).click();
  const before = { sections: ["", "Other."], uses: 0, tags: "" };
  await expect.poll(() => savedWork(page)).toEqual(before);
  await page.getByRole("button", { name: /Append .* to section/ }).click();
  await expect.poll(async () => (await savedWork(page)).uses).toBe(1);
  const after = await savedWork(page);
  expect(after.sections[1]).toContain("Borrowed words.");
  await undoneAndRedone(page, before, after);
});

test("a tag edit is undone and redone, and the field follows", async ({ page }) => {
  await create(page, "Undo a tag");
  const editor = await library(page, "Mine.");
  const tags = page.getByRole("textbox", { name: "Tags for Borrowed words." });
  const before = { sections: ["Mine."], uses: 0, tags: "" };
  await expect.poll(() => savedWork(page)).toEqual(before);
  await tags.fill("alpha, beta");
  await editor.click(); // the field keeps its tags when it is left
  await undoneAndRedone(page, before, { ...before, tags: "alpha,beta" });
  await expect(tags).toHaveValue("alpha, beta");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(tags).toHaveValue("");
});
