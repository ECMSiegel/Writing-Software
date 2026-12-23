import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// Keyboard focus (a script's focus() alone does not show the :focus-visible ring): start on the Projects tab, then Tab.
async function focusByKeyboard(page: Page, target: Locator) {
  await page.locator(".project-tabs > button").first().focus();
  for (let i = 0; i < 8; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

test("focused active and inactive project tabs keep the full ring inside the tab strip", async ({ page }) => {
  await create(page, "First tab");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second tab");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();

  const tabs = page.locator(".project-tabs");
  await expect(tabs.locator(".project-tab")).toHaveCount(2);
  const checkFocusedTab = async (name: string) => {
    const button = tabs.locator(".project-tab").filter({ hasText: name }).locator("button").first();
    await focusByKeyboard(page, button);
    const result = await button.evaluate((el) => {
      const style = getComputedStyle(el);
      const buttonRect = el.getBoundingClientRect();
      const navRect = el.closest(".project-tabs")!.getBoundingClientRect();
      const ringWidth = Number.parseFloat(style.outlineWidth);
      const ringOffset = Number.parseFloat(style.outlineOffset);
      return {
        outlineStyle: style.outlineStyle,
        ringWidth,
        inside: buttonRect.left - (ringWidth + ringOffset) >= navRect.left
          && buttonRect.right + (ringWidth + ringOffset) <= navRect.right
          && buttonRect.top - (ringWidth + ringOffset) >= navRect.top
          && buttonRect.bottom + (ringWidth + ringOffset) <= navRect.bottom,
      };
    });
    expect(result.outlineStyle).toBe("solid");
    expect(result.ringWidth).toBe(2);
    expect(result.inside).toBe(true);
  };

  await checkFocusedTab("First tab");
  await checkFocusedTab("Second tab");
});

async function twoTabs(page: Page) {
  await create(page, "First tab");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Second tab");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".project-tabs .project-tab")).toHaveCount(2);
}

// Pictures: the tab strip with the inactive tab focused (First tab), then the active tab focused (Second tab, made last).
// The default look is also taken in Color mode (the palette switch sets data-palette="color" on the page root).
const pictureRuns = [
  ...["default", "paper", "sepia", "night", "high-contrast"].map((look) => ({ look, palette: "plain" })),
  { look: "default", palette: "color" },
];
for (const { look, palette } of pictureRuns) {
  test(`pictures: focused tab ring in ${look}${palette === "color" ? " (Color)" : ""}`, async ({ page }, testInfo) => {
    await page.addInitScript((value) => {
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": value }) }));
    }, look);
    await page.goto("/");
    await twoTabs(page);
    if (palette === "color") await page.evaluate(() => { document.documentElement.dataset.palette = "color"; });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      for (const [w, h] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]]) {
        await page.setViewportSize({ width: w, height: h });
        for (const which of ["Second tab", "First tab"]) {
          const button = page.locator(".project-tabs .project-tab").filter({ hasText: which }).locator("button").first();
          await focusByKeyboard(page, button);
          await page.locator(".project-tabs").screenshot({
            path: testInfo.outputPath(`${look}-${palette}-${scheme}-${w}x${h}-focused-${which.split(" ")[0]}.png`),
          });
        }
      }
    }
  });
}
