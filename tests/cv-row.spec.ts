// C10: the Comments row turns comment view on and off and shows how many comments are open.
import { expect, test, type Page } from "@playwright/test";
import { addSource } from "./helpers/addSource";
import { seedComments } from "./helpers/commentFixtures";
import { seedSections } from "./helpers/sectionScroll";
import { colourOf } from "./pages-helpers";

const group = (page: Page) => page.locator('.sidebar-bottom-groups .sidebar-group[data-group="comments"]');
const row = (page: Page) => group(page).locator(".group-title");
const count = (page: Page) => group(page).locator(".row-value");
const writer = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
/** A token's colour as this row resolves it. */
const colour = (page: Page, token: string) => colourOf(group(page), token);

test("the row counts the open comments, those of deleted sections included", async ({ page }) => {
  await seedComments(page);
  // Attached, lost, on the section, ambiguous and two of deleted sections. The ticked one is not open.
  await expect(count(page)).toHaveText("6");
  await expect(row(page)).toHaveText("Comments");
  await expect(count(page)).toHaveCSS("color", await colour(page, "--muted"));
  await expect(count(page)).toHaveCSS("font-weight", "400");
  await expect(count(page)).toHaveCSS("font-variant-numeric", "tabular-nums");
  await expect(count(page)).toHaveCSS("font-size", await row(page).evaluate((el) => getComputedStyle(el).fontSize));
});

for (const palette of ["plain", "color"] as const)
  test(`a click turns comment view on and off in the accent, with no page and no list (${palette})`, async ({ page }) => {
    await page.setViewportSize({ width: 1600, height: 900 }); // room for the sidebar beside the cards
    await page.addInitScript((p) => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ palette: p })), palette);
    await seedComments(page);
    const accent = await colour(page, "--accent");
    const rest = await row(page).evaluate((el) => getComputedStyle(el).color);
    await expect(row(page)).toHaveAttribute("aria-pressed", "false");

    await row(page).click();
    await expect(row(page)).toHaveAttribute("aria-pressed", "true");
    await expect(writer(page)).toBeVisible();
    await expect(group(page).locator(".entry-list, .group-add")).toHaveCount(0);
    // Under the pointer: still the accent, with the shared faux bold on the label and not on the count.
    await expect(row(page)).toHaveCSS("color", accent);
    await expect(row(page).locator("svg")).toHaveCSS("color", accent);
    await expect(row(page)).not.toHaveCSS("text-shadow", "none");
    await expect(count(page)).toHaveCSS("text-shadow", "none");
    await expect(count(page)).toHaveCSS("color", await colour(page, "--muted"));

    await row(page).click();
    await expect(row(page)).toHaveAttribute("aria-pressed", "false");
    await page.mouse.move(600, 300);
    await expect(row(page)).toHaveCSS("color", rest);
    // The number is part of the row.
    await count(page).click();
    await expect(row(page)).toHaveAttribute("aria-pressed", "true");
  });

test("on Bibliography or History a click goes back to the manuscript with the view on", async ({ page }) => {
  await page.setViewportSize({ width: 2200, height: 900 }); // the sidebar stays beside the Research panel and the cards
  await seedComments(page);
  await addSource(page);
  const bibliography = page.locator(".sidebar-groups .entry-main").filter({ hasText: /^Bibliography$/ });
  const history = page.locator('.sidebar-bottom-groups [data-group="history"] .group-title');
  await page.locator('.sidebar-groups [data-group="research"] .group-title').click();
  // Research is a panel beside the text, so the manuscript is shown: the click only switches.
  await row(page).click();
  await expect(row(page)).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".research-panel")).toBeVisible();
  for (const [name, open] of [["Bibliography", bibliography], ["History", history]] as const) {
    await open.click();
    if (name === "Bibliography") await expect(writer(page)).toHaveCount(0);
    else await expect(history).toHaveClass(/selected/);
    await row(page).click(); // the view is on already: it stays on
    await expect(writer(page), name).toBeVisible();
    await expect(history).not.toHaveClass(/selected/);
    await expect(row(page), name).toHaveAttribute("aria-pressed", "true");
  }
});

test("on Contents a click goes back to the manuscript with the view on", async ({ page }) => {
  await seedSections(page, { count: 1, blocks: () => [
    { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: "A heading" }] },
    { type: "paragraph", content: [{ type: "text", text: "Words." }] },
  ] });
  await page.locator(".sidebar").getByRole("button", { name: "Contents", exact: true }).click();
  await expect(writer(page)).toHaveCount(0);
  await row(page).click();
  await expect(writer(page)).toBeVisible();
  await expect(row(page)).toHaveAttribute("aria-pressed", "true");
});

for (const panel of ["open", "closed"] as const)
  test(`with a saved version on screen a click goes back to the manuscript with the comments beside it (History ${panel})`, async ({ page }) => {
    await page.setViewportSize({ width: 2560, height: 900 });
    await seedComments(page);
    await page.keyboard.press("Alt+Meta+s");
    const name = page.getByRole("dialog").getByRole("textbox");
    await name.fill("One");
    await name.press("Enter");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.locator('.sidebar-bottom-groups [data-group="history"] .group-title').click();
    const version = page.locator(".version-item").first();
    await expect(version).toBeVisible();
    // A section is chosen with the panel still open, then a version from it.
    await page.locator('.sidebar [data-group="manuscript"] .entry-main').first().click();
    await version.click();
    await expect(page.locator(".version-pages")).toBeVisible();
    if (panel === "closed") {
      await page.locator(".versions").getByRole("button", { name: /^Close/ }).click();
      await expect(page.locator(".versions")).toHaveCount(0);
      await expect(page.locator(".version-pages")).toBeVisible();
    }
    // The command (its key) and the row, with the view off and with it on.
    for (const press of [() => row(page).click(), () => page.keyboard.press("Alt+Shift+Meta+m")]) {
      await press();
      await expect(page.locator(".version-pages")).toHaveCount(0);
      await expect(writer(page)).toBeVisible();
      await expect(row(page)).toHaveAttribute("aria-pressed", "true");
      await expect(page.locator(".comment-layer > article").first()).toBeVisible();
      if (panel === "closed") return; // the panel that opens a version is gone
      await version.click();
      await expect(page.locator(".version-pages")).toBeVisible();
    }
  });
