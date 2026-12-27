import { test, expect, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { openSettings } from "./helpers/settings";
import { cssColour } from "./helpers/colour";

// ST-5: the row that is listening is marked, focus goes to its button, and a refusal shows at its row.

async function openShortcuts(page: Page) {
  const dialog = await openSettings(page, "Shortcuts");
  const section = dialog.getByRole("region", { name: "Shortcuts" });
  await expect(section).toBeVisible();
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  const panel = section.locator("xpath=ancestor::div[contains(@class,'tabs-panel')][1]");
  return { dialog, section, panel };
}

const inside = async (inner: Locator, outer: Locator) => {
  const a = await inner.boundingBox();
  const b = await outer.boundingBox();
  if (!a || !b) throw new Error("no box");
  return a.y >= b.y - 0.5 && a.y + a.height <= b.y + b.height + 0.5;
};

for (const size of [
  { width: 1240, height: 840 },
] as const) {
  test(`the listening row is marked and its refusal shows in the row, in view (${size.width} x ${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await create(page, `Shortcut recording ${size.width}`);
    const { dialog, section, panel } = await openShortcuts(page);
    const row = section.locator('[data-shortcut="zoomIn"]');
    await row.scrollIntoViewIfNeeded();
    await row.getByRole("button", { name: "Change" }).click();

    await expect(row).toHaveAttribute("data-recording", "");
    const button = row.getByRole("button", { name: "Cancel" });
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(button).toBeFocused();
    const key = row.locator(".shortcut-chord");
    await expect(key).toHaveCSS("font-weight", "600");
    const accent = await cssColour(page, "var(--accent)");
    await expect(key).toHaveCSS("color", accent);

    // A refused chord: the message is in the row, the row is in the panel's view, the status line takes no height.
    await page.keyboard.press("Meta+c");
    const message = row.locator(".shortcut-clash");
    await expect(message).toBeVisible();
    await expect(message).toHaveText("Zoom in: That shortcut is reserved by macOS.");
    expect(await inside(row, panel)).toBe(true);
    const status = section.locator('p[role="status"]');
    await expect(status).toHaveClass(/visually-hidden/);
    await expect(status).toHaveText("Zoom in: That shortcut is reserved by macOS.");
    const box = await status.boundingBox();
    expect(box === null || box.height <= 1).toBe(true);
    await expect(dialog).toBeVisible();
  });
}

test("Enter and Space while recording do not activate the focused Cancel button", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Shortcut recording keys");
  const { section } = await openShortcuts(page);
  const row = section.locator('[data-shortcut="zoomIn"]');
  await row.scrollIntoViewIfNeeded();
  const key = row.locator(".shortcut-chord");
  const initialChord = (await key.textContent())?.trim() ?? "";
  expect(initialChord.length).toBeGreaterThan(0);

  await row.getByRole("button", { name: "Change" }).click();
  const cancel = row.getByRole("button", { name: "Cancel" });
  await expect(row).toHaveAttribute("data-recording", "");
  await expect(cancel).toHaveAttribute("aria-pressed", "true");
  await expect(cancel).toBeFocused();

  for (const pressed of ["Enter", "Space"] as const) {
    await page.keyboard.press(pressed);
    await expect(row).toHaveAttribute("data-recording", "");
    await expect(cancel).toBeVisible();
    await expect(cancel).toHaveAttribute("aria-pressed", "true");
    const message = row.locator(".shortcut-clash");
    await expect(message).toBeVisible();
    await expect(message).toContainText("Add Command, Control or Option");
  }

  await page.keyboard.press("Escape");
  await expect(row).not.toHaveAttribute("data-recording", "");
  await expect(key).toHaveText(initialChord);
});

for (const size of [{ width: 862, height: 682 }]) {
  test(`a refusal on the bottom visible row stays whole and in view; one message only, in the row (${size.width} x ${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await create(page, `Shortcut refusal ${size.width}`);
    const { section, panel } = await openShortcuts(page);
    // Only the rows that can be recorded: the last rows of the list are fixed keys ("Not editable"), with no button.
    const rows = section.locator("li[data-shortcut]").filter({ has: page.getByRole("button") });
    const count = await rows.count();
    expect(count).toBeGreaterThan(6);
    const row = rows.nth(count - 3);
    // Scroll the panel so the recorded row is the bottom visible row.
    await row.evaluate((el) => el.scrollIntoView({ block: "end" }));
    await row.getByRole("button", { name: "Change" }).click();
    await page.keyboard.press("Meta+c");
    const message = row.locator(".shortcut-clash");
    await expect(message).toBeVisible();
    const first = await panel.evaluate((el) => el.scrollTop);
    expect(await inside(row, panel)).toBe(true);
    expect(await inside(row.getByRole("button", { name: "Cancel" }), panel)).toBe(true);

    // A different refused chord on the same row: still one message.
    await page.keyboard.press("a");
    await expect(row.locator(".shortcut-clash")).toContainText("Add Command, Control or Option");
    await expect(section.locator(".shortcut-clash")).toHaveCount(1);
    await expect(row.locator(".shortcut-clash")).toBeVisible();
    expect(await inside(row, panel)).toBe(true);

    // Record on a second row: the first row's message goes, the new row's message is the only one.
    await row.getByRole("button", { name: "Cancel" }).click();
    const second = rows.nth(count - 5);
    await second.evaluate((el) => el.scrollIntoView({ block: "end" }));
    await second.getByRole("button", { name: "Change" }).click();
    await page.keyboard.press("Meta+c");
    await expect(section.locator(".shortcut-clash")).toHaveCount(1);
    await expect(second.locator(".shortcut-clash")).toBeVisible();
    expect(await inside(second, panel)).toBe(true);

    // Return journey: Cancel, then record the first row again: same row marked, message in place, same scroll.
    await second.getByRole("button", { name: "Cancel" }).click();
    await row.evaluate((el) => el.scrollIntoView({ block: "end" }));
    await row.getByRole("button", { name: "Change" }).click();
    await page.keyboard.press("Meta+c");
    await expect(row.locator(".shortcut-clash")).toBeVisible();
    expect(await inside(row, panel)).toBe(true);
    expect(await panel.evaluate((el) => el.scrollTop)).toBe(first);
    await page.keyboard.press("Escape");
  });
}

test("the Settings frame draws no focus outline of its own", async ({ page }) => {
  await create(page, "Shortcut frame");
  const { dialog } = await openShortcuts(page);
  const frame = page.locator(".modal-backdrop .dialog:has(.settings-dialog-body)");
  await frame.focus();
  await expect(dialog).toBeVisible();
  await expect(frame).toHaveCSS("outline-style", "none");
});
