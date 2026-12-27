import { test, expect } from "@playwright/test";
import { create } from "./pages-helpers";

// Sitting 2 (26 Dec), N2: the Mac capitalised "ash" typed into Replace with, and Replace all wrote "Ash" into the
// writing. The search and replace boxes ask the Mac to leave typed words as they are.
test("Find, Replace with, the project search and Replace in project turn off the Mac's capitals and corrections", async ({ page }) => {
  await create(page, "No capitals");
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("ControlOrMeta+Alt+f");
  for (const box of [
    page.getByRole("textbox", { name: "Find", exact: true }),
    page.getByRole("textbox", { name: "Replace with" }),
    page.getByRole("textbox", { name: "Search project" }),
  ]) {
    await expect(box).toHaveAttribute("autocapitalize", "off");
    await expect(box).toHaveAttribute("autocorrect", "off");
    await expect(box).toHaveAttribute("spellcheck", "false");
  }
  await page.keyboard.press("Escape");
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:replace-in-project", { detail: { query: "" } })));
  const dialog = page.getByRole("dialog", { name: "Replace in project" });
  for (const box of [dialog.getByLabel("Find", { exact: true }), dialog.getByLabel("Replace with")]) {
    await expect(box).toHaveAttribute("autocapitalize", "off");
    await expect(box).toHaveAttribute("autocorrect", "off");
    await expect(box).toHaveAttribute("spellcheck", "false");
  }
});
