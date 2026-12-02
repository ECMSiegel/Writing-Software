import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY19: the Smart quotes and dashes switch (typing.smart, default on). Typed text only:
// text already in a document is never rewritten by the switch.
test.use({ viewport: { width: 1440, height: 900 } });

async function typeLine(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toBeVisible();
  await editor.click();
  await page.keyboard.type(text);
  return editor.innerText();
}

test("switch off: typed quotes and dashes stay straight", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ "typing.smart": false }));
  });
  await page.goto("/");
  await create(page, "Typing switch off");
  const text = await typeLine(page, '"a" -- b');
  expect(text).toContain('"a" -- b');
  expect(text).not.toMatch(/[“”—]/);
});

test("switch on (default): typed quotes and dashes become smart", async ({ page }) => {
  await page.goto("/");
  await create(page, "Typing switch on");
  const text = await typeLine(page, '"a" -- b');
  expect(text).toContain("“a” — b");
});
