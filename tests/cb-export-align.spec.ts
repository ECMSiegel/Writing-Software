import { test, expect, type Page } from "@playwright/test";

// CB-12: in the Export popover the value boxes of Font size, Line spacing and PDF engine end at the same right edge.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
const exportButton = (page: Page) =>
  page.locator(".topbar").getByRole("button", { name: "Export", exact: true });
const popover = (page: Page) => page.getByRole("menu", { name: "Export" });

async function valueRightEdges(page: Page) {
  const font = (await popover(page).getByLabel("Font size").boundingBox())!;
  const spacing = (await popover(page).getByRole("button", { name: "Line spacing" }).boundingBox())!;
  const engine = (await popover(page).getByRole("button", { name: "PDF engine" }).boundingBox())!;
  return { font: font.x + font.width, spacing: spacing.x + spacing.width, engine: engine.x + engine.width };
}

for (const width of [900, 1280]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`Font size, Line spacing and PDF engine values end at one edge at ${width}, ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width, height: 800 });
      await page.emulateMedia({ colorScheme: scheme });
      await createProject(page, "Export align");
      await exportButton(page).click();
      await expect(popover(page)).toBeVisible();
      await page.waitForTimeout(400);
      const edges = await valueRightEdges(page);
      testInfo.annotations.push({ type: "edges", description: JSON.stringify(edges) });
      await popover(page).screenshot({ path: testInfo.outputPath(`export-align-${scheme}-${width}.png`) });
      expect(Math.abs(edges.font - edges.spacing)).toBeLessThanOrEqual(1);
      expect(Math.abs(edges.engine - edges.spacing)).toBeLessThanOrEqual(1);
    });
  }
}
