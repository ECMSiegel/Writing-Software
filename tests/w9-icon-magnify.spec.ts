import { test, expect } from "@playwright/test";
import { backTabKey, tabKey } from "./helpers/tab";
import { addSection } from "./helpers/sidebar";
import { createFromProjects } from "./pages-helpers";

test("standalone icon children magnify on hover and keyboard focus without moving buttons", async ({ page }) => {
  await page.goto("/");
  await createFromProjects(page, "Icon magnify fixture");

  const project = page.locator(".project-row").filter({ hasText: "Icon magnify fixture" });
  const trash = project.locator(".delete-entry");
  const iconCases = [
    { button: trash, child: "svg" },
  ];

  for (const { button, child } of iconCases) {
    await button.scrollIntoViewIfNeeded();
    const boxBefore = await button.boundingBox();
    await button.hover();
    await expect.poll(() => button.locator(`:scope > ${child}`).evaluate((el) => getComputedStyle(el).transform))
      .toBe("matrix(1.25, 0, 0, 1.25, 0, 0)");
    expect(await button.boundingBox()).toEqual(boxBefore);
    await page.mouse.move(0, 0);
    // Keyboard focus: focus-visible only applies after keyboard input, so finish on a Tab key press.
    await button.focus();
    await page.keyboard.press(backTabKey(page));
    await page.keyboard.press(tabKey(page));
    await expect(button).toBeFocused();
    await expect.poll(() => button.locator(`:scope > ${child}`).evaluate((el) => getComputedStyle(el).transform))
      .toBe("matrix(1.25, 0, 0, 1.25, 0, 0)");
    expect(await button.boundingBox()).toEqual(boxBefore);
    await button.blur();
  }

  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const { button, child } of iconCases) {
    await button.hover();
    await expect.poll(() => button.locator(`:scope > ${child}`).evaluate((el) => getComputedStyle(el).transform))
      .toBe("none");
  }

  await page.emulateMedia({ reducedMotion: "no-preference" });
  await project.locator("button.emph-row").click();
  await addSection(page, "One");
  await addSection(page, "Two");

  const listOpenBeside = page.getByRole("button", { name: "Open Two beside" });
  const listBoxBefore = await listOpenBeside.boundingBox();
  await listOpenBeside.hover();
  await expect.poll(() => listOpenBeside.locator(":scope > svg").evaluate((el) => getComputedStyle(el).transform))
    .toBe("matrix(1.25, 0, 0, 1.25, 0, 0)");
  expect(await listOpenBeside.boundingBox()).toEqual(listBoxBefore);
});
