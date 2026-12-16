import { test, expect, type Page } from "@playwright/test";

async function projectJsonTransfer(page: Page) {
  return page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(["{}"], "HT Chicago.json", { type: "application/json" }));
    return data;
  });
}

test("FX-14 pictures: a project JSON drop points to Recover", async ({ page }, testInfo) => {
  for (const size of [
    { width: 2560, height: 1415 },
    { width: 1240, height: 840 },
  ]) {
    await page.setViewportSize(size);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      const library = page.locator(".library");
      const target = library.locator(".drop-target");
      await expect(library).toBeVisible();

      const json = await projectJsonTransfer(page);
      await library.dispatchEvent("dragenter", { dataTransfer: json });
      await expect(target).toHaveAttribute("data-state", "reject");
      await expect(target.locator(".drop-target-label")).toHaveText(
        "A project.json file is recovered, not imported: use Recover from a project.json file in the Start new project panel.",
      );
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`fx-14-${size.width}x${size.height}-${scheme}.png`),
      });
      await library.dispatchEvent("dragleave", { dataTransfer: json });
    }
  }
});
