import { test, expect, type Locator, type Page } from "@playwright/test";
import { create, dense, seedBlocks, setPageView, settle } from "./pages-helpers";
import { runFromPalette, setupPanel } from "./helpers/documentSetup";
import { seedSections } from "./helpers/sectionScroll";

// F8: a double-click on a sheet's top or bottom margin edits the page header or footer where it stands.

test.use({ viewport: { width: 1440, height: 900 } });

type Side = "header" | "footer";
const NAME = { header: "Page header", footer: "Page footer" } as const;
const KEY = { header: "pageHeaderText", footer: "pageFooterText" } as const;

const band = (scope: Page | Locator, side: Side, sheet: number) => scope.locator(`.page-edge[data-page="${sheet}"][data-side="${side}"]`);
/** The bands take no pointer, so Playwright is told to press where they stand. */
const THERE = { force: true };
const field = (page: Page, side: Side) => page.getByRole("textbox", { name: NAME[side], exact: true });
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
/** The labels of one side of one sheet, the open field's own box aside. */
const labels = (page: Page, side: Side, sheet: number) =>
  page.locator(`.page-label:not(.page-edge-field)[data-page="${sheet}"]${side === "header" ? '[data-position^="top"]' : "[data-footer]"}`);

/** Puts document settings (and workspace settings) into the stored project; `paged` reloads them in. */
async function paged(page: Page, title: string, settings: Record<string, unknown> = {}, template = "Blank") {
  await create(page, title, template);
  await page.evaluate((patch) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.documentSettings = { ...(p.documentSettings ?? {}), ...patch };
    localStorage.setItem(key, JSON.stringify(p));
  }, settings);
  await seedBlocks(page, dense(30));
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
  await settle(page);
}

/** The caret at the end of paragraph `n`, proved by typing: what is typed lands there. */
async function caretAtEndOf(page: Page, n: number) {
  const paragraph = editor(page).locator("p").nth(n);
  await paragraph.click();
  // Not End: on a Mac that scrolls the whole page to the bottom, gliding, and leaves the caret.
  await page.keyboard.press("Meta+ArrowRight");
  await page.keyboard.type("Q");
  return paragraph;
}
async function caretStays(page: Page, paragraph: Locator) {
  const before = (await paragraph.textContent())!;
  const at = before.indexOf("Q");
  await page.keyboard.type("Z");
  await expect(paragraph).toHaveText(before.slice(0, at + 1) + "Z" + before.slice(at + 1));
}

async function noSheetText(page: Page) {
  expect(await page.locator(".editor-paper").evaluateAll((all) => all.map((el) => el.textContent ?? "").join(" "))).not.toMatch(/Page (header|footer)/);
}

test("a double-click on the top margin edits every sheet's header in place; Escape gives the caret back", async ({ page }) => {
  await paged(page, "Edge header");
  const paragraph = await caretAtEndOf(page, 3);
  const sheets = await page.locator(".page-sheet").count();
  await band(page, "header", 1).dblclick(THERE);
  const input = field(page, "header");
  await expect(input).toBeFocused();
  await expect(setupPanel(page)).toBeVisible();
  await input.pressSequentially("Siegel");
  await expect(input).toHaveValue("Siegel");
  await expect(input).toBeFocused();
  await expect(setupPanel(page).getByRole("textbox", { name: "Page header text" })).toHaveValue("Siegel");
  for (let sheet = 0; sheet < sheets; sheet++) {
    if (sheet === 1) await expect(labels(page, "header", sheet)).toHaveCount(0);
    else await expect(labels(page, "header", sheet)).toHaveText("Siegel");
  }
  // The footer's number, on the same sheet, stays.
  await expect(page.locator('.page-label[data-page="1"][data-position^="bottom"]')).toHaveCount(1);
  expect(await input.evaluate((el) => !!el.closest("[aria-hidden]"))).toBe(false);
  await noSheetText(page);
  await page.keyboard.press("Escape");
  await expect(input).toHaveCount(0);
  await expect(setupPanel(page)).toBeVisible();
  for (let sheet = 0; sheet < sheets; sheet++) await expect(labels(page, "header", sheet)).toHaveText("Siegel");
  await expect(editor(page)).toBeFocused();
  await caretStays(page, paragraph);
});

const scrolled = (page: Page) => page.locator(".writer-scroll").first().evaluate((el) => el.scrollTop);
/** The focused section's selection. */
const selected = (writer: Locator) => writer.evaluate((el: any) => el.editor.state.selection.toJSON() as { anchor: number; head: number });

/** A double-click as the hand makes it, stopping between the two presses; the view may not move between them. */
async function twice(page: Page, target: Locator, between?: () => Promise<void>) {
  await target.scrollIntoViewIfNeeded();
  const box = (await target.boundingBox())!;
  const top = await scrolled(page);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await settle(page);
  expect(await scrolled(page), "the view between the two clicks").toBe(top);
  await between?.();
  await page.mouse.down({ clickCount: 2 });
  // Read while the second press is held: once the field has the keyboard the page's own selection is gone.
  expect(await page.evaluate(() => window.getSelection()!.toString()), "no word selected").toBe("");
  await page.mouse.up({ clickCount: 2 });
}

test("one click in a margin does what it did: the page's end below, the next page's start above", async ({ page }) => {
  await create(page, "Edge one click");
  await seedBlocks(page, Array.from({ length: 80 }, (_, i) => ({ type: "paragraph", content: [{ type: "text", text: `line ${i + 1}` }] })));
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(2);
  await settle(page);
  const { prevEnd, nextStart } = await editor(page).evaluate((el: any) => {
    const spacer = el.querySelector(".page-spacer:not([data-inline])")!;
    const above = spacer.previousElementSibling!;
    return {
      prevEnd: el.editor.view.posAtDOM(above, above.childNodes.length) as number,
      nextStart: el.editor.view.posAtDOM(spacer.nextElementSibling, 0) as number,
    };
  });
  const head = async () => (await selected(editor(page))).head;
  await band(page, "footer", 0).click(THERE);
  await expect.poll(head).toBe(prevEnd);
  await band(page, "header", 1).click(THERE);
  await expect.poll(head).toBe(nextStart);
  await expect(editor(page)).toBeFocused();
  await expect(page.locator(".page-edge-field")).toHaveCount(0);
});

for (const key of ["Enter", "Escape"]) {
  test(`a double-click selects no word, and ${key} puts back the caret from before it`, async ({ page }) => {
    await paged(page, `Edge back ${key}`);
    await caretAtEndOf(page, 3);
    const before = await selected(editor(page));
    // The caret out of sight: giving it back does not move the view.
    await twice(page, band(page, "footer", 2));
    await expect(field(page, "footer")).toBeFocused();
    await settle(page);
    const top = await scrolled(page);
    await page.keyboard.press(key);
    await expect(editor(page)).toBeFocused();
    await settle(page);
    expect(await selected(editor(page))).toEqual(before);
    expect(await scrolled(page)).toBe(top);
  });
}

test("a selection comes back after the double-click too", async ({ page }) => {
  await paged(page, "Edge back selection");
  await caretAtEndOf(page, 1);
  // Set, not typed: a run of Shift+Left now and then loses a press under load.
  await editor(page).evaluate((el: any) => {
    const end = el.editor.state.selection.head;
    el.editor.commands.setTextSelection({ from: end - 6, to: end });
  });
  const before = await selected(editor(page));
  expect(before.head - before.anchor).toBe(6);
  await twice(page, band(page, "header", 1));
  await expect(field(page, "header")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(editor(page)).toBeFocused();
  expect(await selected(editor(page))).toEqual(before);
});

test("a double-click after the palette's field gives the caret back too", async ({ page }) => {
  await paged(page, "Edge after palette");
  await caretAtEndOf(page, 3);
  const before = await selected(editor(page));
  await runFromPalette(page, "Edit page header");
  await expect(field(page, "header")).toBeFocused();
  await twice(page, band(page, "footer", 1));
  await expect(field(page, "footer")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(editor(page)).toBeFocused();
  expect(await selected(editor(page))).toEqual(before);
});

/** Three sheets, the last of two lines, the caret in paragraph 3 of the first. */
async function twoLineEnd(page: Page, title: string) {
  const short = (n: number) => Array.from({ length: n }, (_, i) => ({ type: "paragraph", content: [{ type: "text", text: `line ${i + 1}` }] }));
  await create(page, title);
  await seedBlocks(page, short(80));
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(2);
  await settle(page);
  const perSheet = await editor(page).evaluate((el) => {
    const first = el.querySelector(".page-spacer:not([data-inline])")!;
    return Array.from(el.querySelectorAll("p")).filter((p) => first.compareDocumentPosition(p) & Node.DOCUMENT_POSITION_PRECEDING).length;
  });
  await seedBlocks(page, short(perSheet * 2 + 2));
  await setPageView(page, true);
  await expect(page.locator(".page-sheet")).toHaveCount(3);
  await settle(page);
  await caretAtEndOf(page, 3);
}

/** Scrolls until the band's top or bottom stands `by` of its height inside that edge of the view (1: all of it). */
async function against(page: Page, target: Locator, edge: "top" | "bottom", by = 1) {
  const scroller = page.locator(".writer-scroll").first();
  const box = (await target.boundingBox())!, view = (await scroller.boundingBox())!;
  const move = edge === "top"
    ? box.y + box.height - (view.y + box.height * by) - 1
    : box.y - (view.y + view.height - box.height * by) + 1;
  await scroller.evaluate((el, move) => { el.scrollTop += move; }, move);
  await settle(page);
  return (await target.boundingBox())!;
}

async function fieldInView(page: Page) {
  const box = (await page.locator(".page-edge-field input").boundingBox())!;
  const view = (await page.locator(".writer-scroll").first().boundingBox())!;
  expect(box.y, "the field's top is in the view").toBeGreaterThanOrEqual(view.y - 1);
  expect(box.y + box.height, "the field's foot is in the view").toBeLessThanOrEqual(view.y + view.height + 1);
}

/** The line a single click lands on is out of sight, so that click scrolls to it, as it always has. */
for (const [what, side, sheet, edge] of [
  ["a footer at the top of the view", "footer", 0, "top"],
  ["a header at the bottom of the view", "header", 1, "bottom"],
  ["the footer of a last sheet of two lines", "footer", 2, "top"],
] as const) {
  for (const setup of ["already open", "shut"] as const) {
    test(`a double-click on ${what} opens its field and puts the page back; Document setup ${setup}`, async ({ page }) => {
      await twoLineEnd(page, `Edge far ${side} ${sheet} ${setup}`);
      if (setup === "already open") {
        await runFromPalette(page, "Document setup: Header and footer");
        await settle(page);
        await caretAtEndOf(page, 4);
      }
      const before = await selected(editor(page));
      const box = await against(page, band(page, side, sheet), edge);
      const x = box.x + box.width / 2, y = box.y + box.height / 2;
      const top = await scrolled(page);
      await page.mouse.click(x, y);
      await settle(page);
      expect(await scrolled(page), "the single click scrolls to its line").not.toBe(top);
      await page.mouse.down({ clickCount: 2 });
      await page.mouse.up({ clickCount: 2 });
      await expect(field(page, side)).toBeFocused();
      await expect(page.locator(".page-edge-field")).toHaveAttribute("data-page", String(sheet));
      await settle(page);
      // With the panel shut it opens now and the sheet is redrawn narrower, so only the sight of the field is sure.
      if (setup === "already open") expect(await scrolled(page), "the page is where it was at the first press").toBe(top);
      await fieldInView(page);
      const open = await scrolled(page);
      await page.keyboard.press("Escape");
      await expect(editor(page)).toBeFocused();
      await settle(page);
      expect(await selected(editor(page))).toEqual(before);
      expect(await scrolled(page)).toBe(open);
    });
  }
}

test("two slow clicks on a margin open nothing, even where the first one scrolls", async ({ page }) => {
  await twoLineEnd(page, "Edge slow clicks");
  const box = await against(page, band(page, "footer", 2), "top");
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await settle(page);
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await settle(page);
  await expect(page.locator(".page-edge-field")).toHaveCount(0);
});

test("a margin mostly out of sight: the double-click brings its field into view", async ({ page }) => {
  await twoLineEnd(page, "Edge half out");
  // A quarter of the header's margin shows at the foot of the view, so the field's place is below it.
  const box = await against(page, band(page, "header", 1), "bottom", 0.25);
  const view = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, (box.y + view.y + view.height) / 2);
  await expect(field(page, "header")).toBeFocused();
  await settle(page);
  await fieldInView(page);
});

test("over text that changed while the field was open, the caret stays where it is", async ({ page }) => {
  await paged(page, "Edge back changed");
  await caretAtEndOf(page, 3);
  const before = await selected(editor(page));
  await twice(page, band(page, "header", 1));
  await expect(field(page, "header")).toBeFocused();
  await editor(page).evaluate((el: any) => el.editor.commands.insertContentAt(1, "New "));
  const now = await selected(editor(page));
  expect(now).not.toEqual(before);
  await page.keyboard.press("Enter");
  await expect(editor(page)).toBeFocused();
  expect(await selected(editor(page))).toEqual(now);
});

test("in Scroll through sections a double-click on another section gives the keyboard back to the caret's", async ({ page }) => {
  await seedSections(page, { count: 3, scroll: true, blocks: () => dense(3) });
  const slot = (n: number) => page.locator(".section-slot").nth(n);
  const writer = (n: number) => slot(n).locator(".writing-surface");
  await expect(writer(1)).toBeVisible();
  await settle(page);
  await writer(0).locator("p").first().click();
  await page.keyboard.press("Meta+ArrowRight");
  await settle(page); // the editor reads a moved caret a moment later
  const before = await selected(writer(0));
  await twice(page, band(slot(1), "header", 0));
  await expect(slot(1).locator(".page-edge-field input")).toBeFocused();
  await settle(page);
  const top = await scrolled(page);
  await page.keyboard.press("Escape");
  await expect(writer(0)).toBeFocused();
  await settle(page);
  expect(await selected(writer(0))).toEqual(before);
  expect(await scrolled(page)).toBe(top);
});

test("in a split a double-click on the other pane gives the keyboard back to the caret's", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await seedSections(page, { count: 2, blocks: () => dense(3) });
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  const panes = page.locator(".split-pane");
  await expect(panes.nth(1).locator(".page-sheet").first()).toBeVisible();
  await settle(page);
  const writer = (n: number) => panes.nth(n).locator(".writing-surface");
  await writer(0).locator("p").first().click();
  await page.keyboard.press("Meta+ArrowRight");
  await settle(page); // the editor reads a moved caret a moment later
  const before = await selected(writer(0));
  await twice(page, band(panes.nth(1), "footer", 0));
  await expect(panes.nth(1).locator(".page-edge-field input")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(writer(0)).toBeFocused();
  expect(await selected(writer(0))).toEqual(before);
});

test("page 1 with Different first page says why in a notice and opens nothing", async ({ page }) => {
  await paged(page, "Edge first page", { pageFirstDifferent: true });
  await band(page, "header", 0).click(THERE);
  await settle(page);
  await expect(page.locator(".notice"), "one click says nothing").toHaveCount(0);
  await band(page, "header", 0).dblclick(THERE);
  await expect(page.locator(".notice")).toContainText("Different first page is on, so page 1 has no header.");
  await expect(page.locator(".page-edge-field")).toHaveCount(0);
  await noSheetText(page);
  await band(page, "footer", 1).dblclick(THERE);
  await expect(field(page, "footer")).toBeFocused();
});

test("a Chicago title page says it has no footer, not that Different first page is on", async ({ page }) => {
  await paged(page, "Edge title page", {}, "Chicago");
  await band(page, "footer", 0).dblclick(THERE);
  await expect(page.locator(".notice")).toContainText("This title page has no footer.");
  await expect(page.locator(".page-edge-field")).toHaveCount(0);
});

for (const side of ["header", "footer"] as const) {
  test(`the palette's Edit page ${side} opens the field, and Enter gives the caret back`, async ({ page }) => {
    await paged(page, `Edge palette ${side}`, { pageFirstDifferent: true });
    const paragraph = await caretAtEndOf(page, 0);
    await runFromPalette(page, `Edit page ${side}`);
    const input = field(page, side);
    await expect(input).toBeFocused();
    // Different first page: the first sheet that takes one, never a notice.
    await expect(page.locator(".page-edge-field")).toHaveAttribute("data-page", "1");
    await expect(page.locator(".notice")).toHaveCount(0);
    // Brought into view (toBeInViewport misreads boxes inside CSS zoom).
    await expect.poll(() => input.evaluate((el) => {
      const box = el.getBoundingClientRect(), view = el.closest(".writer-scroll")!.getBoundingClientRect();
      return box.top >= view.top && box.bottom <= view.bottom;
    })).toBe(true);
    await page.keyboard.type("Draft");
    await page.keyboard.press("Enter");
    await expect(input).toHaveCount(0);
    await expect(editor(page)).toBeFocused();
    await expect(labels(page, side, 2)).toHaveText("Draft");
    await caretStays(page, paragraph);
  });
}

test("Edit page header from the menu bar opens the field", async ({ page }) => {
  await paged(page, "Edge menu");
  await editor(page).locator("p").first().click();
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "page.editHeader" })));
  await expect(field(page, "header")).toBeFocused();
});

test("Cmd+Z in the field is the field's own; afterwards one Cmd+Z takes the whole burst", async ({ page }) => {
  await paged(page, "Edge undo");
  await caretAtEndOf(page, 0);
  const text = await editor(page).textContent();
  await band(page, "header", 0).dblclick(THERE);
  const input = field(page, "header");
  await input.pressSequentially("Siegel");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(input).not.toHaveValue("Siegel");
  await expect(input).toBeFocused();
  expect(await editor(page).textContent()).toBe(text);
  await input.fill("Siegel");
  await page.keyboard.press("Enter");
  await expect(labels(page, "header", 0)).toHaveText("Siegel");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(page.locator('.page-label[data-position^="top"]')).toHaveCount(0);
  expect(await editor(page).textContent()).toBe(text);
});

test("a double-click on a word that runs on through a margin selects the word", async ({ page }) => {
  await create(page, "Edge tall row");
  const cell = (text: string) => ({ type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
  // A row taller than a sheet cannot be broken, so its words stand in the margins too.
  const tall = Array.from({ length: 900 }, (_, i) => `word${i}`).join(" ");
  await seedBlocks(page, [{ type: "table", content: [{ type: "tableRow", content: [cell(tall), cell("b")] }] }]);
  await setPageView(page, true);
  await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
  await settle(page);
  const margin = band(page, "header", 1);
  await margin.scrollIntoViewIfNeeded();
  await settle(page);
  const box = (await margin.boundingBox())!;
  const text = (await editor(page).locator("td p").first().boundingBox())!;
  await page.mouse.dblclick(text.x + 20, box.y + box.height / 2);
  await expect.poll(() => page.evaluate(() => window.getSelection()!.toString().trim())).toMatch(/^word\d+$/);
  await expect(page.locator(".page-edge-field")).toHaveCount(0);
});

test("a field open when Page view is left does not come back with it", async ({ page }) => {
  await paged(page, "Edge view left");
  const toggle = () => page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "view.pageView" })));
  await caretAtEndOf(page, 0);
  await runFromPalette(page, "Edit page header");
  await expect(field(page, "header")).toBeFocused();
  await toggle();
  await expect(page.locator(".is-continuous").first()).toBeVisible();
  const paragraph = await caretAtEndOf(page, 1);
  await toggle();
  await expect(page.locator(".page-sheet").first()).toBeVisible();
  await settle(page);
  await expect(page.locator(".page-edge-field")).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
  await caretStays(page, paragraph);
});

test("leaving the field by a click in the text closes it", async ({ page }) => {
  await paged(page, "Edge blur");
  await band(page, "footer", 0).dblclick(THERE);
  await field(page, "footer").pressSequentially("Draft");
  await editor(page).locator("p").first().click();
  await expect(page.locator(".page-edge-field")).toHaveCount(0);
  await expect(labels(page, "footer", 0)).toHaveText("Draft");
});

test("beside a top number the words are edited and the number stays", async ({ page }) => {
  await paged(page, "Edge joined", { pageHeaderText: "Siegel", pageNumberPosition: "top-right" });
  await expect(labels(page, "header", 1)).toHaveText("Siegel 2");
  await band(page, "header", 1).dblclick(THERE);
  const box = page.locator(".page-edge-field");
  await expect(box.locator(".page-edge-number")).toHaveText(" 2");
  await expect(labels(page, "header", 1)).toHaveCount(0);
  await page.keyboard.type(" Draft");
  await expect(labels(page, "header", 2)).toHaveText("Siegel Draft 3");
  await page.keyboard.press("Enter");
  await expect(labels(page, "header", 1)).toHaveText("Siegel Draft 2");
});

test("sixty wide letters beside a top number stay inside the text column, and the number stays", async ({ page }) => {
  await paged(page, "Edge long", { pageHeaderText: "W".repeat(60), pageNumberPosition: "top-right" }, "APA 7 student paper");
  const label = labels(page, "header", 1);
  await expect(label).toHaveText(`${"W".repeat(60)} 2`);
  const measured = () => label.evaluate((el) => {
    const column = el.closest(".editor-paper")!.querySelector(".writing-surface")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    const number = (el.lastElementChild ?? el).getBoundingClientRect(); // without the cut there are no parts
    return { left: box.left - column.left, right: column.right - box.right, number: column.right - number.right, width: number.width };
  });
  const at = await measured();
  expect(at.left).toBeGreaterThanOrEqual(-1);
  expect(at.right).toBeGreaterThanOrEqual(-1);
  expect(at.number).toBeGreaterThanOrEqual(-1);
  expect(at.width).toBeGreaterThan(0);
  await band(page, "header", 1).dblclick(THERE);
  const open = await page.locator(".page-edge-field").evaluate((el) => {
    const column = el.closest(".editor-paper")!.querySelector(".writing-surface")!.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return Math.min(box.left - column.left, column.right - box.right);
  });
  expect(open).toBeGreaterThanOrEqual(-1);
});

test("in a second pane the field opens in that pane", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await seedSections(page, { count: 2, blocks: () => dense(3) });
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2/ }).click({ modifiers: ["ControlOrMeta"] });
  const second = page.locator(".split-pane").nth(1);
  await expect(second.locator(".page-sheet").first()).toBeVisible();
  await settle(page);
  await band(second, "header", 0).dblclick(THERE);
  const input = field(page, "header");
  await expect(input).toBeFocused();
  await expect(second.locator(".page-edge-field")).toHaveCount(1);
  await expect(page.locator(".page-edge-field")).toHaveCount(1);
  await page.keyboard.press("Enter");
  // From the keys: the pane that has the caret.
  await second.locator(".writing-surface p").first().click();
  await runFromPalette(page, "Edit page footer");
  await expect(second.locator(".page-edge-field")).toHaveCount(1);
});

test("Scroll through sections: the field opens in the section double-clicked, or the one with the caret", async ({ page }) => {
  await seedSections(page, { count: 3, scroll: true, blocks: () => dense(3) });
  const slot = page.locator(".section-slot").nth(1);
  await slot.scrollIntoViewIfNeeded();
  await expect(slot.locator(".page-sheet").first()).toBeVisible();
  await settle(page);
  await band(slot, "footer", 0).dblclick(THERE);
  await expect(field(page, "footer")).toBeFocused();
  await expect(slot.locator(".page-edge-field")).toHaveCount(1);
  await expect(page.locator(".page-edge-field")).toHaveCount(1);
  await page.keyboard.press("Enter");
  await slot.locator(".writing-surface p").first().click();
  await runFromPalette(page, "Edit page header");
  await expect(field(page, "header")).toBeFocused();
  await expect(slot.locator(".page-edge-field")).toHaveCount(1);
});

for (const zoom of [50, 150]) {
  test(`at zoom ${zoom} the margin of each sheet takes the double-click`, async ({ page }) => {
    await paged(page, `Edge zoom ${zoom}`);
    await page.evaluate((zoom) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.pageLayout = { ...(p.pageLayout ?? {}), mode: "pages", zoom };
      localStorage.setItem(key, JSON.stringify(p));
    }, zoom);
    await page.reload();
    await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
    await settle(page);
    for (const [side, sheet] of [["header", 1], ["footer", 1], ["header", 0]] as const) {
      await band(page, side, sheet).dblclick(THERE);
      await expect(page.locator(".page-edge-field")).toHaveAttribute("data-page", String(sheet));
      await expect(field(page, side)).toBeFocused();
      // Setup opens a moment after the field and narrows the page: the next margin is looked for after that.
      await expect(setupPanel(page)).toBeVisible();
      await page.keyboard.press("Enter");
      await settle(page);
    }
  });
}

/** The box of the dark pixels in the middle of one sheet's margin: the letters as drawn. */
async function drawn(page: Page, side: Side, sheet: number) {
  const clip = await band(page, side, sheet).evaluate((el) => {
    const r = el.getBoundingClientRect();
    return { x: r.left + 4, y: r.top + r.height * 0.2, width: r.width - 8, height: r.height * 0.6 };
  });
  const shot = (await page.screenshot({ clip, scale: "css" })).toString("base64");
  return page.evaluate(async (data) => {
    const image = new Image();
    image.src = `data:image/png;base64,${data}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = image.width;
    canvas.height = image.height;
    const draw = canvas.getContext("2d")!;
    draw.drawImage(image, 0, 0);
    const { data: px, width, height } = draw.getImageData(0, 0, canvas.width, canvas.height);
    let left = width, top = height, right = -1, bottom = -1;
    for (let y = 0; y < height; y++)
      for (let x = 0; x < width; x++) {
        const i = (y * width + x) * 4;
        if (Math.abs(px[i] - px[0]) + Math.abs(px[i + 1] - px[1]) + Math.abs(px[i + 2] - px[2]) < 120) continue;
        left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y);
      }
    return { left, top, right, bottom };
  }, shot);
}

const type = (el: Locator) => el.evaluate((node) => {
  const s = getComputedStyle(node);
  return { family: s.fontFamily, size: s.fontSize, color: s.color };
});

for (const [template, position] of [["Blank", "bottom-right"], ["APA 7 student paper", "top-right"], ["Blank", "top-center"]] as const) {
  for (const zoom of [100, 150]) {
    for (const side of ["header", "footer"] as const) {
      test(`the letters stay where they are: ${template}, number ${position}, ${side}, zoom ${zoom}`, async ({ page }) => {
        await paged(page, "Edge letters", { pageHeaderText: "Siegel Hill", pageFooterText: "Draft Copy", pageNumberPosition: position, pageNumbers: true }, template);
        await page.evaluate((zoom) => {
          const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
          const p = JSON.parse(localStorage.getItem(key)!);
          p.pageLayout = { ...(p.pageLayout ?? {}), mode: "pages", zoom };
          localStorage.setItem(key, JSON.stringify(p));
        }, zoom);
        await page.reload();
        await expect.poll(() => page.locator(".page-sheet").count()).toBeGreaterThanOrEqual(3);
        // Setup open before the first picture, so the sheet does not move between the two.
        await runFromPalette(page, "Document setup: Header and footer");
        await page.addStyleTag({ content: "input { caret-color: transparent !important; box-shadow: none !important } .page-edge { border: 0 !important }" });
        await settle(page);
        await band(page, side, 1).scrollIntoViewIfNeeded();
        const label = labels(page, side, 1);
        const look = await type(label);
        const before = await drawn(page, side, 1);
        await band(page, side, 1).dblclick(THERE);
        const input = field(page, side);
        await expect(input).toBeFocused();
        await settle(page);
        expect(await type(input)).toEqual(look);
        const after = await drawn(page, side, 1);
        for (const edge of ["left", "top", "right", "bottom"] as const)
          expect(Math.abs(after[edge] - before[edge]), `${edge}: ${JSON.stringify({ before, after })}`).toBeLessThanOrEqual(1);
      });
    }
  }
}

test("on a custom page colour the field takes the label's colour and the line the quiet one", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.settings", JSON.stringify({
    ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), "page.colour": "#222222",
  })));
  await paged(page, "Edge colour", { pageHeaderText: "Siegel" });
  const colour = (await type(labels(page, "header", 0))).color;
  const muted = await page.locator(".editor-paper").first().evaluate((paper) => {
    const probe = paper.appendChild(document.createElement("span"));
    probe.style.color = "var(--page-muted)";
    const want = getComputedStyle(probe).color;
    probe.remove();
    return want;
  });
  await band(page, "header", 0).dblclick(THERE);
  expect((await type(field(page, "header"))).color).toBe(colour);
  expect(colour).toBe(muted);
  await expect(band(page, "header", 0)).toHaveCSS("border-bottom-style", "dashed");
  await expect(band(page, "header", 0)).toHaveCSS("border-bottom-color", muted);
  await noSheetText(page);
});
