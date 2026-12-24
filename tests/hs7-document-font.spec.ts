import { test, expect, type Page } from "@playwright/test";

async function create(page: Page, title: string, template: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
}

const family = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily);

test("a Chicago (serif) project is unaffected by the interface font", async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.interfaceFont", '"Avenir Next", -apple-system, sans-serif');
  });
  await page.goto("/");
  await create(page, "Serif stays", "Chicago");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Body text.");
  expect(await family(page, ".writing-surface p")).toMatch(/Times New Roman/);
});
