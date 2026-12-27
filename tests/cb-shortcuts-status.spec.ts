import { test, expect } from "@playwright/test";
import { create } from "./pages-helpers";

// CB-8: the Shortcuts status line is always in the page, empty when there is no message, so a screen reader hears it.

test("the Shortcuts status line is in the page when empty, and holds the message after a refusal", async ({ page }) => {
  await create(page, "Shortcut status line");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await expect(section).toBeVisible();
  const status = section.locator('p[role="status"]');
  await expect(status).toHaveCount(1);
  await expect(status).toHaveText("");

  // A refused chord writes the message into the same element.
  // Groups start closed: open them all so the row can be reached.
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  const row = section.locator('[data-shortcut="focusMode"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+c");
  await expect(status).toHaveText("Focus mode: That shortcut is reserved by macOS.");
  await expect(section.locator('p[role="status"]')).toHaveCount(1);
});

// NOTE19: a chosen file the machine cannot read says so.
test("a key set file that cannot be read is said to be unreadable", async ({ page }) => {
  await create(page, "Unreadable key set");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await page.evaluate(() => { File.prototype.text = () => Promise.reject(new DOMException("gone", "NotReadableError")); });
  await section.locator('input[type="file"]').setInputFiles({ name: "keys.pwkeys", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(section.locator('p[role="status"]')).toHaveText("Nothing was changed. That file could not be read.");
});
