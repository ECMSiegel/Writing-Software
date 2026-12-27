import { expect, type Page } from "@playwright/test";
import { create, setPageView } from "../pages-helpers";

/** A project in Page view with Floating on and one line written, which the citation card opens on. */
export async function setUp(page: Page, title: string) {
  await page.addInitScript(() => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true }));
  });
  await page.goto("/");
  await create(page, title);
  await setPageView(page, true);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
}

export async function openCard(page: Page, title: string, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await setUp(page, title);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const card = page.locator(".citation-card");
  await expect(card).toBeVisible();
  return card;
}

export async function toPreview(page: Page) {
  const card = page.locator(".citation-card");
  await card.getByRole("button", { name: "Enter manually" }).click();
  await card.getByLabel("Authors", { exact: true }).fill("Ada Okafor");
  await card.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await card.getByLabel("Year", { exact: true }).fill("2019");
  await card.getByLabel("ISBN", { exact: true }).fill("9780000000002");
}
