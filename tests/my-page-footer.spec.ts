import { expect, test } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { create, para, seedBlocks, setPageView } from "./pages-helpers";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";

const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/my51-shots" : "";
const blocks = Array.from({ length: 70 }, (_, i) => para(`Filler line ${i} with a few more words so that the page fills up and a second page begins.`));

// The three rows live in Document setup and save into the project's own settings.
test("footer text, number style and body start are project settings; the page view shows them", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await create(page, "Footer settings");
  await seedBlocks(page, blocks);
  await setPageView(page, true);
  // Today: no footer text, plain numbers.
  await expect(page.locator(".page-label[data-footer]")).toHaveCount(0);
  await expect(page.locator(".page-label").first()).toHaveText("1");

  await openDocumentSetup(page, "header-footer");
  await setupRow(page, "pageFooterText").getByRole("textbox", { name: "Page footer text" }).fill("Draft two");
  await chooseSetup(page, "pageNumberStyle", "page 3 of 12");
  await expect(setupRow(page, "frontMatterEnd").getByRole("button", { name: "Body starts at" })).toBeVisible();
  if (SHOTS) {
    mkdirSync(SHOTS, { recursive: true });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/setup-${scheme}.png` });
    }
  }
  await expect
    .poll(() =>
      page.evaluate(() => {
        const key = Object.keys(localStorage).find((name) => name.startsWith("folio.preview.project."));
        const settings = key ? JSON.parse(localStorage.getItem(key) ?? "{}").documentSettings : null;
        return settings ? [settings.pageFooterText, settings.pageNumberStyle] : null;
      }),
    )
    .toEqual(["Draft two", "n-of-total"]);

  await closeDocumentSetup(page);
  const label = page.locator(".page-label:not([data-footer])").first();
  await expect(label).toHaveText(/^page 1 of \d+$/);
  await expect(page.locator(".page-label[data-footer]").first()).toHaveText("Draft two");
  if (SHOTS) {
    await label.scrollIntoViewIfNeeded();
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.waitForTimeout(300);
      await page.screenshot({ path: `${SHOTS}/page-view-${scheme}.png` });
    }
  }
});
