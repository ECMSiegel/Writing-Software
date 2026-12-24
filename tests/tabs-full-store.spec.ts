import { expect, test } from "@playwright/test";

// A preferences store that is full: open tabs cannot be remembered, and that takes nothing else with it.
test("a tab title that can no longer be stored leaves the page and the typed comment where they are", async ({ page }) => {
  const thrown: string[] = [];
  page.on("pageerror", (error) => thrown.push(error.message));
  // Wide enough for the sidebar, where the project is renamed, beside the comment.
  await page.setViewportSize({ width: 1800, height: 1000 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Tides");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("alpha");
  await editor.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Comment on selection" }).click();
  const comment = page.getByRole("textbox", { name: "Comment", exact: true });
  await comment.fill("keep me");
  // Everything reads, and everything but the tabs is written: only the tabs' text grows here.
  await page.evaluate(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key === "personal-word.tabs") throw new DOMException("full", "QuotaExceededError");
      set.call(this, key, value);
    };
  });
  await page.locator(".project-switch").click();
  await page.getByLabel("Project title").fill("Tides and longer");
  await page.keyboard.press("Enter");
  await expect(page.locator(".project-switch")).toContainText("Tides and longer");
  await expect(editor).toContainText("alpha");
  await expect(comment).toHaveValue("keep me");
  expect(thrown).toEqual([]);
});
