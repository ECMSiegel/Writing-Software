import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { closeSettings, openSettings, openList } from "./helpers/settings";

// MY55: the footer shows the items chosen in Settings, in the order they were turned on; the launch
// setting (Projects or tabs); and the Saved mark opens the health popover below it.


const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(" ");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });

test("footer items chosen in Settings show in the order they were turned on", async ({ page }) => {
  await create(page, "Footer order");
  await editor(page).click();
  await page.keyboard.insertText(words(251));
  const footer = page.locator(".pane-footer").first();
  await expect(footer).toHaveText(/251 words/);
  await expect(footer).not.toContainText("min read");

  await openSettings(page);
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "footer.items");
  await page.getByLabel("Reading time (250 words a minute)").check();
  await page.getByLabel("Words selected (only while text is selected)").check();
  await page.keyboard.press("Escape");
  await closeSettings(page);

  // Reading time was turned on first, so it follows the word count; the selection count is hidden until text is selected.
  await expect(footer).toHaveText(/251 words\s*2 min read/);
  await expect(footer).not.toContainText("selected");
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect(footer).toHaveText(/251 words\s*2 min read\s*251 selected/);
});

test("launch: the Projects page is the default", async ({ page }) => {
  await create(page, "Launch default");
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
});

test("launch: tabs reopen the last project; the Launch row offers two choices", async ({ page }) => {
  await create(page, "Tabs place");
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await openSettings(page);
  await page.getByLabel("When Writing Software opens").click();
  await expect(page.getByRole("option")).toHaveText(["Show the Projects page", "Reopen the last project and its tabs"]);
  await page.getByRole("option", { name: "Reopen the last project and its tabs" }).click();
  await closeSettings(page);
  await page.reload();
  await expect(editor(page)).toBeVisible();
});

test("the Saved mark opens the storage health popover just below it, inside the window", async ({ page }) => {
  await create(page, "Health popover");
  const mark = page.locator(".save-status");
  await expect(mark).toHaveText("Saved");
  await mark.click();
  const popover = page.getByRole("dialog", { name: "Storage health" });
  await expect(popover).toBeVisible();
  await expect(popover).toContainText("Last saved");
  const anchor = await mark.boundingBox();
  const box = await popover.boundingBox();
  const viewport = page.viewportSize()!;
  expect(anchor).not.toBeNull();
  expect(box).not.toBeNull();
  expect(box!.y).toBeCloseTo(anchor!.y + anchor!.height + 4, 0);
  expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height);
  const valueRights = await popover.locator(".row-value").evaluateAll((values) => values.map((value) => value.getBoundingClientRect().right));
  expect(Math.max(...valueRights) - Math.min(...valueRights)).toBeLessThanOrEqual(1);
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
  await expect(mark).toBeFocused();
});

const measure = (popover: Locator) => popover.evaluate((element) => {
  const bounds = element.getBoundingClientRect();
  const trigger = document.querySelector(".save-status")?.getBoundingClientRect();
  const values = Array.from(element.querySelectorAll<HTMLElement>(".row-value"));
  const savedRow = values[0]?.closest(".row");
  const label = savedRow?.querySelector<HTMLElement>(".row-label");
  const nextRow = values[1]?.closest(".row");
  const longValue = values[0];
  if (!trigger || !label || !savedRow || !nextRow || !longValue) throw new Error("missing Saved popover row or trigger");
  return {
    left: bounds.left,
    right: bounds.right,
    top: bounds.top,
    triggerBottom: trigger.bottom,
    windowWidth: window.innerWidth,
    // Every value, "Last saved" included (card step 1: it ends within 1 px of the others' right edge).
    valueRights: values.map((value) => value.getBoundingClientRect().right),
    // Lines each value and label is drawn on (one line box each = not squeezed).
    lines: Array.from(element.querySelectorAll<HTMLElement>(".row-value, .row-label")).map((el) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return new Set(Array.from(range.getClientRects()).map((r) => Math.round(r.top))).size;
    }),
    labelText: label.textContent,
    labelScrollWidth: label.scrollWidth,
    labelClientWidth: label.clientWidth,
    savedRowBottom: savedRow.getBoundingClientRect().bottom,
    nextRowTop: nextRow.getBoundingClientRect().top,
    longScrollWidth: longValue.scrollWidth,
    longClientWidth: longValue.clientWidth,
  };
});

test("the Saved popover stays under its mark and wraps a long value at narrow window sizes", async ({ page }) => {
  await create(page, "Health popover layout");
  const mark = page.locator(".save-status");
  await expect(mark).toHaveText("Saved");
  const sizes = [
    { width: 2560, height: 1415 },
    { width: 1240, height: 840 },
    { width: 862, height: 682 },
    { width: 850, height: 600 },
  ];

  for (const scheme of ["light"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of sizes) {
      await page.setViewportSize(size);
      await mark.click();
      const popover = page.getByRole("dialog", { name: "Storage health" });
      await expect(popover).toBeVisible();
      await expect(popover.locator(".row-value").first()).not.toHaveText("Checking");
      const anchor = await mark.boundingBox();
      expect(anchor).not.toBeNull();

      const initial = await measure(popover);
      expect.soft(initial.left).toBeGreaterThanOrEqual(8);
      expect.soft(initial.right).toBeLessThanOrEqual(initial.windowWidth - 8);
      expect.soft(initial.top).toBeGreaterThanOrEqual(initial.triggerBottom);
      expect.soft(Math.max(...initial.valueRights) - Math.min(...initial.valueRights)).toBeLessThanOrEqual(1);
      expect.soft(Math.max(...initial.lines), "every label and value on one line").toBe(1);
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
      await expect(mark).toBeFocused();
    }

    for (const size of [sizes[1], sizes[3]]) {
      await page.setViewportSize(size);
      await mark.click();
      const popover = page.getByRole("dialog", { name: "Storage health" });
      await expect(popover).toBeVisible();
      await popover.evaluate((element) => {
        const value = element.querySelector<HTMLElement>(".row-value");
        if (!value) throw new Error("missing Last saved value");
        value.textContent = "W".repeat(240);
      });
      // The popover re-places itself when its size changes (a ResizeObserver, the next frame): wait for it.
      await expect
        .poll(() => popover.evaluate((element) => element.getBoundingClientRect().right))
        .toBeLessThanOrEqual(size.width - 8);
      const long = await measure(popover);
      expect.soft(long.left).toBeGreaterThanOrEqual(8);
      expect.soft(long.right).toBeLessThanOrEqual(long.windowWidth - 8);
      expect.soft(long.top).toBeGreaterThanOrEqual(long.triggerBottom);
      expect.soft(long.labelText).toBe("Last saved");
      expect.soft(long.labelScrollWidth).toBeLessThanOrEqual(long.labelClientWidth);
      expect.soft(long.savedRowBottom).toBeLessThanOrEqual(long.nextRowTop);
      expect.soft(long.longScrollWidth).toBeLessThanOrEqual(long.longClientWidth);
      await page.keyboard.press("Escape");
      await expect(popover).toHaveCount(0);
      await expect(mark).toBeFocused();
    }
  }
});

test("Words this session counts a project created in this run from its first word", async ({ page }) => {
  await create(page, "Session count");
  await openSettings(page);
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "footer.items");
  await page.getByLabel("Words this session", { exact: true }).check();
  await page.keyboard.press("Escape");
  await closeSettings(page);
  await editor(page).click();
  await page.keyboard.insertText(words(12));
  const footer = page.locator(".pane-footer").first();
  await expect(footer).toContainText("12 this session");
  await page.getByRole("button", { name: "Manuscript", exact: true }).click();
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.insertText(" " + words(3));
  await expect(footer).toContainText("15 this session");
});

test("a stored resume choice opens the Projects page and nothing reopens a section", async ({ page }) => {
  await create(page, "Old resume");
  // Written as the next page starts, so the unload of this page cannot replace it.
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", JSON.stringify("resume"));
    localStorage.removeItem("personal-word.tabs");
  });
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.locator(".project-tab")).toHaveCount(0);
  await expect(page.locator("text=Error:")).toHaveCount(0);
  expect(await page.evaluate(() => localStorage.getItem("personal-word.restoreTabs"))).toBe(JSON.stringify("resume"));
  expect(await page.evaluate(() => localStorage.getItem("personal-word.resume"))).toBeNull();
});
