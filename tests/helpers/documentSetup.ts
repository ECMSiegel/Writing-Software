import { expect, type Locator, type Page } from "@playwright/test";

// Opening Document setup, for every spec that needs it.

const TITLES = {
  paper: "Paper and margins",
  text: "Text",
  "header-footer": "Header and footer",
  "page-numbers": "Page numbers",
  "writing-view": "Writing view",
};

export const setupPanel = (page: Page): Locator => page.getByRole("complementary", { name: "Document setup" });
export const setupButton = (page: Page): Locator => page.getByRole("button", { name: "Document setup", exact: true });

/** Runs the command palette's first row for `label`, typed whole. */
export async function runFromPalette(page: Page, label: string) {
  await page.keyboard.press("ControlOrMeta+Shift+p");
  const box = page.getByRole("combobox", { name: "Search commands" });
  await box.fill(label);
  await expect(page.getByRole("dialog", { name: "Command palette" }).getByRole("option").first()).toContainText(label);
  await page.keyboard.press("Enter");
  await expect(box).toHaveCount(0);
}

/** Opens Document setup: at a section through the command palette, else with the top bar's icon. */
export async function openDocumentSetup(page: Page, section?: keyof typeof TITLES): Promise<Locator> {
  if (section) await runFromPalette(page, `Document setup: ${TITLES[section]}`);
  else await setupButton(page).click();
  const panel = setupPanel(page);
  await expect(panel).toBeVisible();
  return panel;
}
