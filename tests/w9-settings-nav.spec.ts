import { test, expect, type Page } from "@playwright/test";
import { closeSettings } from "./helpers/settings";

// Settings tabs (MY09 replaced the scroll-spy section strip): the strip stays put while a long
// tab scrolls, each tab shows its own headings, and the tab last opened is kept.

async function openSettings(page: Page, title: string) {
  await page.setViewportSize({ width: 1100, height: 520 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.locator(".project-settings .settings-nav")).toBeVisible();
}

test("the tab strip stays in view while a long tab scrolls", async ({ page }) => {
  await openSettings(page, "Settings strip");
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const panel = page.getByRole("tabpanel");
  const scrolled = await panel.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
    return { top: el.scrollTop, room: el.scrollHeight - el.clientHeight };
  });
  expect(scrolled.room, "the Writing tab is taller than the window").toBeGreaterThan(0);
  expect(scrolled.top).toBeGreaterThan(0);
  await expect(page.locator(".settings-nav")).toBeInViewport();
  await expect(page.getByRole("tab", { name: "General", exact: true })).toBeInViewport();
});

test("each tab shows its own headings and the chosen tab is weight and colour", async ({ page }) => {
  await openSettings(page, "Settings tabs headings");
  const headings = () => page.getByRole("tabpanel").getByRole("heading", { level: 2 }).allTextContents();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  expect(await headings()).toEqual(expect.arrayContaining(["Sidebar"]));
  expect(await headings()).not.toContain("Bottom rows");
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  expect(await headings()).toEqual(["Goals"]);
  const goals = page.getByRole("tab", { name: "Goals", exact: true });
  await expect(goals).toHaveCSS("font-weight", "600");
  await expect(goals).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(page.getByRole("tab", { name: "Storage", exact: true })).not.toHaveCSS("font-weight", "600");
});

test("the tab last opened is still open after leaving Settings and coming back", async ({ page }) => {
  await openSettings(page, "Settings remembers");
  await page.getByRole("tab", { name: "Storage", exact: true }).click();
  await closeSettings(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Storage", exact: true })).toHaveAttribute("aria-selected", "true");
});
