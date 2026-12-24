import { test, expect } from "@playwright/test";
import { openSettings } from "./helpers/settings";
import { goToPassage } from "./helpers/commentView";

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Acceptance");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".ProseMirror").first()).toBeVisible();
});

test("paragraphs follow the first strong letter", async ({ page }) => {
  const editor = page.locator(".ProseMirror").first();
  await editor.fill("שלום\nمرحبا\nHello שלום");
  await expect(editor.locator("p").first()).toHaveCSS("direction", "rtl");
  await expect(editor.locator("p").nth(1)).toHaveCSS("direction", "rtl");
  await expect(editor.locator("p").nth(2)).toHaveCSS("direction", "ltr");
});

test("colour controls match Look", async ({ page }) => {
  await page.setViewportSize({ width: 862, height: 682 });
  const dialog = await openSettings(page, "Appearance");
  for (const name of ["Caret colour", "Selection colour"]) {
    await expect(
      dialog
        .locator(".settings-field")
        .filter({ hasText: name })
        .locator(".dropdown-button"),
    ).toHaveCSS("width", "300px");
  }
});

for (const scheme of ["light", "dark"] as const) {
  test(`passage remains selected after pagination in ${scheme}`, async ({
    page,
  }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1240, height: 840 });
    const editor = page.locator(".writing-surface").first();
    await editor.evaluate((el: any) => {
      el.editor
        .chain()
        .setMeta("addToHistory", false)
        .setContent(
          "<p>Another paragraph on the page.</p>".repeat(155) +
            "<p>Before the table</p><table><tbody><tr><td><p>Cell passage</p></td></tr></tbody></table><p>End</p>",
        )
        .run();
    });
    for (const word of ["Cell passage", "Before the table"]) {
      await editor.evaluate((el: any, target) => {
        const e = el.editor;
        e.state.doc.descendants((node: any, pos: number) => {
          if (node.text === target)
            e.chain()
              .focus()
              .setTextSelection({ from: pos, to: pos + target.length })
              .run();
        });
      }, word);
      await page.getByRole("button", { name: "Comment on selection" }).click();
      await page.getByLabel("Comment", { exact: true }).fill("Check " + word);
      await page.getByRole("button", { name: "Save", exact: true }).click();
    }
    await editor.evaluate((el: any) => el.editor.commands.focus("end"));
    await expect(editor).toBeFocused();
    await page.keyboard.type("x");
    await expect(editor).toContainText("Endx");
    await page.locator('button[aria-label="Undo"]:visible').first().click();
    for (const word of ["Cell passage", "Before the table"]) {
      await goToPassage(page, "Check " + word);
      await expect
        .poll(() => page.evaluate(() => window.getSelection()?.toString()))
        .toBe(word);
      await expect(
        editor.getByText(word, { exact: true }).last(),
      ).toBeInViewport();
      await expect
        .poll(() =>
          editor.evaluate((el) => {
            const bounds = el
              .closest(".writer-scroll")!
              .getBoundingClientRect();
            const line = window
              .getSelection()!
              .getRangeAt(0)
              .getBoundingClientRect();
            return Math.abs(line.top - (bounds.top + bounds.height / 2));
          }),
        )
        .toBeLessThan(80);
      await page.screenshot({ path: info.outputPath(word + ".png") });
    }
  });
}
