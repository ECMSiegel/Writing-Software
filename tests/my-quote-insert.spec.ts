import { expect, test } from "@playwright/test";

test("a long quote inserted with the caret at the end of a block quotation goes after it, one undo removes it", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Quote after quote");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await page.keyboard.type("> A quoted line");
  await expect(editor.locator("blockquote")).toHaveCount(1);

  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Authors", { exact: true }).fill("Avery Example");
  await page.getByLabel("Title", { exact: true }).fill("Quoted Work");
  await page.getByRole("button", { name: "Capture quote" }).click();
  await page.getByRole("button", { name: "Source", exact: true }).click();
  await page.getByRole("option", { name: /Avery Example -- Quoted Work/ }).click();
  await page.getByLabel("Quotation").fill(Array.from({ length: 101 }, (_, i) => `Long${i}`).join(" "));
  await page.getByRole("button", { name: "Save and insert" }).click();

  await expect(editor.locator("blockquote")).toHaveCount(2);
  await expect(editor.locator("blockquote blockquote")).toHaveCount(0);
  await expect(editor.locator("blockquote").first()).toHaveText("A quoted line");
  await expect(editor.locator("blockquote").first().locator("[data-footnote-id]")).toHaveCount(0);
  await expect(editor.locator("blockquote").last()).toContainText("Long100");
  await expect(editor.locator("blockquote").last().locator("[data-footnote-id]")).toHaveCount(1);

  await editor.focus();
  await page.keyboard.press(process.platform === "darwin" ? "Meta+z" : "Control+z");
  await expect(editor.locator("blockquote")).toHaveCount(1);
  await expect(editor.locator("[data-footnote-id]")).toHaveCount(0);
});
