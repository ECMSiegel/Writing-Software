import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

async function openGeneral(page: Page, title: string) {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  await create(page, title);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings" });
  await expect(settings.getByRole("tab", { name: "General", exact: true })).toBeVisible();
  await settings.getByRole("tab", { name: "General", exact: true }).click();
  return settings;
}

test("ST-6: Reset everything, the last row of All my settings, shares the Updates controls column", async ({ page }) => {
  const settings = await openGeneral(page, "General layout");
  const updates = settings.getByRole("region", { name: "Updates" });
  const reset = settings.getByRole("region", { name: "All my settings" }).locator(".settings-field").last();
  const check = updates.getByRole("button", { name: "Check for updates", exact: true });
  const everything = reset.getByRole("button", { name: "Reset everything to defaults", exact: true });
  const [checkRect, everythingRect] = await Promise.all([check, everything].map(async (button) => (await button.boundingBox())!));
  expect(Math.abs(everythingRect.x - checkRect.x), "the Reset button aligns with the Updates controls column").toBeLessThanOrEqual(1);
});

test("My templates is under New projects, its dropdown at most 300 px wide and Delete beside it", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.templates", JSON.stringify([
    { id: "a", name: "Alpha", description: "", custom: true, sections: [{ title: "One", content: { type: "doc", content: [{ type: "paragraph" }] } }] },
  ])));
  const settings = await openGeneral(page, "General template");
  const mine = settings.locator('[data-group="general:New projects"] [data-setting="template.file"]');
  const dropdown = mine.locator(".dropdown").filter({ has: page.getByRole("button", { name: "My templates", exact: true }) });
  await dropdown.scrollIntoViewIfNeeded();
  const middle = (box: { y: number; height: number }) => box.y + box.height / 2;
  const list = (await dropdown.boundingBox())!;
  expect(list.width).toBeLessThanOrEqual(300);
  for (const name of ["Delete template"]) {
    const box = (await mine.getByRole("button", { name, exact: true }).boundingBox())!;
    expect(Math.abs(middle(box) - middle(list)), name).toBeLessThanOrEqual(1);
    expect(box.x, name).toBeGreaterThan(list.x + list.width);
  }
});

test("ST-6: Not checked yet sits in the Updates version row, after its buttons", async ({ page }) => {
  const settings = await openGeneral(page, "General status");
  const updates = settings.getByRole("region", { name: "Updates" });
  const row = updates.locator(".settings-field").filter({ has: page.getByRole("button", { name: "Check for updates", exact: true }) });
  const status = row.getByRole("status").filter({ hasText: "Not checked yet" });
  await expect(status).toBeVisible();
  const [checkRect, statusRect] = await Promise.all([row.getByRole("button", { name: "Check for updates", exact: true }), status].map(async (el) => (await el.boundingBox())!));
  expect(statusRect.x, "the status comes after the buttons").toBeGreaterThan(checkRect.x + checkRect.width);
  expect(Math.abs((statusRect.y + statusRect.height / 2) - (checkRect.y + checkRect.height / 2)), "the status is on the buttons' line").toBeLessThanOrEqual(2);
  // The row does not wrap, so the longer line must still fit the section in the smallest window the card names.
  await page.setViewportSize({ width: 850, height: 600 });
  await status.scrollIntoViewIfNeeded();
  const [sectionRect, narrowStatus] = await Promise.all([updates, status].map(async (el) => (await el.boundingBox())!));
  expect(narrowStatus.x + narrowStatus.width, "at 850 x 600 the status ends inside the Updates section").toBeLessThanOrEqual(sectionRect.x + sectionRect.width + 1);
});

test("ST-6: Reset everything confirmation remains whole and inside the window", async ({ page }) => {
  const settings = await openGeneral(page, "Reset confirmation bounds");
  for (const size of [{ width: 850, height: 600 }]) {
    await page.setViewportSize(size);
    await settings.getByRole("button", { name: "Reset everything to defaults", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Reset everything to defaults?" });
    const body = dialog.locator(".dialog-body");
    await expect(dialog).toBeVisible();
    const fit = await body.evaluate((el: HTMLElement) => {
      const box = el.getBoundingClientRect();
      const dialogBox = el.closest<HTMLElement>("[role=dialog]")!.getBoundingClientRect();
      const text = el.innerText;
      const chain: string[] = [];
      for (let parent = el.parentElement; parent && parent !== el.closest("[role=dialog]"); parent = parent.parentElement) {
        const style = getComputedStyle(parent);
        if (/(auto|scroll|hidden|clip)/.test(`${style.overflowX} ${style.overflowY}`)) {
          const parentBox = parent.getBoundingClientRect();
          if (box.left < parentBox.left - 1 || box.right > parentBox.right + 1 || box.top < parentBox.top - 1 || box.bottom > parentBox.bottom + 1)
            chain.push(parent.className.toString());
        }
      }
      return {
        text,
        scrollHeight: el.scrollHeight,
        clientHeight: el.clientHeight,
        insideDialog: box.left >= dialogBox.left - 1 && box.right <= dialogBox.right + 1 && box.top >= dialogBox.top - 1 && box.bottom <= dialogBox.bottom + 1,
        clippedAncestors: chain,
      };
    });
    expect(fit.text).toContain("Every setting goes back to its default");
    expect(fit.text).toContain("are kept.");
    expect(fit.scrollHeight).toBeLessThanOrEqual(fit.clientHeight + 1);
    expect(fit.insideDialog).toBe(true);
    expect(fit.clippedAncestors).toEqual([]);
    for (const name of ["Reset everything", "Cancel"]) {
      const button = dialog.getByRole("button", { name, exact: true });
      await expect(button).toBeInViewport();
      if (name === "Reset everything") {
        await expect(button).toHaveClass(/primary/);
        await expect(button).toHaveClass(/destructive/);
      }
    }
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }
});
