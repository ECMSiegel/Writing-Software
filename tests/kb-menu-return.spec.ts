import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { clearFocusCalls, focusCalls, recordFocusCalls } from "./helpers/focusCalls";

async function addResearchSource(page: Page, sourceTitle: string) {
  await page.getByRole("button", { name: "Research", exact: true }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(sourceTitle);
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  const sourceBtn = page.locator("aside.sidebar button.entry-main").filter({ hasText: sourceTitle });
  if (!(await sourceBtn.isVisible())) {
    await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  }
  await expect(sourceBtn).toBeVisible();
}

async function settleAnimations(page: Page) {
  await page.evaluate(async () => {
    for (const anim of document.getAnimations()) {
      try {
        anim.finish();
      } catch {
        // ignore infinite animations
      }
    }
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  });
}

test("Research source row, Projects row menu, and Projects Peek restore focus with focusVisible: true", async ({ page }) => {
  await recordFocusCalls(page);
  await page.setViewportSize({ width: 1240, height: 840 });

  // 1. Sidebar Research source row: right-click -> Escape
  await create(page, "KB-6 Project");
  await addResearchSource(page, "Analytical Engine");
  const sourceBtn = page.locator("aside.sidebar button.entry-main").filter({ hasText: "Analytical Engine" });
  await expect(sourceBtn).toBeVisible();

  await sourceBtn.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await clearFocusCalls(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await expect(sourceBtn).toBeFocused();
  const sidebarFocusVisible = await sourceBtn.evaluate((el) => el.matches(":focus-visible"));
  expect(sidebarFocusVisible, "sidebar Research source row :focus-visible").toBe(true);
  const sidebarCalls = await focusCalls(page);
  expect.soft(
    sidebarCalls.some((c) => c.target.includes("entry-main") && c.focusVisible === true),
    `sidebar restoring focus call must pass focusVisible: true (got ${JSON.stringify(sidebarCalls)})`,
  ).toBe(true);

  // 2. Projects page row: right-click -> Escape
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const projectBtn = page.getByRole("main", { name: "Projects" }).getByRole("button", { name: "KB-6 Project", exact: true });
  await expect(projectBtn).toBeVisible();

  await projectBtn.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();
  await clearFocusCalls(page);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await expect(projectBtn).toBeFocused();
  const projectMenuFocusVisible = await projectBtn.evaluate((el) => el.matches(":focus-visible"));
  expect(projectMenuFocusVisible, "Projects row after menu Escape :focus-visible").toBe(true);
  const projectMenuCalls = await focusCalls(page);
  expect.soft(
    projectMenuCalls.some((c) => c.target.includes("KB-6 Project") && c.focusVisible === true),
    `Projects menu restoring focus call must pass focusVisible: true (got ${JSON.stringify(projectMenuCalls)})`,
  ).toBe(true);

  // 3. Projects page row Peek: Space -> Escape
  await page.keyboard.press("Space");
  const peekDialog = page.getByRole("dialog", { name: "Peek at KB-6 Project" });
  await expect(peekDialog).toBeVisible();
  await clearFocusCalls(page);
  await page.keyboard.press("Escape");
  await expect(peekDialog).toHaveCount(0);

  await expect(projectBtn).toBeFocused();
  const peekFocusVisible = await projectBtn.evaluate((el) => el.matches(":focus-visible"));
  expect(peekFocusVisible, "Projects row after Peek Escape :focus-visible").toBe(true);
  await expect
    .configure({ soft: true })
    .poll(async () => (await focusCalls(page)).some((c) => c.target.includes("KB-6 Project") && c.focusVisible === true), {
      message: "Peek restoring focus call must pass focusVisible: true",
    })
    .toBe(true);
});

// SHOTS (master Decision 8: 2560 x 1415 first; a line naming 862 x 682 takes 850 x 600 too). Question: right after
// Escape closed its menu, which row has the keyboard ring, and is the ring whole?
test("KB-6 screenshots at 2560 x 1415, 1240 x 840, 862 x 682 and 850 x 600, light and dark, Plain and Color", async ({ page }, testInfo) => {
  test.setTimeout(240_000);

  await create(page, "KB-6 Shots Project");
  await addResearchSource(page, "Analytical Engine");
  await page.evaluate(() => localStorage.setItem("personal-word.restoreTabs", "true"));

  const vps = [
    { name: "2560", width: 2560, height: 1415 },
    { name: "1240", width: 1240, height: 840 },
    { name: "862", width: 862, height: 682 },
    { name: "850", width: 850, height: 600 },
  ];

  const setLook = async (scheme: "light" | "dark", palette: "plain" | "color") => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.evaluate(
      ({ theme, palette }) => {
        localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme, palette, sections: true }));
      },
      { theme: scheme, palette },
    );
    await page.reload();
  };

  for (const vp of vps) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const scheme of ["light", "dark"] as const) {
      for (const palette of ["plain", "color"] as const) {
        await setLook(scheme, palette);

        // Sidebar Research source row right after Escape closed its menu
        const sourceBtn = page.locator("aside.sidebar button.entry-main").filter({ hasText: "Analytical Engine" });
        if (!(await sourceBtn.isVisible())) {
          await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
        }
        await expect(sourceBtn).toBeVisible();
        await sourceBtn.click({ button: "right" });
        await expect(page.getByRole("menu")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0);
        await expect(sourceBtn).toBeFocused();
        await settleAnimations(page);
        await page.screenshot({
          path: testInfo.outputPath(`sidebar-${vp.width}x${vp.height}-${scheme}-${palette}.png`),
          animations: "disabled",
        });

        // Projects row right after Escape closed its menu
        await page.getByRole("button", { name: "Projects", exact: true }).click();
        const projectBtn = page.getByRole("main", { name: "Projects" }).getByRole("button", { name: "KB-6 Shots Project", exact: true });
        await expect(projectBtn).toBeVisible();
        await projectBtn.click({ button: "right" });
        await expect(page.getByRole("menu")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.getByRole("menu")).toHaveCount(0);
        await expect(projectBtn).toBeFocused();
        await settleAnimations(page);
        await page.screenshot({
          path: testInfo.outputPath(`projects-${vp.width}x${vp.height}-${scheme}-${palette}.png`),
          animations: "disabled",
        });

        // Return to project tab for next iteration
        await projectBtn.click();
        await expect(page.locator(".topbar")).toBeVisible();
      }
    }
  }
});
