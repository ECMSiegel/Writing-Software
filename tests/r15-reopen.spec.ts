import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// L1: reopening Research brings back the tab, the place and half-written notes.

test.use({ viewport: { width: 1440, height: 900 } });

const heading = (page: Page) => page.locator('.group-title[data-row-id="research"]');
const panel = (page: Page) => page.locator(".research-panel");
const shell = (page: Page) => page.locator(".research-aside");
const pressed = (page: Page) => page.locator('.research-tabs button[aria-pressed="true"]');
const tab = (page: Page, name: string) => page.locator(`.research-tabs button[data-label="${name}"]`);
const close = (page: Page) => page.getByRole("button", { name: "Close research" });
const body = (page: Page) => page.locator(".research-body");
const top = (page: Page) => body(page).evaluate((el) => el.scrollTop);
const scrollTo = async (page: Page, y: number) => {
  await body(page).evaluate((el, to) => { el.scrollTop = to; }, y);
  expect(await top(page)).toBe(y);
};
const sidebarRow = (page: Page, text: string) => page.locator('.sidebar [data-group="research"] .entry-main').filter({ hasText: text });
const lastNote = (page: Page) => panel(page).getByRole("textbox", { name: "Note", exact: true }).last();

async function open(page: Page) {
  await heading(page).click();
  await expect(panel(page)).toBeVisible();
}

async function closeFully(page: Page) {
  await close(page).click();
  await expect(shell(page)).toHaveCount(0);
}

async function addSource(page: Page, title: string) {
  await page.getByRole("button", { name: "Enter manually", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
}

/** The Notes tab with enough notes to scroll, the last one half typed, scrolled to 150. */
async function halfTyped(page: Page) {
  await tab(page, "Notes").click();
  for (let i = 0; i < 8; ++i) await page.getByRole("button", { name: "Add note", exact: true }).click();
  await lastNote(page).pressSequentially("Half typed thought");
  await scrollTo(page, 150);
}

async function expectBack(page: Page) {
  await expect(pressed(page)).toHaveText("Notes");
  await expect(lastNote(page)).toHaveValue("Half typed thought");
  await expect.poll(() => top(page)).toBe(150);
}

test("Notes, the half-typed note and the place come back; a source row then shows Sources", async ({ page }) => {
  await create(page, "Reopen notes");
  await open(page);
  await addSource(page, "River ledger");
  await halfTyped(page);
  await closeFully(page);
  await open(page);
  await expectBack(page);

  await closeFully(page);
  await sidebarRow(page, "River ledger").click();
  await expect(pressed(page)).toHaveText("Sources");
  await expect(page.getByLabel("Title", { exact: true })).toHaveValue("River ledger");
});

test("they come back when Research is opened again while it is still fading out", async ({ page }) => {
  await create(page, "Reopen mid fade");
  await open(page);
  await halfTyped(page);
  // Hold the leave at its start, so the next click certainly falls inside it.
  await page.evaluate(() => {
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const a = animate.apply(this, args);
      if (this.matches(".research-aside") && a.effect?.getTiming().duration === 120) a.pause();
      return a;
    };
  });
  await close(page).click();
  await expect(shell(page)).toHaveAttribute("inert", "");
  await heading(page).click();
  await expect(shell(page)).not.toHaveAttribute("inert", "");
  await expectBack(page);
});

test("they come back under Reduce Motion, where the panel goes at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await create(page, "Reopen still");
  await open(page);
  await halfTyped(page);
  await closeFully(page);
  await open(page);
  await expectBack(page);
});

test("closing again before the place is back does not forget it", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await create(page, "Reopen twice");
  await open(page);
  await halfTyped(page);
  await closeFully(page);
  // Open and close inside one task: no frame can run between, so the place has not been put back.
  await page.evaluate(async () => {
    document.querySelector<HTMLElement>('.group-title[data-row-id="research"]')!.click();
    await Promise.resolve();
    document.querySelector<HTMLElement>('[aria-label="Close research"]')!.click();
  });
  await expect(shell(page)).toHaveCount(0);
  await open(page);
  await expectBack(page);
});

test("a tab chosen in the panel wins over the tab the sidebar once asked for", async ({ page }) => {
  await create(page, "Reopen chosen");
  await open(page);
  await tab(page, "Notes").click();
  await page.getByRole("button", { name: "Add note", exact: true }).click();
  await lastNote(page).pressSequentially("Dust");
  await closeFully(page);
  await sidebarRow(page, "Dust").click();
  await expect(pressed(page)).toHaveText("Notes");
  await tab(page, "Sources").click();
  await closeFully(page);
  await open(page);
  await expect(pressed(page)).toHaveText("Sources");
  // And the sidebar still wins over what is remembered, after a restore too.
  await sidebarRow(page, "Dust").click();
  await expect(pressed(page)).toHaveText("Notes");
});

test("a footnote once jumped to does not take the panel back to it", async ({ page }) => {
  await create(page, "Reopen footnote");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await editor.pressSequentially("Evidence here.");
  await open(page);
  await addSource(page, "River ledger");
  await panel(page).getByRole("button", { name: "Cite here", exact: true }).click();
  await closeFully(page);
  await editor.locator("[data-footnote-id]").click();
  await expect(panel(page)).toBeVisible();
  await tab(page, "Notes").click();
  await closeFully(page);
  await open(page);
  await expect(pressed(page)).toHaveText("Notes");
});

test("From this folder keeps its place, though its list is read after the panel is drawn", async ({ page }) => {
  await create(page, "Sibling");
  await open(page);
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json", mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(Array.from({ length: 30 }, (_, i) => ({ id: `s${i}`, type: "book", title: `Source number ${i + 1}` })))),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator(".source-item")).toHaveCount(30);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Reader");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await open(page);
  await tab(page, "From this folder").click();
  await expect(panel(page).locator(".source-list li")).toHaveCount(30);
  await scrollTo(page, 300);
  await closeFully(page);
  // As in the app, where reading the other projects takes a while: hold the next read of the folder.
  await page.evaluate(() => {
    const all = Promise.all.bind(Promise);
    Promise.all = ((items: any[]) => {
      if (items.length !== 2) return all(items);
      Promise.all = all as typeof Promise.all;
      return new Promise((done) => setTimeout(done, 200)).then(() => all(items));
    }) as typeof Promise.all;
  });
  await open(page);
  await expect(panel(page).getByText("Loading sources…")).toBeVisible();
  await expect(panel(page).locator(".source-list li")).toHaveCount(30);
  await expect.poll(() => top(page)).toBe(300);
});
