import { test, expect } from "@playwright/test";

// FX-19: a new Screenplay's starter line, "INT. LOCATION - DAY", is a Scene, so the Screenplay paragraph style
// dropdown reads "Scene" when the caret is in it.
for (const scheme of ["light", "dark"] as const) {
  test(`FX-19: the starter line of a new Screenplay is a Scene (${scheme})`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 2560, height: 1415 });
    await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Screenplay", exact: true }).click();
    await page.getByLabel("Project title").fill("Starter scene");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByText("Saved", { exact: true })).toBeVisible();
    const editor = page.getByRole("textbox", { name: "Writing editor" });
    const line = editor.locator("p").first();
    await expect(line).toHaveText("INT. LOCATION - DAY");
    await line.click();
    const box = page.getByRole("button", { name: "Screenplay paragraph style" });
    await expect(box).toHaveText("Scene");
    await expect(line).toHaveAttribute("data-paragraph-style", "scene");
    await box.click();
    const menu = page.getByRole("listbox", { name: "Screenplay paragraph style" });
    await expect(menu).toBeVisible();
    const sceneOption = menu.getByRole("option", { name: "Scene", exact: true });
    await expect(sceneOption).toBeVisible();
    await expect(sceneOption).toHaveAttribute("aria-selected", "true");
    await expect(sceneOption.locator(".dropdown-check svg")).toBeVisible();
    for (const other of ["Action", "Character", "Dialogue", "Parenthetical"]) {
      await expect(menu.getByRole("option", { name: other, exact: true })).toHaveAttribute("aria-selected", "false");
    }
    await menu.evaluate((el) => Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)));
    await expect(menu).toHaveCSS("opacity", "1");
    await page.screenshot({ path: testInfo.outputPath(`starter-scene-menu-${scheme}.png`) });
  });
}
