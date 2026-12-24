// L6: "Open beside" says which pane it will replace, that Research steps aside, or that there is no room.
import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { create, setPageView } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { inside } from "./look-surfaces/types";

const ASIDE = "Research steps aside and comes back when there is room";
const NO_ROOM = "A third pane needs at least 420 px for each pane.";

const panel = (page: Page) => page.locator(".research-panel");
const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
const paneTitles = (page: Page) => page.locator(".split-pane-title");
const pane = (page: Page, side: string) => page.locator(`.split-pane[data-side="${side}"]`);
const source = (page: Page) => panel(page).locator(".source-item").filter({ hasText: "Atlas of Tides" });
const sourceButton = (page: Page) => source(page).getByRole("button", { name: "Open beside" });
const sourceHint = (page: Page) => source(page).locator(".source-pdf-field .quiet-note");
const loose = (page: Page) => panel(page).locator(".pdf-item").filter({ hasText: "loose.pdf" });
const pdfFile = async (name: string) => ({ name, mimeType: "application/pdf", buffer: Buffer.from(await textPdf([[name]])) });

/** A project with sections Alpha, Beta, Gamma and Delta, Alpha open. */
async function start(page: Page, width: number, height: number) {
  await page.setViewportSize({ width, height });
  await create(page, "Open beside hint");
  await setPageView(page, false);
  for (const title of ["Alpha", "Beta", "Gamma", "Delta"]) {
    await showTuckedSidebar(page);
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(title);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await showTuckedSidebar(page);
  await row(page, "Alpha").click();
}

async function beside(page: Page, title: string, panes: number) {
  await showTuckedSidebar(page);
  await row(page, title).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(panes);
}

/** Research open, with one source that has atlas.pdf. */
async function research(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panel(page)).toBeVisible();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Atlas of Tides");
  await source(page).locator('.source-pdf-field input[type="file"]').setInputFiles(await pdfFile("atlas.pdf"));
  await source(page).locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await expect(sourceButton(page)).toBeVisible();
}

/** The sidebar row's right-click menu item whose name begins "Open beside". */
async function menuItem(page: Page, title: string) {
  await showTuckedSidebar(page);
  await row(page, title).click({ button: "right" });
  return page.getByRole("menu").getByRole("menuitem", { name: /^Open beside/ });
}

test("one pane: no line under Open beside, and the menu row says only Open beside", async ({ page }) => {
  await start(page, 2560, 1200);
  await research(page);
  await expect(sourceButton(page)).toBeVisible();
  await expect(sourceHint(page)).toHaveCount(0);
  await expect(sourceButton(page)).not.toHaveAttribute("aria-describedby");
  await expect(await menuItem(page, "atlas.pdf")).toHaveText("Open beside");
});

test("three panes: the line and the menu row name the pane that the click then replaces", async ({ page }) => {
  await start(page, 2560, 1200);
  await beside(page, "Beta", 2);
  await beside(page, "Gamma", 3);
  await research(page);
  await panel(page).locator('input[type="file"][aria-label="PDF file"]').setInputFiles(await pdfFile("loose.pdf"));
  await expect(loose(page)).toBeVisible();

  // The right pane has the focus, so a PDF would take the middle one.
  await expect(sourceHint(page)).toHaveText("Replaces Beta in the middle");
  await pane(page, "left").locator(".ProseMirror").click();
  await expect(sourceHint(page)).toHaveText("Replaces Gamma on the right");
  await expect(sourceButton(page)).toHaveAccessibleDescription("Replaces Gamma on the right");
  await expect(loose(page).locator(".quiet-note")).toHaveText("Replaces Gamma on the right");
  await expect(loose(page).getByRole("button", { name: "Open beside" })).toHaveAccessibleDescription("Replaces Gamma on the right");

  await expect(await menuItem(page, "atlas.pdf")).toHaveText("Open beside -- replaces Gamma");
  await page.keyboard.press("Escape");
  // A section takes the focused pane instead.
  await expect(await menuItem(page, "Delta")).toHaveText("Open beside -- replaces Alpha");
  await page.keyboard.press("Escape");
  await expect(await menuItem(page, "Beta")).toHaveText("Open beside");
  await page.keyboard.press("Escape");

  await sourceButton(page).click();
  await expect(paneTitles(page)).toHaveText(["Alpha", "Beta", "atlas.pdf"]);
  // Already shown: nothing to replace. The other PDF would take its pane.
  await expect(sourceHint(page)).toHaveCount(0);
  await expect(loose(page).locator(".quiet-note")).toHaveText("Replaces atlas.pdf on the right");
  await expect(await menuItem(page, "loose.pdf")).toHaveText("Open beside -- replaces atlas.pdf");
  await page.getByRole("menu").getByRole("menuitem", { name: /^Open beside/ }).click();
  await expect(paneTitles(page)).toHaveText(["Alpha", "Beta", "loose.pdf"]);
});

test("two panes where a third does not fit beside Research: it says so, and Research comes back", async ({ page }) => {
  await start(page, 1600, 1000);
  await beside(page, "Beta", 2);
  await research(page);
  const lookup = panel(page).getByLabel("DOI, ISBN, or web address");
  await lookup.fill("10.1000/half-typed");
  await expect(sourceHint(page)).toHaveText(ASIDE);
  await expect(await menuItem(page, "atlas.pdf")).toHaveText("Open beside");
  await page.keyboard.press("Escape");
  // The window alone changes what the click would do, and the line follows it.
  await page.setViewportSize({ width: 2560, height: 1000 });
  await expect(sourceHint(page)).toHaveCount(0);
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect(sourceHint(page)).toHaveText(ASIDE);

  await sourceButton(page).click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(panel(page)).toBeHidden();
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(panel(page)).toBeVisible();
  await expect(panel(page).getByRole("button", { name: "Sources", exact: true })).toHaveAttribute("aria-pressed", "true");
  await expect(lookup).toHaveValue("10.1000/half-typed");
});

test("no room for a third pane at all: the line is the sentence the notice then says", async ({ page }) => {
  await start(page, 1100, 800);
  await beside(page, "Beta", 2);
  await research(page);
  await expect(sourceHint(page)).toHaveText(NO_ROOM);
  await sourceButton(page).click();
  await expect(page.getByRole("status").filter({ hasText: NO_ROOM })).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(2);
});

test("a section opened beside from the sidebar leaves the request for Research alone", async ({ page }) => {
  await start(page, 1600, 1000);
  await beside(page, "Beta", 2);
  await research(page);
  await (await menuItem(page, "Gamma")).click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(panel(page)).toBeHidden();
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(panel(page)).toBeVisible();
  await expect(sourceButton(page)).toBeVisible();
});

test("a long file name with no break in it stays inside the narrowest panel", async ({ page }) => {
  const name = "Hydrographic_survey_of_the_northern_coasts_1867.pdf";
  await page.addInitScript(() => localStorage.setItem("personal-word.asidePanelWidth", "260"));
  await start(page, 1600, 1000);
  await research(page);
  await panel(page).locator('input[type="file"][aria-label="PDF file"]').setInputFiles(await pdfFile(name));
  await panel(page).locator(".pdf-item").getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(sourceHint(page)).toHaveText(`Replaces ${name} on the right`);
  expect(await inside(page, [".research-panel .source-pdf-field .quiet-note"])).toEqual([]);
});
