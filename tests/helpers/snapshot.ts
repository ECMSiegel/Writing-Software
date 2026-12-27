import { expect, type Page } from "@playwright/test";

/** Takes a snapshot called `name` from the top bar and waits for its dialog to go. */
export async function snapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill(name);
  await page.getByRole("dialog").getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
