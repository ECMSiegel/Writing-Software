import { test, expect, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// RP-21: File > Print makes the PDF Export makes and hands it to the print command.
// In the browser preview the print command records { kind: "print" } instead of opening a panel.

type Opened = { kind: string; name?: string; size?: number };
const opened = (page: Page) => page.evaluate(() => (window as unknown as { __previewOpened: Opened[] }).__previewOpened.map((o) => ({ ...o })));

async function runPrint(page: Page) {
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await page.keyboard.type("Print");
  await page.keyboard.press("Enter");
  await expect(palette).toHaveCount(0);
}

test("File > Print records a print of the project's PDF, not a Preview open", async ({ page }) => {
  await create(page, "Print me");
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.type("A few words to print.");
  await runPrint(page);
  await expect.poll(async () => (await opened(page)).length).toBeGreaterThan(0);
  const list = await opened(page);
  expect(list.some((o) => o.kind === "preview")).toBe(false);
  const prints = list.filter((o) => o.kind === "print");
  expect(prints).toHaveLength(1);
  expect(prints[0].name).toBe("Print me.pdf");
  expect(prints[0].size).toBeGreaterThan(1000);
});
