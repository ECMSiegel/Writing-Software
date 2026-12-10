import { test, expect, type Page } from "@playwright/test";

// CB-8: the Shortcuts status line is always in the page, empty when there is no message, so a screen reader hears it.

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

test("the Shortcuts status line is in the page when empty, and holds the message after a refusal", async ({ page }, testInfo) => {
  await createProject(page, "Shortcut status line");
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await expect(section).toBeVisible();
  const status = section.locator('p[role="status"]');
  await expect(status).toHaveCount(1);
  await expect(status).toHaveText("");
  const shoot = async (state: string) => {
    for (const width of [900, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.screenshot({ path: testInfo.outputPath(`shortcuts-status-${state}-${width}-${scheme}.png`) });
      }
    }
  };
  await shoot("empty");

  // A refused chord writes the message into the same element.
  // Groups start closed: open them all so the row can be reached.
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  const row = section.locator('[data-shortcut="focusMode"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Meta+c");
  await expect(status).toHaveText("Focus mode: That shortcut is reserved by macOS.");
  await expect(section.locator('p[role="status"]')).toHaveCount(1);
  await shoot("message");
});
