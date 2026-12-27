import { expect, test, type Page } from "@playwright/test";
import { setUp } from "./helpers/citationCard";

// RS-10 (RS-q): with Floating on, the citation card opened from the sidebar's Research heading -- by keyboard or by a
// click -- gives focus back to that heading on Escape. Run in Chromium and in WebKit (PW_BROWSER=webkit).
test.use({ viewport: { width: 2560, height: 1415 } });

// The Research heading by its row id, not its text: a built-in header can be renamed.
const heading = (page: Page) => page.locator('.group-title[data-row-id="research"]');
const card = (page: Page) => page.locator(".citation-card");

/** What has focus: the Research heading, the editor, the body, or something else (by its text). */
const focused = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement;
    if (!el || el === document.body) return "body";
    if (el.closest(".ProseMirror")) return "editor";
    if (el.matches('.group-title[data-row-id="research"]')) return "Research heading";
    return `${el.tagName.toLowerCase()}: ${(el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40)}`;
  });

test("click: click the Research heading, Escape -- focus is back on the heading", async ({ page }) => {
  await setUp(page, "RS-10 click");
  await heading(page).click();
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await expect.poll(() => focused(page)).toBe("Research heading");
});
