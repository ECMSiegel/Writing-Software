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

test("ST-6: the one General reset button shares the Updates controls column", async ({ page }) => {
  const settings = await openGeneral(page, "General layout");
  const updates = settings.getByRole("region", { name: "Updates" });
  // The inner locator of `has` is queried inside each section, so it must not start from the dialog.
  const reset = settings.locator(".settings-section").filter({ has: page.getByRole("heading", { name: "Reset", exact: true }) });
  const check = updates.getByRole("button", { name: "Check for updates", exact: true });
  const everything = reset.getByRole("button", { name: "Reset everything", exact: true });
  const [checkRect, everythingRect] = await Promise.all([check, everything].map(async (button) => (await button.boundingBox())!));
  expect(Math.abs(everythingRect.x - checkRect.x), "the Reset button aligns with the Updates controls column").toBeLessThanOrEqual(1);
  await expect(reset.getByRole("button", { name: "Reset all settings" })).toHaveCount(0);
});

test("the template file is under My setup, its dropdown at most 300 px wide", async ({ page }) => {
  const settings = await openGeneral(page, "General template");
  const mine = settings.locator('[data-group="general:My setup"] [data-setting="template.file"]');
  await expect(mine.getByRole("button", { name: "Save template...", exact: true })).toBeVisible();
  await expect(mine.getByRole("button", { name: "Load a template...", exact: true })).toBeVisible();
  const dropdown = mine.locator(".dropdown").filter({ has: page.getByRole("button", { name: "Template to save", exact: true }) });
  await dropdown.scrollIntoViewIfNeeded();
  expect((await dropdown.boundingBox())!.width).toBeLessThanOrEqual(300);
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
  for (const size of [{ width: 850, height: 600 }, { width: 2560, height: 1415 }]) {
    await page.setViewportSize(size);
    await settings.getByRole("button", { name: "Reset everything", exact: true }).click();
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

for (const [width, height] of [[2560, 1415], [1240, 840]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`ST-6 shot: General at ${width} x ${height}, ${scheme}`, async ({ page }, testInfo) => {
      const settings = await openGeneral(page, `General ${width} ${scheme}`);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme });
      await expect(settings.getByRole("tab", { name: "General", exact: true })).toHaveAttribute("aria-selected", "true");
      await page.screenshot({ path: testInfo.outputPath(`st6-general-${width}-${scheme}.png`) });
      // The Reset row sits under the panel's bottom edge at rest: a second picture scrolled to the end shows it.
      await settings.getByRole("tabpanel").evaluate((el) => { el.scrollTop = el.scrollHeight; });
      await expect(settings.getByRole("button", { name: "Reset everything", exact: true })).toBeInViewport();
      await page.screenshot({ path: testInfo.outputPath(`st6-general-${width}-${scheme}-end.png`) });
    });
  }
}
