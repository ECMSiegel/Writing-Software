import { test, expect } from "@playwright/test";
import { create } from "./pages-helpers";

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("renaming from the sidebar title saves on blur and shows one name", async ({
  page,
}) => {
  await create(page, "Working title");
  await page.locator(".project-switch").click();
  const input = page.getByLabel("Project title");
  await input.fill("Final title");
  // Clicking away saves the rename (plan A2 step 2).
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await expect(page.locator(".project-switch")).toContainText("Final title");
  await page.reload();
  await expect(page.locator(".project-switch")).toContainText("Final title");
});

test("Escape reverts the rename and returns focus to the title", async ({
  page,
}) => {
  await create(page, "Working title");
  await page.locator(".project-switch").click();
  await page.getByLabel("Project title").fill("Renamed draft");
  await page.keyboard.press("Escape");
  await expect(page.locator(".project-switch")).toContainText("Working title");
  await expect(page.locator(".project-switch")).toBeFocused();
});

test("the Enter and Escape of an input method leave the title box open (BUG059)", async ({
  page,
}) => {
  await create(page, "Working title");
  await page.locator(".project-switch").click();
  const input = page.getByRole("textbox", { name: "Project title" });
  await input.fill("Half a word");
  await input.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await input.dispatchEvent("keydown", { key: "Escape", isComposing: true });
  await expect(input).toBeFocused();
  await expect(input).toHaveValue("Half a word");
  await page.keyboard.press("Enter");
  await expect(page.locator(".project-switch")).toContainText("Half a word");
});

test("Enter saves the rename and returns focus to the title", async ({
  page,
}) => {
  await create(page, "Working title");
  await page.locator(".project-switch").click();
  await page.getByLabel("Project title").fill("Entered title");
  await page.keyboard.press("Enter");
  await expect(page.locator(".project-switch")).toContainText("Entered title");
  await expect(page.locator(".project-switch")).toBeFocused();
});

// NOTE13: while a word is being composed, Enter accepts the suggestion and Escape drops it; neither is the box's.
test("an input method's Enter and Escape leave the title box open", async ({ page }) => {
  await create(page, "Working title");
  await page.locator(".project-switch").click();
  const input = page.getByLabel("Project title");
  await input.fill("Half typed");
  // WebKit sends the key that ends a composition with keyCode 229 and no isComposing.
  for (const key of [{ key: "Enter", isComposing: true }, { key: "Enter", keyCode: 229 }, { key: "Escape", isComposing: true }]) {
    await input.dispatchEvent("keydown", key);
    await expect(input).toHaveValue("Half typed");
  }
  await input.press("Enter");
  await expect(page.locator(".project-switch")).toContainText("Half typed");
});

test("the breadcrumb shows only the section with correct semantics", async ({
  page,
}) => {
  await create(page, "Breadcrumb check");
  const breadcrumb = page.locator('nav.breadcrumb[aria-label="Breadcrumb"]');
  await expect(breadcrumb).toBeVisible();
  const items = breadcrumb.locator("ol > li");
  await expect(items).toHaveCount(1);
  await expect(items.first()).toHaveAttribute("aria-current", "page");
  // A fresh project opens in write mode on its first section, so the single
  // item is the section; "Manuscript" is the fallback when no entry is active.
  await expect(items.first()).toContainText("Opening");
  // The project name appears once, above the editor (the tab strip), not here.
  await expect(breadcrumb).not.toContainText("Breadcrumb check");
});
