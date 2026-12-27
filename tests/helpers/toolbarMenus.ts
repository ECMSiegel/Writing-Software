import { expect, type Locator, type Page } from "@playwright/test";

type InsertName = "Insert image" | "Insert table" | "Add link" | "Insert page break";
type ListName = "Bullet list" | "Numbered list" | "Block quote";

/**
 * The formatting control with this name, opening whatever holds it. Where there is a button (on the bar or in More
 * formatting) it is that button; otherwise it is the row of the Insert or Lists menu.
 */
export async function toolbarControl(page: Page, name: InsertName | ListName): Promise<Locator> {
  const bar = page.getByRole("toolbar", { name: "Formatting" });
  const button = page.getByRole("button", { name, exact: true });
  const menu = ["Bullet list", "Numbered list", "Block quote"].includes(name) ? "Lists" : "Insert";
  const trigger = bar.getByRole("button", { name: menu, exact: true });
  const reachable = async () => (await button.isVisible()) || (await trigger.isVisible());

  await expect(bar).toBeVisible();
  if (!(await reachable())) {
    const panel = page.getByRole("dialog", { name: "More formatting" });
    if (!(await panel.isVisible())) await bar.getByRole("button", { name: "More formatting", exact: true }).click();
    await expect(panel).toBeVisible();
  }
  if (await button.isVisible()) return button;
  await trigger.click();
  return page.getByRole("menuitem", { name, exact: true }).or(page.getByRole("menuitemradio", { name, exact: true }));
}

export async function insertAction(page: Page, name: InsertName) {
  await (await toolbarControl(page, name)).click();
}

export async function listAction(page: Page, name: ListName) {
  await (await toolbarControl(page, name)).click();
}

export async function toolbarButton(page: Page, name: string) {
  const button = page.getByRole("button", { name, exact: true });
  if (!(await button.isVisible())) {
    await page.getByRole("button", { name: "More formatting", exact: true }).click();
  }
  await expect(button).toBeVisible();
  return button;
}

/** Brings the writing aids (Focus mode, Prose check) into reach, opening More formatting when they are inside it. */
export async function showAids(page: Page) {
  const focus = page.getByRole("button", { name: "Focus mode", exact: true });
  if (!(await focus.isVisible().catch(() => false))) {
    const more = page.getByRole("button", { name: "More formatting", exact: true });
    if (await more.isVisible().catch(() => false)) await more.click();
  }
  await expect(focus).toBeVisible({ timeout: 5_000 });
}
