import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { inside, settled } from "./helpers/more";
import { backTabKey, tabKey } from "./helpers/tab";

// TB-2: More fits the window, and the first Down (focus on More itself after a mouse open) does not jump.

async function openMore(page: Page, size: { width: number; height: number }) {
  await page.setViewportSize(size);
  await page.goto("/");
  await create(page, "More height");
  await page.mouse.move(Math.round(size.width * 0.3), size.height - 10); // off the bar: the icon dock magnifies under a resting pointer
  await page.getByRole("button", { name: "More formatting", exact: true }).click();
  const more = page.getByRole("dialog", { name: "More formatting" });
  await expect(more).toBeVisible();
  await settled(page);
  return more;
}

/** More's box, its scroll, and the rows fully inside its visible box, top first. */
const read = (more: Locator) =>
  more.evaluate((el) => {
    const box = el.getBoundingClientRect();
    const rows = [...el.querySelectorAll<HTMLElement>("[data-popover-item]")].filter((row) => row.offsetParent);
    const whole = rows
      .filter((row) => {
        const r = row.getBoundingClientRect();
        return r.top >= box.top - 1 && r.bottom <= box.bottom + 1;
      })
      .map((row) => row.getAttribute("aria-label") ?? "");
    return {
      top: box.top,
      bottom: box.bottom,
      scrollTop: el.scrollTop,
      scrollHeight: el.scrollHeight,
      clientHeight: el.clientHeight,
      row: rows[0]?.getBoundingClientRect().height ?? 0,
      whole,
      active: document.activeElement === el ? "More" : (document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.tagName ?? ""),
    };
  });

for (const size of [
  { width: 700, height: 520 },
]) {
  test(`${size.width} x ${size.height}: More ends above the window's bottom, and Down from a mouse open moves at most one row`, async ({ page }) => {
    const more = await openMore(page, size);
    const states = [await read(more)];
    for (let i = 0; i < 2; i++) {
      await page.keyboard.press("ArrowDown");
      await settled(page);
      await page.waitForTimeout(150); // a smooth scroll, if any, has landed
      states.push(await read(more));
    }
    // At 700 x 520 More holds more rows than fit and scrolls. At
    // 850 x 600 they all fit since 0.8.0 shortened the bar.
    if (size.height === 520) expect(states[0].scrollHeight, "More holds more rows than fit, so it scrolls").toBeGreaterThan(states[0].clientHeight);
    expect(states[0].bottom, "More's bottom is at least 8 px above the window's bottom").toBeLessThanOrEqual(size.height - 8);
    for (let i = 1; i < states.length; i++) {
      const step = states[i].scrollTop - states[i - 1].scrollTop;
      expect(step, `Down ${i} moves More by at most one row (${states[i - 1].row} px)`).toBeLessThanOrEqual(states[i - 1].row + 1);
      expect(states[i].whole, `Down ${i} keeps the row that was whole at the top whole`).toContain(states[i - 1].whole[0]);
    }
  });
}

test("850 x 360: the first and last rows are whole when reached with the keys, Return on the last runs it, and back at the first More's scroll is where it began", async ({ page }) => {
  // Short enough that More scrolls: at 850 x 600 all its rows have fitted since 0.8.0 shortened the bar.
  const more = await openMore(page, { width: 850, height: 360 });
  expect((await read(more)).scrollHeight, "More scrolls").toBeGreaterThan((await read(more)).clientHeight);
  const rows = more.locator("[data-popover-item]:visible");
  // Tab from More's own frame to the first row, as a keyboard user does.
  await page.keyboard.press(tabKey(page));
  await expect(rows.first()).toBeFocused();
  await settled(page);
  expect(await inside(rows.first(), more), "first row whole").toBe(true);
  const firstScroll = (await read(more)).scrollTop;
  const count = await rows.count();
  for (let i = 1; i < count; i++) await page.keyboard.press(tabKey(page));
  const last = rows.last();
  await expect(last).toBeFocused();
  await settled(page);
  expect(await inside(last, more), "last row whole").toBe(true);
  for (let i = 1; i < count; i++) await page.keyboard.press(backTabKey(page));
  await expect(rows.first()).toBeFocused();
  await settled(page);
  expect(await inside(rows.first(), more), "first row whole again").toBe(true);
  const back = await read(more);
  expect(Math.abs(back.scrollTop - firstScroll), "back at the first row, More's scroll is where it was").toBeLessThanOrEqual(1);
  // Return on the last row runs it (R8).
  for (let i = 1; i < count; i++) await page.keyboard.press(tabKey(page));
  await expect(last).toBeFocused();
  const label = (await last.getAttribute("aria-label")) ?? "";
  const state = () => last.evaluate((el) => `${el.getAttribute("aria-expanded")}|${el.getAttribute("aria-pressed")}`);
  const before = await state();
  await page.keyboard.press("Enter");
  await expect.poll(state, { message: `Return on "${label}" changed nothing` }).not.toBe(before);
  if ((await last.getAttribute("aria-haspopup")) === "dialog") await expect(page.getByRole("dialog", { name: label, exact: true })).toBeVisible();
});
