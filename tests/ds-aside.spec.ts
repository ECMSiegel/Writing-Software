import { expect, test, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { openDocumentSetup, runFromPalette, setupButton, setupPanel } from "./helpers/documentSetup";
import { create } from "./pages-helpers";

// F5: Document setup takes the side panel's place and gives it back as it was left.

test.use({ viewport: { width: 2560, height: 1440 } });

const heading = (page: Page, name: string) => page.locator(".sidebar .group-title").filter({ hasText: new RegExp(`^${name}$`) });
const research = (page: Page) => page.locator(".research-aside:not(.fragment-aside):not([aria-label='Document setup'])");
const library = (page: Page) => page.locator(".fragment-aside");
const tab = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Research sections" }).getByRole("button", { name, exact: true });
const closeSetup = async (page: Page) => {
  await page.getByRole("button", { name: "Close Document setup" }).click();
  await expect(setupPanel(page)).toHaveCount(0);
};
const pageLeft = async (page: Page) => (await page.locator(".editor-paper").first().boundingBox())!.x;
/** The place of the panel drawn now, once nothing is moving it. */
async function box(page: Page, selector = ".research-aside:visible") {
  const panel = page.locator(selector);
  await expect.poll(() => panel.evaluate((el) => el.getAnimations({ subtree: true }).length)).toBe(0);
  return (await panel.boundingBox())!;
}

async function openResearch(page: Page) {
  await heading(page, "Research").click();
  await expect(research(page)).toBeVisible();
}

/** Writes `change` into the stored project (run in the page) and opens it again. */
async function seed(page: Page, what: "notes" | "fragments" | "section") {
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.evaluate((kind) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const words = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    if (kind === "notes") p.research = { sources: [], footnotes: [], notes: Array.from({ length: 16 }, (_, i) => ({ id: crypto.randomUUID(), kind: "personal", text: `Kept note ${i + 1}` })) };
    if (kind === "fragments")
      for (let i = 0; i < 40; i++)
        p.entries.push({ id: crypto.randomUUID(), kind: "fragment", title: `Fragment ${i + 1}`, text: "Kept words.", content: words("Kept words."), updatedAt: new Date().toISOString() });
    if (kind === "section") {
      const id = crypto.randomUUID();
      p.entries.push({ ...p.entries[0], id, title: "Second part", text: "More.", content: words("More.") });
      p.order.push(id);
    }
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.lastProject", p.id);
  }, what);
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true }).first()).toBeVisible();
}

test("setup takes Research's place and gives back the tab, the words and the scroll", async ({ page }) => {
  await create(page, "Aside notes");
  await seed(page, "notes");
  await openResearch(page);
  await tab(page, "Notes").click();
  await page.locator(".research-panel").getByRole("button", { name: "Add note", exact: true }).click();
  const note = page.locator(".research-panel .note-item textarea").last();
  await expect(note).toBeFocused();
  await page.keyboard.type("Half a no");
  const body = page.locator(".research-body");
  const scrolled = await body.evaluate((el) => el.scrollTop);
  expect(scrolled, "the panel is scrolled down").toBeGreaterThan(100);
  await note.evaluate((el) => { el.dataset.kept = "yes"; });
  const before = await box(page);
  const left = await pageLeft(page);

  await openDocumentSetup(page);
  await expect(page.locator(".research-panel")).toBeHidden();
  const setup = await box(page);
  expect(setup.x).toBeCloseTo(before.x, 0);
  expect(setup.width).toBeCloseTo(before.width, 0);
  expect(Math.abs((await pageLeft(page)) - left), "the page stays").toBeLessThanOrEqual(1);

  await closeSetup(page);
  await expect(page.locator(".research-panel")).toBeVisible();
  await expect(tab(page, "Notes")).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator(".research-panel textarea[data-kept]"), "the same box, not a new one").toHaveValue("Half a no");
  expect(await body.evaluate((el) => el.scrollTop)).toBe(scrolled);
});

test("words typed in the lookup box and not sent are still there", async ({ page }) => {
  await create(page, "Aside lookup");
  await openResearch(page);
  const lookup = page.getByRole("textbox", { name: "DOI, ISBN, or web address" });
  await lookup.fill("10.1234/half");
  await openDocumentSetup(page);
  await expect(lookup).toBeHidden();
  await closeSetup(page);
  await expect(lookup).toHaveValue("10.1234/half");
});

test("a source with a PDF, open in Research, is as it was", async ({ page }) => {
  await create(page, "Aside source");
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A source with a PDF");
  await page.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "kept.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Kept page."]])),
  });
  await page.locator("details.source-more summary").click();
  const open = page.getByRole("button", { name: "Open beside" }).first();
  await expect(open).toBeVisible();
  await open.evaluate((el) => { el.dataset.kept = "yes"; });
  await openDocumentSetup(page);
  await expect(page.locator(".research-panel")).toBeHidden();
  await closeSetup(page);
  await expect(page.locator(".research-panel button[data-kept]")).toBeVisible();
});

test("setup over Fragments gives back the same list at the same place", async ({ page }) => {
  await create(page, "Aside fragments");
  await seed(page, "fragments");
  await heading(page, "Fragments").click();
  await expect(library(page)).toBeVisible();
  await library(page).evaluate((el) => { el.scrollTop = 300; el.dataset.kept = "yes"; });
  expect(await library(page).evaluate((el) => el.scrollTop)).toBe(300);
  const left = await pageLeft(page);
  await openDocumentSetup(page);
  await expect(library(page)).toBeHidden();
  expect(Math.abs((await pageLeft(page)) - left)).toBeLessThanOrEqual(1);
  await closeSetup(page);
  await expect(page.locator(".fragment-aside[data-kept]")).toBeVisible();
  expect(await library(page).evaluate((el) => el.scrollTop)).toBe(300);
});

test("the panel's divider resizes setup, and Research comes back at that width", async ({ page }) => {
  await create(page, "Aside width");
  await openResearch(page);
  const was = (await box(page)).width;
  await openDocumentSetup(page);
  const divider = page.getByRole("separator", { name: "Resize side panel" });
  await expect(divider).toHaveCount(1);
  await divider.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(async () => (await box(page)).width).toBeCloseTo(was + 16, 0);
  await closeSetup(page);
  expect((await box(page)).width).toBeCloseTo(was + 16, 0);
});

// One 390 px panel fits beside the page at 1600, two would not; at 1440 the sidebar is in play too.
for (const width of [1600, 1440]) {
  test(`at ${width} the page sits as it does with Research, over it and from a closed slot`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await create(page, "Aside room");
    const where = async () => {
      await box(page);
      await page.waitForTimeout(250); // the sidebar and the page follow the panel
      const sidebar = page.locator(".sidebar");
      return { page: Math.round(await pageLeft(page)), sidebar: await sidebar.isVisible() ? Math.round((await sidebar.boundingBox())!.x) : null };
    };
    await openDocumentSetup(page);
    const fromClosed = await where();
    await closeSetup(page);
    if (!(await heading(page, "Research").isVisible())) await runFromPalette(page, "Research");
    else await openResearch(page);
    await expect(research(page)).toBeVisible();
    const withResearch = await where();
    expect(fromClosed).toEqual(withResearch);
    await openDocumentSetup(page);
    expect(await where()).toEqual(withResearch);
  });
}

/** Records, from now on, every animation started on a side panel or inside one. */
async function watch(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { anims?: unknown[]; watching?: boolean };
    w.anims = [];
    if (w.watching) return;
    w.watching = true;
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (...args) {
      const a = animate.apply(this, args);
      // Setup moves in a box of its own round the panel; the other panels move themselves.
      const panel = this.closest(".research-aside") ?? this.querySelector(":scope > .research-aside");
      if (panel) w.anims!.push({ on: this.contains(panel) ? "panel" : "inside", frames: args[0], duration: a.effect?.getTiming().duration });
      return a;
    };
  });
}
type Run = { on: string; frames: unknown; duration: number };
/** What ran since `watch`, once it has had time to. */
async function ran(page: Page): Promise<Run[]> {
  await page.waitForTimeout(400);
  return page.evaluate(() => (window as unknown as { anims: Run[] }).anims);
}
const FADE = [{ on: "inside", frames: [{ opacity: 0 }, { opacity: 1 }], duration: 120 }];

for (const name of ["Research", "Fragments"]) {
  test(`over ${name}, a click fades the arriving contents in and leaves the frame still, both ways`, async ({ page }) => {
    await create(page, "Aside fade");
    await heading(page, name).click();
    await box(page);
    await watch(page);
    await setupButton(page).click();
    await expect(setupPanel(page)).toBeVisible();
    expect(await ran(page)).toEqual(FADE);
    await watch(page);
    await closeSetup(page);
    expect(await ran(page)).toEqual(FADE);
  });
}

test("from a closed slot setup arrives and leaves as Research does", async ({ page }) => {
  await create(page, "Aside slide");
  await watch(page);
  await openResearch(page);
  const arrives = await ran(page);
  expect(arrives.filter((r) => r.on === "panel")).toHaveLength(1);
  await watch(page);
  await page.getByRole("button", { name: "Close research" }).click();
  const leaves = await ran(page);
  expect(leaves.filter((r) => r.on === "panel")).toHaveLength(1);
  await watch(page);
  await setupButton(page).click();
  expect(await ran(page)).toEqual(arrives);
  await watch(page);
  await closeSetup(page);
  expect(await ran(page)).toEqual(leaves);
});

test("by key, setup takes the slot and gives it back with no motion", async ({ page }) => {
  await create(page, "Aside keys");
  await openResearch(page);
  await box(page);
  await watch(page);
  await setupButton(page).focus();
  await page.keyboard.press("Enter");
  await expect(setupPanel(page)).toBeVisible();
  await page.getByRole("button", { name: "Close Document setup" }).focus();
  await page.keyboard.press("Enter");
  await expect(setupPanel(page)).toHaveCount(0);
  await expect(research(page)).toBeVisible();
  expect(await ran(page)).toEqual([]);
});

for (const name of ["Research", "Fragments"]) {
  test(`asking for ${name} while setup is open closes setup`, async ({ page }) => {
    await create(page, "Aside asked");
    await openDocumentSetup(page);
    await heading(page, name).click();
    await expect(setupPanel(page)).toHaveCount(0);
    await expect(name === "Research" ? research(page) : library(page)).toBeVisible();
    // Asked for again: the row is still the lit one, so this must not close the panel either.
    await openDocumentSetup(page);
    await heading(page, name).click();
    await expect(setupPanel(page)).toHaveCount(0);
  });
}

test("opening a section leaves setup open and the request for Research standing", async ({ page }) => {
  await create(page, "Aside section");
  await seed(page, "section");
  await openResearch(page);
  await openDocumentSetup(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Second part/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true }).first()).toContainText("More.");
  await expect(setupPanel(page)).toBeVisible();
  await closeSetup(page);
  await expect(research(page)).toBeVisible();
});

test("setup closes when another project's tab becomes the open one", async ({ page }) => {
  await create(page, "Aside first");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Aside second");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await openDocumentSetup(page);
  const tabOf = (title: string) => page.locator(".project-tab").filter({ hasText: title }).getByRole("button").first();
  await tabOf("Aside first").click();
  await expect(setupPanel(page)).toHaveCount(0);
  await tabOf("Aside second").click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await expect(setupPanel(page)).toHaveCount(0);
});

test("where Research is a floating card, the card steps out for setup and comes back as it was left", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  await create(page, "Aside card");
  await heading(page, "Research").click();
  const card = page.locator(".citation-card-float");
  const lookup = card.getByRole("textbox", { name: "DOI, ISBN or web address" });
  await lookup.fill("10.1000/half");
  await openDocumentSetup(page);
  await expect(card).toBeHidden();
  await expect(research(page)).toHaveCount(0);
  await closeSetup(page);
  await expect(card).toBeVisible();
  await expect(lookup).toHaveValue("10.1000/half");
  await expect(research(page)).toHaveCount(0);
});

test("opened by key from a box in Research, setup takes the keyboard and Escape gives it back to the box", async ({ page }) => {
  await create(page, "Aside keyboard");
  await openResearch(page);
  const lookup = page.locator(".research-panel").getByRole("textbox", { name: "DOI, ISBN, or web address" });
  await lookup.click();
  await page.keyboard.type("10.1234/");
  await runFromPalette(page, "Document setup");
  await expect(setupPanel(page).getByRole("button", { name: "Close Document setup" })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(setupPanel(page)).toHaveCount(0);
  await expect(lookup).toBeFocused();
  await page.keyboard.type("half");
  await expect(lookup).toHaveValue("10.1234/half");
});

test("a third pane that needs setup's room gets it: 420 px each, and setup closes", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 1000 });
  await create(page, "Aside panes");
  await seed(page, "section");
  await openResearch(page);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A source with a PDF");
  await page.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "kept.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["Kept page."]])),
  });
  const beside = page.locator(".sidebar").getByRole("button", { name: "Open kept.pdf beside" });
  await expect(beside).toBeAttached();
  await page.getByRole("button", { name: "Close research" }).click();
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Second part/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await openDocumentSetup(page);
  await beside.press("Enter");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(setupPanel(page)).toHaveCount(0);
  await expect.poll(() => page.locator(".split-pane").evaluateAll((panes) => Math.min(...panes.map((p) => p.getBoundingClientRect().width)))).toBeGreaterThanOrEqual(416);
});

test("the floating card never lies over setup while setup leaves", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true })));
  await create(page, "Aside card leaves");
  await heading(page, "Research").click();
  await openDocumentSetup(page);
  await box(page);
  await page.evaluate(() => {
    const w = window as unknown as { over: number };
    w.over = 0;
    const step = () => {
      const card = document.querySelector(".citation-card-float")?.getBoundingClientRect();
      const setup = document.querySelector("[aria-label='Document setup'].research-aside")?.getBoundingClientRect();
      if (card?.width && setup && card.left < setup.right && setup.left < card.right) w.over++;
      requestAnimationFrame(step);
    };
    step();
  });
  await closeSetup(page);
  await expect(page.locator(".citation-card-float")).toBeVisible();
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as unknown as { over: number }).over)).toBe(0);
});
