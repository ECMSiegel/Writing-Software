import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";
import { create } from "./pages-helpers";

const shotDir = "MY26-shots";

async function openPageSetup(page: Page) {
  const more = page.getByRole("button", {
    name: "More formatting",
    exact: true,
  });
  if (await more.isVisible()) await more.click();
  await page.getByRole("button", { name: "Page setup", exact: true }).click();
  return page.getByRole("dialog", { name: "Page setup" });
}

async function savedProject(page: Page, title: string) {
  return page.evaluate((name) => {
    const project = Object.keys(localStorage)
      .filter((key) => key.startsWith("folio.preview.project."))
      .map((key) => JSON.parse(localStorage.getItem(key)!))
      .find((item) => item.title === name);
    return project;
  }, title);
}

test.use({ viewport: { width: 1440, height: 900 } });

test("six papers and four-side margins shared by screen and export", async ({
  page,
}, testInfo) => {
  await create(page, "Page geometry");
  const setup = await openPageSetup(page);
  if (process.env.MY_SHOTS) {
    mkdirSync(testInfo.outputPath(shotDir), { recursive: true });
    await page.emulateMedia({ colorScheme: "light" });
    await expect(setup.getByLabel("Link margins")).toBeVisible();
    await page.waitForTimeout(350);
    await page.screenshot({ path: testInfo.outputPath(`${shotDir}/page-setup-light.png`) });
  }
  await setup.getByRole("button", { name: "Paper size" }).click();
  for (const name of ["Letter", "A4", "Legal", "A5", "B5", "Executive"])
    await expect(page.getByRole("option", { name, exact: true })).toBeVisible();
  await page.getByRole("option", { name: "Legal", exact: true }).click();
  const paper = page.locator(".editor-paper");
  await expect
    .poll(() =>
      paper.evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--page-width").trim(),
      ),
    )
    .toBe("816px");
  await expect
    .poll(() =>
      paper.evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--page-height").trim(),
      ),
    )
    .toBe("1344px");

  await expect(setup.getByLabel("Link margins")).toBeChecked();
  const leftScreen = setup.getByLabel("left page margin in inches");
  await expect(leftScreen).toHaveAttribute("step", "0.0625");
  await setup.getByLabel("Link margins").uncheck();
  await leftScreen.fill("2");
  await expect
    .poll(() =>
      paper.evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--page-margin-left").trim(),
      ),
    )
    .toBe("192px");
  await expect
    .poll(() =>
      paper.evaluate((el) =>
        getComputedStyle(el).getPropertyValue("--page-margin-right").trim(),
      ),
    )
    .toBe("96px");
  await expect
    .poll(async () => {
      const project = await savedProject(page, "Page geometry");
      return project.documentSettings?.margins?.left ?? null;
    })
    .toBe(2);

  if (process.env.MY_SHOTS) {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForTimeout(350);
    await page.screenshot({ path: testInfo.outputPath(`${shotDir}/page-setup-dark.png`) });
  }

  await page.keyboard.press("Escape");
  await page
    .locator(".topbar")
    .getByRole("button", { name: "Export", exact: true })
    .click();
  await page
    .getByRole("menu", { name: "Export" })
    .getByRole("menuitem", { name: "Export settings..." })
    .click();
  await page.getByRole("tab", { name: "Page", exact: true }).click();
  const exportPanel = page.locator(".settings-section", {
    hasText: "Export typeface",
  });
  if (process.env.MY_SHOTS) {
    await page.emulateMedia({ colorScheme: "light" });
    await expect(exportPanel.getByLabel("Link margins")).toBeVisible();
    await exportPanel.getByLabel("Link margins").scrollIntoViewIfNeeded();
    await page.waitForTimeout(350);
    await page.screenshot({ path: testInfo.outputPath(`${shotDir}/export-margins-light.png`) });
    await page.emulateMedia({ colorScheme: "dark" });
    await page.waitForTimeout(350);
    await page.screenshot({ path: testInfo.outputPath(`${shotDir}/export-margins-dark.png`) });
  }
  // Screen and export margins are one set, so the 2 in left margin set above already shows here, unlinked.
  await expect(exportPanel.getByLabel("Link margins")).not.toBeChecked();
  const leftExport = exportPanel.getByLabel("left export margin in inches");
  await expect(leftExport).toHaveValue("2");
  await expect(leftExport).toHaveAttribute("step", "0.0625");
  // An export-side change moves the screen: margins are one set.
  await leftExport.fill("1.5");
  await expect(leftExport).toHaveValue("1.5");
  await expect
    .poll(async () => {
      const project = await savedProject(page, "Page geometry");
      return project.pageLayout?.margins?.left ?? null;
    })
    .toBe(144);
  const saved = await savedProject(page, "Page geometry");
  expect(saved.documentSettings.margins).toEqual({
    top: 1,
    right: 1,
    bottom: 1,
    left: 1.5,
  });
  expect(saved.documentSettings.marginInches).toBe(1);
  expect(saved.pageLayout.margins).toEqual({
    top: 96,
    right: 96,
    bottom: 96,
    left: 144,
  });
});

test("the Page margins menu sets all four sides and links them", async ({
  page,
}) => {
  await create(page, "Margin presets");
  const setup = await openPageSetup(page);
  await setup.getByLabel("Link margins").uncheck();
  await setup.getByLabel("left page margin in inches").fill("2");
  await setup.getByRole("button", { name: "Page margins" }).click();
  await page.getByRole("option", { name: "1½ inches", exact: true }).click();
  const paper = page.locator(".editor-paper");
  for (const side of ["top", "right", "bottom", "left"])
    await expect
      .poll(() =>
        paper.evaluate(
          (el, s) =>
            getComputedStyle(el).getPropertyValue(`--page-margin-${s}`).trim(),
          side,
        ),
      )
      .toBe("144px");
  await expect(setup.getByLabel("Link margins")).toBeChecked();
});
