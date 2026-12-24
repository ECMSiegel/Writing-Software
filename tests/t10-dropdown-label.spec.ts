import { test, expect, type Page } from "@playwright/test";

// T314 (LP T10): a Dropdown inside a <label> must stay closed after a mouse pick.
async function newProject(page: Page, title: string, template = "Blank") {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("toolbar", { name: "Formatting" })).toBeVisible();
}

async function openPdfEngine(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const trigger = page.locator('[data-setting="export.pdfEngine"]').getByRole("button", { name: "PDF engine", exact: true });
  await trigger.scrollIntoViewIfNeeded();
  await expect(trigger).toBeVisible();
  return trigger;
}

/** Mouse-pick the option at `index`; the list must stay closed afterwards. */
async function mousePick(page: Page, trigger: ReturnType<Page["getByRole"]>, index: number) {
  await trigger.click();
  const options = page.getByRole("option");
  await expect(options.first()).toBeVisible();
  await page.waitForTimeout(400); // reveal animation
  const option = options.nth(index);
  const text = ((await option.innerText()) ?? "").trim();
  await option.click();
  await page.waitForTimeout(700); // close animation, and any re-open
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(trigger).toContainText(text);
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
}

// OB4: the Projects-page Sort is the sort menu (Sort by / Direction / Folders), which stays open
// after a pick on purpose and closes with Escape; the pick must still show on the trigger.
test("Projects-page Sort shows the pick, stays open, and closes with Escape", async ({ page }) => {
  await newProject(page, "T10 sort");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
  const sort = page.getByRole("button", { name: "Sort projects" });
  await sort.click();
  const menu = page.getByRole("menu", { name: "Sort projects" });
  await expect(menu).toBeVisible();
  await page.waitForTimeout(400); // reveal animation
  await menu.getByRole("menuitemradio", { name: "Words", exact: true }).click();
  await expect(sort).toContainText("Words");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(sort).toHaveAttribute("aria-expanded", "false");
});

test("Bibliography order stays closed after a mouse pick", async ({ page }) => {
  await newProject(page, "T10 bibliography", "Chicago");
  await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
  const order = page.locator(".bibliography-page").getByRole("button", { name: "Bibliography order", exact: true });
  await expect(order).toBeVisible();
  await mousePick(page, order, 1);
});

test("Settings PDF engine stays closed after a mouse pick", async ({ page }) => {
  await newProject(page, "T10 settings");
  const engine = await openPdfEngine(page);
  await mousePick(page, engine, 0);
});

test("keyboard choice still closes the list and returns focus to the trigger", async ({ page }) => {
  await newProject(page, "T10 keys");
  const engine = await openPdfEngine(page);
  await engine.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("option").first()).toBeVisible();
  await page.waitForTimeout(400);
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(700);
  await expect(page.getByRole("option")).toHaveCount(0);
  await expect(engine).toBeFocused();
});
