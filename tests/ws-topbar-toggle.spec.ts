import { test, expect } from "@playwright/test";

test.setTimeout(120_000);

test("Toggle sidebar button reveals only on topbar hover or focus-within", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Topbar toggle");
  await page.getByRole("button", { name: "Save", exact: true }).click();

  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await expect(editor).toBeVisible();
  const editorBox = (await editor.boundingBox())!;
  const pageX = editorBox.x + editorBox.width / 2;
  const pageY = editorBox.y + editorBox.height / 2;

  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  const topbar = page.locator(".topbar");
  const topbarBox = (await topbar.boundingBox())!;
  const exportBtn = page.getByRole("button", { name: "Export", exact: true });

  // 1. Pointer on the page and no focus in the top bar -> opacity 0.
  await editor.click();
  await page.mouse.move(pageX, pageY);
  await expect(toggle).toHaveCSS("opacity", "0");

  // 2. Pointer over the top bar -> opacity 1.
  await page.mouse.move(topbarBox.x + topbarBox.width / 2, topbarBox.y + topbarBox.height / 2);
  await expect(toggle).toHaveCSS("opacity", "1");

  // 3. Keyboard focus on Export (pointer back on page) -> opacity 1.
  await page.mouse.move(pageX, pageY);
  await expect(toggle).toHaveCSS("opacity", "0");
  await exportBtn.focus();
  await expect(toggle).toHaveCSS("opacity", "1");

  // 4. Export popover open after a click (pointer over Export) -> opacity 1.
  await exportBtn.click();
  await expect(exportBtn).toHaveAttribute("aria-expanded", "true");
  await expect(toggle).toHaveCSS("opacity", "1");
  // MAC-1: the popover takes the focus one frame after it opens (its keys, Escape too, are handled inside it).
  await expect(page.getByRole("menu", { name: "Export" }).getByRole("menuitem").first()).toBeFocused();

  // 5. After Escape and moving the pointer to the page -> opacity 0.
  await page.keyboard.press("Escape");
  await expect(exportBtn).toHaveAttribute("aria-expanded", "false");
  await editor.click();
  await page.mouse.move(pageX, pageY);
  await expect(toggle).toHaveCSS("opacity", "0");
});
