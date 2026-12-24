import type { Page } from "@playwright/test";

/** The old Comments page, by its command: the sidebar's Comments row switches comment view (C10). Gone with C17. */
export async function goToComments(page: Page) {
  await page.keyboard.press("Meta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("go to comments");
  await page.getByRole("option", { name: /Go to Comments/ }).click();
}
