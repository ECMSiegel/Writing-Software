import { test, expect, type Page } from "@playwright/test";
import { showComments } from "./helpers/commentView";

// A tip that shows only because the pointer rests on a control must not take Escape from what is open: a writer who
// clicks a button and leaves the pointer there has the button's tip on the screen half a second later, and Escape then
// closed the tip and nothing else (found as presses "missed" on a busy Mac, 2026-12-25). Every test waits for the tip,
// so the slow case is the only one tried. A tip shown by keyboard focus still takes the first Escape
// (ws-overflow-tip.spec.ts (d), sb-row-tip.spec.ts (e)).

const tip = (page: Page, words: string | RegExp) => page.getByRole("tooltip").filter({ hasText: words });

async function newProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

test("a new comment's card closes on the first Escape while the tip of the button that opened it shows", async ({ page }) => {
  await page.goto("/");
  await newProject(page, "Tip and card");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await showComments(page); // the column stands already: the bar does not move away from under the pointer
  await editor.fill("Echo");
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString().trim() ?? "")).toBe("Echo");
  await page.getByRole("button", { name: "Comment on selection" }).click();
  const words = page.locator(".comment-layer").getByLabel("Comment", { exact: true });
  await expect(words).toBeFocused();
  await expect(tip(page, "Comment on selection")).toBeVisible();
  await expect(words).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(words).toHaveCount(0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
});

test("the Sort projects menu closes on the first Escape when its button was pressed with the tip showing", async ({ page }) => {
  await page.goto("/");
  const button = page.getByRole("button", { name: "Sort projects" });
  await button.hover();
  await expect(tip(page, "Sort projects")).toBeVisible();
  await button.click();
  const menu = page.getByRole("menu", { name: "Sort projects" });
  await expect(menu).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
});

test("a folder's menu opened by key closes on the first Escape while the pointer rests on New folder", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "New folder", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Folder name" })).toBeFocused();
  await page.keyboard.type("Essays");
  await page.keyboard.press("Enter");
  const folder = page.locator("[data-folder-heading]").getByRole("button", { name: "Essays", exact: true });
  await folder.focus();
  await expect(tip(page, "New folder")).toBeVisible();
  await page.keyboard.press("ContextMenu");
  const menu = page.getByRole("menu");
  await expect(menu).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(folder).toBeFocused();
});
