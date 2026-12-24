import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { openDoor } from "./door";

// The web version with a project open and its print preview shown, for print.spec.ts and the look test.

export const dialog = (page: Page) => page.getByRole("dialog", { name: "Print preview" });

export async function openProject(page: Page): Promise<void> {
  await openDoor(page);
  // A browser that already holds a project would open with "What's new" over the page.
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await page.evaluate((seen) => localStorage.setItem("personal-word.lastSeenVersion", seen), version);
  await page.evaluate(async () => {
    const { webHome, newProject } = window.door;
    const project = newProject("Tides");
    project.entries[0].text = "A few words to print.";
    project.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A few words to print." }] }] };
    await webHome.createProject(project, []);
  });
  await page.goto("/");
  await page.locator("[data-key]", { hasText: "Tides" }).first().click();
  await expect(page.getByRole("textbox", { name: "Writing editor" }).first()).toBeVisible();
}

/** What the browser says about its own PDF viewer. Playwright's usual headless Chromium has none, so a test says which it means. */
export const pdfViewer = (page: Page, on: boolean) =>
  page.addInitScript((value) => Object.defineProperty(Navigator.prototype, "pdfViewerEnabled", { configurable: true, get: () => value }), on);

/** File > Print, from the command palette. */
export async function openPrint(page: Page, viewer = true): Promise<void> {
  await pdfViewer(page, viewer);
  await openProject(page);
  await page.getByRole("textbox", { name: "Writing editor" }).first().click();
  await page.keyboard.press("Meta+Shift+p");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toBeVisible();
  await page.keyboard.type("Print");
  await page.keyboard.press("Enter");
  await expect(viewer ? dialog(page).locator("iframe[src^='blob:']") : dialog(page)).toBeVisible();
}

/**
 * Presses Print with a stand-in for the frame's window, so the real print() is never called and no sheet of the
 * system can open. The stand-in sits on the frame element itself, so a load of the frame cannot take it away.
 */
export async function pressPrint(page: Page, refuses: boolean): Promise<number> {
  await dialog(page).locator("iframe").evaluate((frame, fail) => {
    const w = window as unknown as { printed: number };
    w.printed = 0;
    Object.defineProperty(frame, "contentWindow", {
      configurable: true,
      get: () => ({ print: () => { w.printed += 1; if (fail) throw new Error("refused"); } }),
    });
  }, refuses);
  await dialog(page).getByRole("button", { name: "Print", exact: true }).click();
  return page.evaluate(() => (window as unknown as { printed: number }).printed);
}
