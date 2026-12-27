import { expect, test, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { chooseSetup, closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";
import { openSettings } from "./helpers/settings";
import { inCitations } from "./helpers/research";
import { storedProjects } from "./helpers/sectionScroll";
import { openExportBox } from "./look-surfaces/I1";

const savedProject = async (page: Page, title: string): Promise<any> => (await storedProjects(page)).find((p) => p.title === title);

const pageVar = (page: Page, name: string) =>
  page.locator(".editor-paper").first().evaluate((el, n) => getComputedStyle(el).getPropertyValue(n).trim(), name);

async function type(page: Page, field: string, value: string) {
  const box = setupRow(page, field).getByRole("spinbutton");
  await box.fill(value);
  await box.press("Enter");
}

test.use({ viewport: { width: 1440, height: 900 } });

test("six papers and four-side margins shared by screen and export", async ({ page }) => {
  await create(page, "Page geometry");
  await openDocumentSetup(page, "paper");
  await setupRow(page, "paper").getByRole("button").click();
  for (const name of ["Letter", "A4", "Legal", "A5", "B5", "Executive"])
    await expect(page.getByRole("option", { name, exact: true })).toBeVisible();
  await page.getByRole("option", { name: "Legal", exact: true }).click();
  await expect.poll(() => pageVar(page, "--page-width")).toBe("816px");
  await expect.poll(() => pageVar(page, "--page-height")).toBe("1344px");

  const same = setupRow(page, "marginsLinked").getByRole("checkbox");
  await expect(same).toBeChecked();
  await same.uncheck();
  await type(page, "marginLeft", "2");
  await expect.poll(() => pageVar(page, "--page-margin-left")).toBe("192px");
  await expect.poll(() => pageVar(page, "--page-margin-right")).toBe("96px");
  await expect.poll(async () => (await savedProject(page, "Page geometry")).documentSettings?.margins?.left ?? null).toBe(2);
  expect((await savedProject(page, "Page geometry")).pageLayout.margins.left).toBe(192);
});

test("the Margins menu sets all four sides and links them", async ({ page }) => {
  await create(page, "Margin presets");
  await openDocumentSetup(page, "paper");
  const same = setupRow(page, "marginsLinked").getByRole("checkbox");
  await same.uncheck();
  await type(page, "marginLeft", "2");
  await chooseSetup(page, "margins", "1.5 in");
  for (const side of ["top", "right", "bottom", "left"])
    await expect.poll(() => pageVar(page, `--page-margin-${side}`)).toBe("144px");
  await expect(same).toBeChecked();
});

test("Escape takes back a typed number in Document setup first, and closes the panel on the next", async ({ page }) => {
  await create(page, "Escape in setup");
  const panel = await openDocumentSetup(page, "paper");
  await setupRow(page, "marginsLinked").getByRole("checkbox").uncheck();
  const number = setupRow(page, "marginLeft").getByRole("spinbutton");
  await number.click();
  await number.fill("2");
  await page.keyboard.press("Escape");
  await expect(number).toHaveValue("1");
  await expect(number).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(panel).toHaveCount(0);
  await expect.poll(() => pageVar(page, "--page-margin-left")).toBe("96px");
});

/** What makes a row look like its neighbours: the name's size and colour, the box, and the list's way to the next one. */
const rowLook = (row: Locator) =>
  row.evaluate((el) => {
    const label = el.querySelector(".settings-label, .row-label, :scope > span")!;
    const button = el.querySelector(".dropdown-button")!;
    const [text, box] = [getComputedStyle(label), getComputedStyle(button)];
    const next = el.nextElementSibling?.querySelector(".dropdown-button");
    return {
      look: {
        label: [text.fontSize, text.color],
        box: [box.borderTopWidth, box.borderTopStyle, box.borderTopColor, box.fontSize, Math.round(button.getBoundingClientRect().height)],
        gap: getComputedStyle(el.parentElement!).rowGap,
      },
      space: getComputedStyle(el).getPropertyValue("--space-1").trim(),
      // To the box of the next row of the same list; the PDF group of Settings has the one row.
      toNext: next ? `${Math.round(next.getBoundingClientRect().top - button.getBoundingClientRect().bottom)}px` : null,
    };
  });

test("one row in three places: Document setup, Research and Settings draw it the same", async ({ page }) => {
  await create(page, "Three rows");
  await openDocumentSetup(page, "text");
  const setup = await rowLook(setupRow(page, "lineSpacing"));
  await closeDocumentSetup(page);

  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const research = await rowLook(page.locator('.research-panel [data-fold="citations"] .field-row').filter({ hasText: "Citation style" }));

  await openSettings(page, "Writing");
  const settings = await rowLook(page.locator('[data-setting="export.pdfEngine"]'));

  expect(research.look).toEqual(setup.look);
  expect(settings.look).toEqual(setup.look);
  expect(setup.look.gap).toBe(setup.space);
  expect([setup.toNext, research.toNext]).toEqual([setup.space, setup.space]);
});

// F10: a project of 0.7.0 with every field of the rows that left Settings. Each is read in its new place, and looking
// rewrites nothing.
test("every field of the old rows shows in its new place, and stays as it was stored", async ({ page }) => {
  await create(page, "Old fields");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const second = { ...p.entries[0], id: crypto.randomUUID(), title: "Body" };
    p.entries.push(second);
    p.order.push(second.id);
    p.documentSettings = {
      ...p.documentSettings, font: "mono", screenFont: "serif", paragraphLook: "space", firstLineIndent: false, hyphenate: true,
      pageFooterText: "Draft two", pageNumberStyle: "n-of-total", frontMatterEnd: second.id, toc: true, notes: "end", noteNumbering: "per-section",
    };
    p.pageLayout = { ...p.pageLayout, paper: "a4", mode: "continuous", lineLength: 70 };
    p.settings = { ...p.settings, "writing.scrollThroughSections": true };
    p.research = { ...p.research, sources: [], notes: [], footnotes: [], citationStyle: "apa" };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" }).first()).toBeVisible();
  const stored = async () => {
    const p = await savedProject(page, "Old fields");
    return [p.documentSettings, p.pageLayout, p.settings, p.research.citationStyle];
  };
  const before = await stored();

  await openDocumentSetup(page);
  const says = (field: string) => setupRow(page, field).getByRole("button");
  await expect(says("font")).toContainText("Mono (Courier New)");
  await expect(says("paragraphs")).toContainText("Space between");
  await expect(setupRow(page, "hyphenate").getByRole("checkbox")).toBeChecked();
  await expect(setupRow(page, "pageFooterText").getByRole("textbox")).toHaveValue("Draft two");
  await expect(says("pageNumberStyle")).toContainText("page 3 of 12");
  await expect(says("frontMatterEnd")).toContainText("Body");
  await expect(says("lineLength")).toContainText("70 characters");
  await expect(setupRow(page, "scrollThroughSections").getByRole("checkbox")).toBeChecked();
  await closeDocumentSetup(page);

  await inCitations(page, async (block) => {
    await expect(block.getByRole("button", { name: "Citation style", exact: true })).toHaveText("APA 7");
    await expect(block.getByRole("button", { name: "Note placement", exact: true })).toHaveText("Endnotes");
    await expect(block.getByRole("button", { name: "Note numbering", exact: true })).toHaveText("Restart each section");
  });

  await openExportBox(page);
  await expect(page.getByRole("checkbox", { name: "Contents" })).toBeChecked();
  await page.keyboard.press("Escape");

  await page.waitForTimeout(1500); // the save queue's rest
  expect(await stored()).toEqual(before);
});
