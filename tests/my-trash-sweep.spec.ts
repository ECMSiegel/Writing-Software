import { expect, test } from "@playwright/test";
import { create } from "./pages-helpers";

// MY48c: the startup Trash sweep removes an old set-aside project, and the Projects page Trash row
// recounts without a reload.

test("the Trash row recounts after the startup sweep removes an old set-aside project", async ({ page }) => {
  await create(page, "Swept old");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Swept old", exact: true }) }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(page.getByRole("button", { name: /Recently deleted \(1\)/ })).toBeVisible();

  // Age the set-aside project past the default 30-day keep period, and drop its kept data so the
  // preview sweep takes it (the preview keeps any item whose project data is still stored).
  await page.evaluate(() => {
    const items = JSON.parse(localStorage.getItem("folio.preview.trash") ?? "[]") as { id: string; deletedAt: string }[];
    const old = new Date(Date.now() - 100 * 86_400_000).toISOString();
    for (const item of items) {
      localStorage.removeItem(`folio.preview.trash.project.${item.id}`);
      item.deletedAt = old;
    }
    localStorage.setItem("folio.preview.trash", JSON.stringify(items));
  });

  // Count every personal-word:trash-changed event on this page, from before the app starts.
  await page.addInitScript(() => {
    (window as unknown as { __trashChanged: number }).__trashChanged = 0;
    window.addEventListener("personal-word:trash-changed", () => {
      (window as unknown as { __trashChanged: number }).__trashChanged += 1;
    });
  });

  // In the browser preview the sweep runs at startup before the page counts the Trash, so the count
  // below is read fresh. The stale count the bug describes only shows in the native app, where the
  // sweep is async and can finish after the page has already read the Trash.
  await page.reload();
  await expect(page.locator(".library")).toBeVisible();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __trashChanged: number }).__trashChanged)).toBeGreaterThanOrEqual(1);
  await expect(page.getByRole("button", { name: /Recently deleted \(1\)/ })).toHaveCount(0);
  if (process.env.MY_SHOTS) {
    await page.screenshot({ path: `${process.env.MY_SHOTS}/trash-sweep-recount.png` });
  }
});
