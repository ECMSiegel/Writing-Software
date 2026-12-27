import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import JSZip from "jszip";

/** The open project as the browser version has saved it. */
export const stored = <T>(page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!);
  }) as Promise<T>;

/** Exports the open project to Word from the Export menu and opens the file. */
export async function wordZip(page: Page) {
  await page.locator(".export-menu-button").click();
  const download = page.waitForEvent("download");
  await page.getByRole("menuitem", { name: "Word (.docx)", exact: true }).click();
  return JSZip.loadAsync(readFileSync((await (await download).path())!));
}
