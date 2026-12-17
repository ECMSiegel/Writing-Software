import { test, expect, type Page } from "@playwright/test";
import { recordFocusCalls, focusCalls, clearFocusCalls } from "./helpers/focusCalls";

// KB-16: focus the Export popover moves by a key asks for the keyboard ring (focusVisible) and the row
// carries MN-1's keyboard-row mark: no outline, the shared bold (a text-shadow copy). Chromium draws
// a ring after any key, so the recorder case is the one that can fail for the Mac's web view.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
const popover = (page: Page) => page.getByRole("menu", { name: "Export" });
const rows = (page: Page) => popover(page).getByRole("menuitem");
const focusedName = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return el?.getAttribute("aria-label") || el?.textContent?.trim() || el?.closest("label")?.textContent?.trim() || "";
  });
const mark = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement;
    const cs = getComputedStyle(el);
    return { focusVisible: el.matches(":focus-visible"), outlineStyle: cs.outlineStyle, textShadow: cs.textShadow };
  });

async function open(page: Page) {
  await recordFocusCalls(page);
  await createProject(page, "Export keys");
  await page.keyboard.press("Meta+Shift+e");
  await expect(popover(page)).toBeVisible();
  await expect.poll(() => focusedName(page)).toBe("Word (.docx)");
}

test("opening focuses the first export row, and Down twice marks the third", async ({ page }) => {
  await open(page);
  const names = await rows(page).evaluateAll((els) => els.map((e) => e.textContent!.trim()));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  expect(await focusedName(page)).toBe(names[2]);
  const m = await mark(page);
  expect(m.focusVisible).toBe(true);
  expect(m.outlineStyle).toBe("none");
  expect(m.textShadow).not.toBe("none");
});

test("the opening focus and every arrow and Tab focus ask for the keyboard ring", async ({ page }) => {
  await open(page);
  const opening = (await focusCalls(page)).filter((c) => /Word \(\.docx\)/.test(c.target));
  expect(opening.length).toBeGreaterThan(0);
  expect(opening.every((c) => c.focusVisible), JSON.stringify(opening)).toBe(true);

  await clearFocusCalls(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("End");
  await page.keyboard.press("Home");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  const calls = await focusCalls(page);
  expect(calls.length).toBeGreaterThanOrEqual(6);
  expect(calls.filter((c) => !c.focusVisible), JSON.stringify(calls)).toEqual([]);
});

test("Tab and Shift+Tab still walk the controls and rows as one ring", async ({ page }) => {
  await open(page);
  await page.keyboard.press("Tab");
  const second = await focusedName(page);
  await page.keyboard.press("Shift+Tab");
  expect(await focusedName(page)).toBe("Word (.docx)");
  await page.keyboard.press("Shift+Tab");
  expect(await focusedName(page)).toBe("PDF engine");
  expect(second).not.toBe("");
});

test("pictures: the popover after two Downs", async ({ page }, testInfo) => {
  await open(page);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
      await page.setViewportSize({ width, height });
      await page.waitForTimeout(150);
      await page.screenshot({ path: testInfo.outputPath(`${width}x${height}-${scheme}.png`) });
    }
  }
});
