import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY19: typed quotes and dashes always become smart (the old switch, typing.smart, was removed in FP16).
// Text already in a document is never rewritten.
test.use({ viewport: { width: 1440, height: 900 } });

async function typeLine(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.type(text);
  return editor.innerText();
}

test("typed quotes and dashes become smart", async ({ page }) => {
  await page.goto("/");
  await create(page, "Typing switch on");
  const text = await typeLine(page, '"a" -- b');
  expect(text).toContain("“a” — b");
});
