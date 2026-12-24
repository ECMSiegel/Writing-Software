import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { tabKey } from "./helpers/tab";

// TB-1: inside More, Align's menu and the Text colour panel unfold in the list; More is the one list that scrolls.

async function openMore(page: Page) {
  const size = page.viewportSize()!;
  await page.mouse.move(Math.round(size.width * 0.3), size.height - 10); // off the bar: the icon dock magnifies under a resting pointer
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const more = page.getByRole("dialog", { name: "More formatting" });
  await expect(more).toBeVisible();
  await settled(page);
  return more;
}

/** Every animation (More's opening, a row's drop-in) has finished, so boxes are where they rest. */
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0);

async function start(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/");
  await create(page, "More panels");
  await expect(page.getByRole("button", { name: "More formatting", exact: true })).toBeVisible();
}

/** The element's box lies inside the outer element's visible box (1 px slack), so neither edge is cut. */
const inside = async (inner: Locator, outer: Locator) => {
  const a = (await inner.boundingBox())!;
  const b = (await outer.boundingBox())!;
  return a.y >= b.y - 1 && a.y + a.height <= b.y + b.height + 1 && a.x >= b.x - 1 && a.x + a.width <= b.x + b.width + 1;
};

const focusedLabel = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.getAttribute("aria-label") ?? el?.textContent?.trim() ?? "";
  });

/** Tab from More's own frame to the row with this name, as a keyboard user does (More has no arrow keys between rows). */
async function tabTo(page: Page, row: Locator) {
  for (let i = 0; i < 60 && !(await row.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press(tabKey(page));
  await expect(row).toBeFocused();
}

// A pinned sidebar at a width where only the first few groups fold: More is then a short list, as at 1440 with the
// sidebar shown (0.6.0 pictures L046, L047).
const PINNED_SIDEBAR = { width: 270, pinned: true, hover: true, floating: false };

/** The widest window, in 20 px steps from 1400 (More is still empty at 1500), where Align has just folded into More: More holds the fewest rows. */
async function shortMore(page: Page) {
  await page.addInitScript((sidebar) => localStorage.setItem("folio.workspace.sidebar", JSON.stringify(sidebar)), PINNED_SIDEBAR);
  await start(page, { width: 1400, height: 900 });
  const barAlign = page.locator(".format-bar").getByRole("button", { name: "Align", exact: true });
  let width = 1400;
  while (width > 850 && (await barAlign.count())) {
    width -= 20;
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
  }
  await expect(barAlign).toHaveCount(0);
  const more = await openMore(page);
  const groups = await more.locator(":scope > div > .toolbar-group").count();
  console.log(`TB-1 short More: window ${width} x 900, ${groups} groups in More, More ${JSON.stringify(await more.boundingBox())}`);
  return more;
}

const moreBox = (more: Locator) =>
  more.evaluate((el) => ({ maxHeight: (el as HTMLElement).style.maxHeight, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));

test("Align opens in a short More with its four rows visible, no scroll box of its own, and inside More", async ({ page }) => {
  const more = await shortMore(page);
  await more.getByRole("button", { name: "Align", exact: true }).click();
  const align = page.getByRole("menu", { name: "Align" });
  await expect(align.getByRole("menuitemradio")).toHaveCount(4);
  await settled(page);
  const box = await align.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
  console.log(`TB-1 Align menu: ${JSON.stringify(box)}, menu ${JSON.stringify(await align.boundingBox())}; More after: ${JSON.stringify(await moreBox(more))} ${JSON.stringify(await more.boundingBox())}`);
  expect(box.scrollHeight, "the Align menu has no scroll of its own").toBeLessThanOrEqual(box.clientHeight);
  expect(await inside(align, more), "the Align menu lies inside More").toBe(true);
  for (const choice of await align.getByRole("menuitemradio").all()) expect(await inside(choice, more)).toBe(true);
});

test("Text colour opens in a short More with the whole panel inside More", async ({ page }) => {
  const more = await shortMore(page);
  await more.getByRole("button", { name: "Text colour and highlight", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Text colour and highlight" });
  await expect(panel).toBeVisible();
  await settled(page);
  console.log(`TB-1 colour in short More: panel ${JSON.stringify(await panel.boundingBox())}; More after: ${JSON.stringify(await moreBox(more))} ${JSON.stringify(await more.boundingBox())}`);
  expect(await inside(panel, more), "the Text colour panel lies inside More").toBe(true);
});

test("Text colour opens in More with its Clear buttons inside the window and inside More", async ({ page }) => {
  await start(page, { width: 460, height: 560 });
  const more = await openMore(page);
  await more.getByRole("button", { name: "Text colour and highlight", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Text colour and highlight" });
  await expect(panel).toBeVisible();
  await settled(page);
  // Measured as the panel opened: nothing is scrolled by the test.
  const clear = panel.locator(".toolbar-button-row").last();
  const box = (await clear.boundingBox())!;
  console.log(`TB-1 colour Clear row ${JSON.stringify(box)}, More ${JSON.stringify(await more.boundingBox())}`);
  expect(box.y + box.height).toBeLessThanOrEqual(560);
  expect(await inside(clear, more)).toBe(true);
});

test("850 x 600: keyboard into Text colour and Align, the parent row and the focused choice are in More's rectangle together", async ({ page }) => {
  await start(page, { width: 850, height: 600 });
  const more = await openMore(page);
  // Text colour comes first in More: its row, then each colour in turn.
  const colourRow = more.getByRole("button", { name: "Text colour and highlight", exact: true });
  await tabTo(page, colourRow);
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Text colour and highlight" });
  await expect(panel).toBeVisible();
  const swatches = panel.locator(".toolbar-presets button");
  const count = await swatches.count();
  expect(count).toBeGreaterThan(1);
  for (let i = 0; i < count; i++) {
    await page.keyboard.press(tabKey(page));
    await expect(swatches.nth(i)).toBeFocused();
    await settled(page);
    const where = JSON.stringify({ swatch: await swatches.nth(i).boundingBox(), more: await more.boundingBox(), scrollTop: await more.evaluate((el) => el.scrollTop) });
    expect(await inside(swatches.nth(i), more), `colour ${i + 1} (${await focusedLabel(page)}) inside More ${where}`).toBe(true);
    expect(await inside(colourRow, more), `Text colour row inside More at colour ${i + 1}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(colourRow).toBeFocused();

  // Then the Align row, Return, and Down through its four choices.
  const alignRow = more.getByRole("button", { name: "Align", exact: true });
  await tabTo(page, alignRow);
  await page.keyboard.press("Enter");
  const choices = page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio");
  await expect(choices.first()).toBeFocused();
  for (let i = 0; i < 4; i++) {
    if (i) await page.keyboard.press("ArrowDown");
    await expect(choices.nth(i)).toBeFocused();
    await settled(page);
    expect(await inside(choices.nth(i), more), `Align choice ${i + 1} inside More`).toBe(true);
    expect(await inside(alignRow, more), `Align row inside More at choice ${i + 1}`).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(alignRow).toBeFocused();
});

test("850 x 600: click Align, then Down to Justify: the Align row and the focused choice are in More's rectangle together", async ({ page }) => {
  await start(page, { width: 850, height: 600 });
  const more = await openMore(page);
  const alignRow = more.getByRole("button", { name: "Align", exact: true });
  await alignRow.click();
  const choices = page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio");
  await expect(choices.first()).toBeFocused();
  for (let i = 0; i < 4; i++) {
    if (i) await page.keyboard.press("ArrowDown");
    await expect(choices.nth(i)).toBeFocused();
    await settled(page);
    expect(await inside(choices.nth(i), more), `Align choice ${i + 1} inside More`).toBe(true);
    expect(await inside(alignRow, more), `Align row inside More at choice ${i + 1}`).toBe(true);
  }
});

test("850 x 600: Escape from Align returns to its row with More open and More's scroll where it was", async ({ page }) => {
  await start(page, { width: 850, height: 600 });
  const more = await openMore(page);
  const alignRow = more.getByRole("button", { name: "Align", exact: true });
  await tabTo(page, alignRow);
  const before = await more.evaluate((el) => el.scrollTop);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(alignRow).toBeFocused();
  await expect(more).toBeVisible();
  await settled(page);
  expect(Math.abs((await more.evaluate((el) => el.scrollTop)) - before)).toBeLessThanOrEqual(1);
});

test("850 x 600: the first and last rows of More are fully in view when focused, and the last row's command runs", async ({ page }) => {
  await start(page, { width: 850, height: 600 });
  const more = await openMore(page);
  const rows = more.locator("[data-popover-item]:visible");
  const count = await rows.count();
  expect(count).toBeGreaterThan(1);
  await rows.first().focus();
  await settled(page);
  expect(await inside(rows.first(), more)).toBe(true);
  const last = rows.last();
  await last.focus();
  await settled(page);
  expect(await inside(last, more)).toBe(true);
  const label = (await last.getAttribute("aria-label")) ?? "";
  const state = () => last.evaluate((el) => `${el.getAttribute("aria-expanded")}|${el.getAttribute("aria-pressed")}`);
  const before = await state();
  console.log(`TB-1 More's last row at 850 x 600: "${label}" (expanded|pressed ${before})`);
  await page.keyboard.press("Enter");
  // The row is a panel or a toggle: Return opens its panel or flips it, as the row says.
  await expect.poll(state, { message: `Return on "${label}" changed nothing` }).not.toBe(before);
  if ((await last.getAttribute("aria-haspopup")) === "dialog") await expect(page.getByRole("dialog", { name: label, exact: true })).toBeVisible();
});

test("pictures: More with Align open on its last choice and with Text colour open, three sizes, light and dark", async ({ page }, testInfo) => {
  test.setTimeout(120000);
  for (const size of [
    { width: 850, height: 600 },
    { width: 862, height: 682 },
    { width: 1240, height: 840 },
  ]) {
    await start(page, size);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const more = await openMore(page);
      const alignRow = more.getByRole("button", { name: "Align", exact: true });
      await alignRow.click();
      const choices = page.getByRole("menu", { name: "Align" }).getByRole("menuitemradio");
      await expect(choices.first()).toBeFocused();
      for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowDown");
      await expect(choices.last()).toBeFocused();
      await page.mouse.move(Math.round(size.width * 0.3), size.height - 10); // off the list, so only the keyboard mark shows
      await settled(page);
      expect(await inside(alignRow, more)).toBe(true);
      await page.screenshot({ path: testInfo.outputPath(`tb1-align-${size.width}x${size.height}-${scheme}.png`) });
      await page.keyboard.press("Escape");
      const colourRow = more.getByRole("button", { name: "Text colour and highlight", exact: true });
      await colourRow.click();
      const swatches = page.getByRole("dialog", { name: "Text colour and highlight" }).locator(".toolbar-presets button");
      await swatches.last().focus();
      await page.mouse.move(Math.round(size.width * 0.3), size.height - 10);
      await settled(page);
      await page.screenshot({ path: testInfo.outputPath(`tb1-colour-${size.width}x${size.height}-${scheme}.png`) });
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(more).toHaveCount(0);
    }
  }
});
