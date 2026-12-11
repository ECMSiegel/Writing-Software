import { expect, test, type Page } from "@playwright/test";

// ED-15: Escape clears picked sidebar rows from anywhere (focus in the document or on a button
// outside the sidebar), and steps aside for a dialog or an Escape something else already used (the Find bar).

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, title)).toBeVisible();
}

const row = (page: Page, title: string) =>
  page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: title });
const main = (page: Page, title: string) => row(page, title).locator(".entry-main");

/** Two sections: "Opening" and "Second section", both picked (Shift-click range). */
async function pickTwo(page: Page) {
  await createProject(page, "Escape clears picks");
  await addSection(page, "Second section");
  await main(page, "Opening").click();
  await main(page, "Second section").click({ modifiers: ["Shift"] });
  await expect(main(page, "Opening")).toHaveAttribute("aria-selected", "true");
  await expect(main(page, "Second section")).toHaveAttribute("aria-selected", "true");
}
const picked = async (page: Page) => (await page.locator('.entry-main[aria-selected="true"]').count());

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
});

test("Escape in the document text clears the picked rows", async ({ page }) => {
  await pickTwo(page);
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Escape");
  await expect(main(page, "Opening")).toHaveAttribute("aria-selected", "false");
  await expect(main(page, "Second section")).toHaveAttribute("aria-selected", "false");
  expect(await picked(page)).toBe(0);
});

test("Escape on a button outside the sidebar also clears the picked rows", async ({ page }) => {
  await pickTwo(page);
  const projects = page.getByRole("button", { name: "Projects", exact: true });
  await projects.focus();
  await expect(projects).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(main(page, "Opening")).toHaveAttribute("aria-selected", "false");
});

test("Escape with Settings open closes Settings and keeps the picks", async ({ page }) => {
  await pickTwo(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const tabs = page.getByRole("tablist", { name: "Settings tabs" });
  await expect(tabs).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(tabs).toBeHidden();
  await expect(main(page, "Opening")).toHaveAttribute("aria-selected", "true");
  await expect(main(page, "Second section")).toHaveAttribute("aria-selected", "true");
});

test("with picks and the Find bar open, the first Escape in the editor closes the bar and the second clears the picks", async ({ page }) => {
  await pickTwo(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.getByRole("textbox", { name: "Find", exact: true });
  await expect(find).toBeFocused();
  await editor.click();
  await page.keyboard.press("Escape");
  await expect(find).toBeHidden();
  expect(await picked(page)).toBe(2);
  await page.keyboard.press("Escape");
  await expect(main(page, "Opening")).toHaveAttribute("aria-selected", "false");
  expect(await picked(page)).toBe(0);
});

test("with no picks Escape in the document does nothing to the sidebar", async ({ page }) => {
  await createProject(page, "No picks");
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Escape");
  await expect(main(page, "Opening")).toBeVisible();
  expect(await picked(page)).toBe(0);
});
