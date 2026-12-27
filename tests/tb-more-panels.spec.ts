import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { inside, settled, tabTo } from "./helpers/more";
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

async function start(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/");
  await create(page, "More panels");
  await expect(page.getByRole("button", { name: "More formatting", exact: true })).toBeVisible();
}

const focusedLabel = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.getAttribute("aria-label") ?? el?.textContent?.trim() ?? "";
  });

// A pinned sidebar at a width where only the first few groups fold: More is then a short list, as at 1440 with the
// sidebar shown.
const PINNED_SIDEBAR = { width: 270, pinned: true, hover: true, floating: false };

/** The widest window, in 20 px steps from 1320 (More is still empty at 1400), where Align has just folded into More: More holds the fewest rows. */
async function shortMore(page: Page) {
  await page.addInitScript((sidebar) => localStorage.setItem("folio.workspace.sidebar", JSON.stringify(sidebar)), PINNED_SIDEBAR);
  await start(page, { width: 1320, height: 900 });
  const barAlign = page.locator(".format-bar").getByRole("button", { name: "Align", exact: true });
  let width = 1320;
  while (width > 850 && (await barAlign.count())) {
    width -= 20;
    await page.setViewportSize({ width, height: 900 });
    await settled(page);
  }
  await expect(barAlign).toHaveCount(0);
  const more = await openMore(page);
  return more;
}

test("Align opens in a short More with its four rows visible, no scroll box of its own, and inside More", async ({ page }) => {
  const more = await shortMore(page);
  await more.getByRole("button", { name: "Align", exact: true }).click();
  const align = page.getByRole("menu", { name: "Align" });
  await expect(align.getByRole("menuitemradio")).toHaveCount(4);
  await settled(page);
  const box = await align.evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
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
