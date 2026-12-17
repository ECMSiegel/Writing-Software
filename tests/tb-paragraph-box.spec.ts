import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

test.use({ viewport: { width: 2560, height: 1415 } });

async function tabFromEditor(page: Page, box: Locator) {
  await page.keyboard.press("Meta+Alt+t");
  await expect(page.locator(".format-bar")).toContainText("Normal text");
  // KB-21: the bar is one Tab stop; the arrow keys move along it.
  for (let step = 0; step < 12; step++) {
    if (await box.evaluate(el => document.activeElement === el)) break;
    await page.keyboard.press("ArrowRight");
  }
  await expect(box).toBeFocused();
}

test("Down and Escape leave a normal paragraph intact and the box follows a heading", async ({ page }) => {
  await create(page, "Paragraphs");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const box = page.getByRole("button", { name: "Paragraph style", exact: true });
  await editor.fill("Daybreak");
  await editor.press("End");
  await expect(box).toHaveText("Normal text");
  const before = await editor.innerHTML();
  await tabFromEditor(page, box);
  await page.keyboard.press("ArrowDown");
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("Escape");
  await expect(box).toHaveAttribute("aria-expanded", "false");
  await expect(box).toHaveText("Normal text");
  expect(await editor.innerHTML()).toBe(before);
  await box.click();
  await page.getByRole("option", { name: /^Heading 1/ }).click();
  await expect(editor.locator("h1")).toHaveText("Daybreak");
  await editor.locator("h1").click();
  await expect(box).toHaveText("Heading 1");
});

test("Screenplay follows both Tabs, cancels a highlighted style and applies a chosen one", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Screenplay", exact: true }).click();
  await page.getByLabel("Project title").fill("Dawn");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const line = editor.locator("p").first();
  const normal = page.getByRole("button", { name: "Paragraph style", exact: true });
  const box = page.getByRole("button", { name: "Screenplay paragraph style" });
  await line.click();
  const text = await editor.innerText();
  const styles = ["scene", "action", "character", "dialogue", "parenthetical"];
  for (let i = 0; i < 2; i++) {
    const previous = await line.getAttribute("data-paragraph-style");
    const next = styles[(styles.indexOf(previous ?? "") + 1) % styles.length];
    await page.keyboard.press("Tab");
    await expect(line).toHaveAttribute("data-paragraph-style", next);
    await expect(box).toHaveText(next[0].toUpperCase() + next.slice(1));
    await expect(normal).toHaveText("Normal text");
  }
  const label = await box.innerText();
  const style = await line.getAttribute("data-paragraph-style");
  await tabFromEditor(page, box);
  await page.keyboard.press("Enter");
  await expect(box).toHaveAttribute("aria-expanded", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Escape");
  await expect(box).toHaveAttribute("aria-expanded", "false");
  await expect(box).toHaveText(label);
  expect(await line.getAttribute("data-paragraph-style")).toBe(style);
  expect(await editor.innerText()).toBe(text);
  await box.click();
  await page.getByRole("option", { name: "Dialogue", exact: true }).click();
  await expect(line).toHaveAttribute("data-paragraph-style", "dialogue");
  await expect(box).toHaveText("Dialogue");
  await expect(normal).toHaveText("Normal text");
  expect(await editor.innerText()).toBe(text);
});
