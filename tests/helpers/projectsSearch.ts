import { expect, type Page } from "@playwright/test";

export async function addText(page: Page, text: string) {
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
}

export async function addProject(page: Page, title: string, text: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  if (text) await addText(page, text);
  else await page.getByRole("button", { name: "Projects", exact: true }).click();
}

export async function search(page: Page, word: string) {
  const button = page.getByRole("button", { name: "Search projects", exact: true });
  if ((await button.getAttribute("aria-expanded")) !== "true") await button.click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill(word);
  await expect(page.getByText("Searching…")).toHaveCount(0);
}
