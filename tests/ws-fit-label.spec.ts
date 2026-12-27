import { expect, test, type Locator, type Page } from "@playwright/test";
import { frames, setPageView, setZoom } from "./pages-helpers";
import { addSection, row } from "./helpers/sidebar";
import { createProject, openResearch } from "./helpers/workspace";

// WS-3 (0.7.0): when the page is drawn smaller than the zoom says, the zoom control reads "Fit n%" for the pane
// you are writing in (W7: shown under 0.995; n = round(zoom x drawn scale)). The menu still ticks the chosen zoom
// and the control's name stays "Editor zoom". The expected number comes from the focused pane's drawn
// .editor-paper width over 816 x zoom / 100 (Letter).

const LETTER = 816;

/** Writing panes for the sections named, opened from the sidebar (the first is "Opening", the project's own). */
async function writers(page: Page, titles: string[], add = true) {
  if (add) for (const title of titles.slice(1)) await addSection(page, title);
  await row(page, titles[0]).click();
  for (const title of titles.slice(1)) await row(page, title).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(titles.length);
}

/** Puts the caret in a split pane's editor, which makes that pane the focused one. */
async function focusPane(page: Page, side: "left" | "middle" | "right") {
  await page.locator(`.split-pane[data-side="${side}"] .ProseMirror`).click();
  await expect(page.locator(`.split-pane[data-side="${side}"]`)).toHaveAttribute("data-focused", "");
}

/** The zoom trigger on the bar, or (when zoom is folded) inside More formatting, which this opens. */
async function trigger(page: Page): Promise<{ button: Locator; inMore: boolean }> {
  const bar = page.locator(".format-bar");
  const onBar = bar.getByRole("button", { name: "Editor zoom", exact: true });
  if (await onBar.count()) return { button: onBar, inMore: false };
  await bar.getByRole("button", { name: "More formatting", exact: true }).click();
  const inMore = page.getByRole("dialog", { name: "More formatting" }).getByRole("button", { name: "Editor zoom", exact: true });
  await expect(inMore).toBeVisible();
  return { button: inMore, inMore: true };
}

type Reading = { text: string; cut: boolean; paper: number; scale: number; clipped: boolean; inMore: boolean };

/** What the zoom control says and what the focused pane draws. Closes More if it opened it. */
async function reading(page: Page, zoom = 100): Promise<Reading> {
  await frames(page, 2);
  const { button, inMore } = await trigger(page);
  const seen = await button.evaluate((el, z) => {
    const value = el.querySelector<HTMLElement>(".dropdown-value")!;
    const paper = (document.querySelector(".split-pane[data-focused] .editor-paper") ?? document.querySelector(".editor-paper")) as HTMLElement;
    const scroller = paper.closest(".writer-scroll") as HTMLElement;
    const rect = paper.getBoundingClientRect();
    return {
      text: (value.textContent ?? "").trim(),
      cut: value.scrollWidth > value.clientWidth,
      paper: Math.round(rect.width * 100) / 100,
      scale: rect.width / ((816 * z) / 100),
      clipped: rect.right > scroller.getBoundingClientRect().right + 0.5,
    };
  }, zoom);
  if (inMore) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "More formatting" })).toHaveCount(0);
  }
  return { ...seen, inMore };
}

/** The text the control must show for this drawn page: "Fit n%" under 0.995 of the zoom, else the zoom. */
function expectReading(r: Reading, zoom: number, what: string) {
  if (r.scale < 0.995) {
    expect(r.text, `${what}: Fit and a number`).toMatch(/^Fit \d+%$/);
    const n = Number.parseInt(r.text.slice(4), 10);
    expect(Math.abs(n - (r.paper * 100) / LETTER), `${what}: ${r.text} vs drawn ${r.paper} px`).toBeLessThanOrEqual(0.6);
  } else {
    expect(r.text, `${what}: the zoom alone`).toBe(`${zoom}%`);
  }
  expect(r.cut, `${what}: the trigger's text is whole`).toBe(false);
}

test("(a) at 1440 x 900 with Research open the trigger reads Fit 91% and its menu still ticks 100%", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label a");
  await openResearch(page);
  const r = await reading(page);
  expect(r.scale, "the page is drawn under its zoom here").toBeLessThan(0.995);
  expectReading(r, 100, "(a)");
  expect(r.text).toBe("Fit 91%");
  const button = page.locator(".format-bar").getByRole("button", { name: "Editor zoom", exact: true });
  await button.click();
  const menu = page.getByRole("listbox", { name: "Editor zoom" });
  await expect(menu).toBeVisible();
  await expect(button).toHaveText("Fit 91%");
  await expect(menu.locator('[role="option"][aria-selected="true"]')).toHaveText("100%");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("(b) at 1280 x 800 with two writing panes the sidebar stays and the trigger reads Fit 58%", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Fit label b");
  await writers(page, ["Opening", "Two"]);
  const r = await reading(page);
  expectReading(r, 100, "(b)");
  expect(r.text).toBe("Fit 58%");
});

test("(b2) two panes at 1440 x 900 with the divider at 0.25 / 0.75: the trigger reads the focused pane's own number", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label b2");
  await writers(page, ["Opening", "Two"]);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  await divider.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await focusPane(page, "left");
  const narrow = await reading(page);
  expectReading(narrow, 100, "(b2) narrow");
  expect(narrow.scale).toBeLessThan(0.995);
  await focusPane(page, "right");
  const wide = await reading(page);
  expectReading(wide, 100, "(b2) wide");
  expect(wide.text, "the two panes read different numbers").not.toBe(narrow.text);
  await focusPane(page, "left");
  expect((await reading(page)).text).toBe(narrow.text);
});

test("(b3) closing one of two panes returns the trigger to the single pane's number (no stale fit)", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Fit label b3");
  await writers(page, ["Opening", "Two"]);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  await divider.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await focusPane(page, "left");
  const split = await reading(page);
  expectReading(split, 100, "(b3) 2560 split");
  expect(split.text).toMatch(/^Fit /);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  const single = await reading(page);
  expectReading(single, 100, "(b3) 2560 single");
  expect(single.text).toBe("100%");
});

test("(d) where zoom sits in More, the More row shows the same Fit n%", async ({ page }) => {
  // At 460 px with the sidebar docked zoom has folded into More (tests/editor-toolbar.spec.ts measures it from 520 down).
  await page.setViewportSize({ width: 460, height: 800 });
  await createProject(page, "Fit label d");
  await expect(page.locator(".sidebar-shell.is-overlay:not(.is-revealed)")).toHaveCount(1);
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
  await expect(page.locator(".format-bar").getByRole("button", { name: "Editor zoom", exact: true })).toHaveCount(0);
  const r = await reading(page);
  expect(r.inMore).toBe(true);
  expectReading(r, 100, "(d)");
  expect(r.text).toMatch(/^Fit /);
});

test("(e) in Continuous view the trigger reads the zoom only", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label e");
  await openResearch(page);
  await frames(page, 2); // the bar folds Page view into More in the frame after the panel opens
  await setPageView(page, false);
  await frames(page, 2);
  const { button, inMore } = await trigger(page);
  const text = ((await button.textContent()) ?? "").trim();
  expect(text).toBe("100%");
  if (inMore) await page.keyboard.press("Escape");
  await setPageView(page, true);
  expectReading(await reading(page), 100, "(e) Page view again");
});

test("(f) the trigger's text is never cut, at zoom 50 and 150, with and without Research", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label f");
  for (const research of [false, true]) {
    if (research) await openResearch(page);
    for (const zoom of [50, 150]) {
      await setZoom(page, zoom);
      expectReading(await reading(page, zoom), zoom, `(f) zoom ${zoom}`);
    }
    await setZoom(page, 100);
  }
});

test("(g) three panes at 1700 x 1000: the trigger reads its own drawn page's Fit number", async ({ page }) => {
  await page.setViewportSize({ width: 1700, height: 1000 });
  await createProject(page, "Fit label g");
  await writers(page, ["Opening", "Two", "Three"]);
  await focusPane(page, "middle");
  const r = await reading(page);
  expectReading(r, 100, "(g) middle");
  expect(r.text).toMatch(/^Fit 5\d%$/);
});

test("(h) a pane below the 25% floor reads Fit 25% and its sheet is clipped", async ({ page }) => {
  // A7: in a split the sidebar gives way before the panel, so only a panel wider than 390 still leaves a pane too narrow.
  await page.addInitScript(() => localStorage.setItem("personal-word.asidePanelWidth", "430"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label h");
  await writers(page, ["Opening", "Two"]);
  await openResearch(page);
  await page.setViewportSize({ width: 850, height: 600 });
  await expect.poll(async () => (await reading(page)).clipped).toBe(true);
  const r = await reading(page);
  expectReading(r, 100, "(h)");
  expect(r.text).toBe("Fit 25%");
});
