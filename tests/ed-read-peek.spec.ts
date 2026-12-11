import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// ED-13: in the Read view a footnote number is a Tab stop and shows its note while it has keyboard focus.

async function setUp(page: Page, noteText: string) {
  await page.setViewportSize({ width: 1800, height: 1000 });
  await create(page, "Read peek project");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Evidence here.");
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote 1 text").fill(noteText);
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const marker = page.locator(".manuscript-read [data-footnote-id]").first();
  await expect(marker).toBeVisible();
  return marker;
}
const peek = (page: Page) => page.locator(".note-peek");

async function tabToMarker(page: Page) {
  for (let i = 0; i < 60; i++) {
    const on = await page.evaluate(() => !!document.activeElement?.closest?.(".manuscript-read [data-footnote-id]"));
    if (on) return;
    await page.keyboard.press("Tab");
  }
  throw new Error("Tab never reached the footnote number");
}

test("Tab reaches a footnote number in Read view and its note shows; Escape hides it", async ({ page }, testInfo) => {
  await setUp(page, "Read peek words");
  await tabToMarker(page);
  await expect(peek(page)).toContainText("Read peek words");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`read-peek-focus-${scheme}.png`) });
  }
  await page.keyboard.press("Escape");
  await expect(peek(page)).toHaveCount(0);
});

test("Tab on past the number hides the note", async ({ page }) => {
  await setUp(page, "Read peek words");
  await tabToMarker(page);
  await expect(peek(page)).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(peek(page)).toHaveCount(0);
});

test("a mouse click on the number leaves no stuck peek", async ({ page }) => {
  const marker = await setUp(page, "Read peek words");
  await marker.click();
  await page.mouse.move(5, 5);
  await page.waitForTimeout(500);
  await expect(peek(page)).toHaveCount(0);
});
