import { test, expect, type Page } from "@playwright/test";

// FP20: native file inputs are never drawn, and each "Load ..." button still opens the file chooser.

async function openDialogSettings(page: Page) {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.goto("/");
  await page.locator(".library-display > .library-settings").click();
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
}

test("on every Settings tab no file input has a visible box", async ({ page }) => {
  await openDialogSettings(page);
  const dialog = page.getByRole("dialog", { name: "Settings" });
  const tabs = await dialog.getByRole("tab").allInnerTexts();
  expect(tabs.length).toBeGreaterThan(3);
  for (const name of tabs) {
    await dialog.getByRole("tab", { name, exact: true }).click();
    const drawn = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          const s = getComputedStyle(el);
          return s.display !== "none" && s.visibility !== "hidden" && r.width > 2 && r.height > 2;
        })
        .map((el) => el.getAttribute("aria-label") ?? el.className));
    expect(drawn, `tab ${name}`).toEqual([]);
  }
});

test("the Load and Add buttons in the Projects-page Settings open the file chooser, on one line", async ({ page }) => {
  await openDialogSettings(page);
  const dialog = page.getByRole("dialog", { name: "Settings" });
  const cases: [string, string][] = [
    ["General", "Bring settings in..."],
    ["Appearance", "Add font..."],
    ["Appearance", "Load a look..."],
    ["Shortcuts", "Load key set..."],
  ];
  for (const [tab, button] of cases) {
    await dialog.getByRole("tab", { name: tab, exact: true }).click();
    const target = dialog.getByRole("button", { name: button, exact: true });
    await target.scrollIntoViewIfNeeded();
    const chooser = page.waitForEvent("filechooser");
    await target.click();
    await chooser;
    const box = (await target.boundingBox())!;
    expect(box.height, `${button} is on one line`).toBeLessThan(40);
  }
});
