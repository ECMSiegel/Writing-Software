import { expect, type Page } from "@playwright/test";

// The Projects page: seeding it and choosing its sort.

type Seed = { id: string; title: string; createdAt: string; updatedAt: string };

/** Stores these projects, each empty, and shows them on the Projects page. */
export async function seedProjects(page: Page, seeds: Seed[]) {
  await page.goto("/");
  await page.evaluate((projects) => {
    for (const p of projects)
      localStorage.setItem(
        "folio.preview.project." + p.id,
        JSON.stringify({ ...p, revision: 1, order: [], entries: [] }),
      );
  }, seeds);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(seeds.length);
}

/** Picks a sort in the Sort menu and shuts the menu. */
export async function sortBy(page: Page, label: "Name" | "Added" | "Edited" | "Custom") {
  const trigger = page.getByRole("button", { name: "Sort projects" });
  await trigger.click();
  const menu = page.getByRole("menu", { name: "Sort projects" });
  await expect(menu).toBeVisible();
  await menu.getByRole("menuitemradio", { name: label, exact: true }).click();
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(trigger).toContainText(label);
}
