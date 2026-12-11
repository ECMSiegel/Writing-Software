import { expect, test, type Page } from "@playwright/test";

// AP-12: a project made from "APA 7 student paper" is an APA project; the sidebar row, the list page and the Read view
// say "References" and show APA citations in the text, numbering only free notes; switching to Chicago gives every
// "Bibliography" label back.

async function create(page: Page, title: string, template: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

async function styleRow(page: Page) {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  return row;
}

async function closeSettings(page: Page) {
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

async function chooseStyle(page: Page, style: "APA 7" | "Chicago") {
  const row = await styleRow(page);
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: style, exact: true }).click();
  await closeSettings(page);
}

async function openResearch(page: Page) {
  const panel = page.locator(".research-panel");
  if (!(await panel.isVisible())) await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(panel).toBeVisible();
}

async function citeBook(page: Page, author: string, title: string, year: string) {
  await openResearch(page);
  const manual = page.getByRole("button", { name: "Enter manually" });
  if (!(await manual.isVisible())) await page.getByRole("button", { name: "Add sources" }).click();
  await manual.click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill(author);
  await page.getByLabel("Year", { exact: true }).fill(year);
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
}

/** An APA paper: two cited books (Okafor first, Adler second) and one free note, in "Introduction". */
async function apaPaper(page: Page, title: string) {
  await create(page, title, "APA 7 student paper");
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially("Tide pools matter.");
  await citeBook(page, "Tunde Okafor", "Coastal Methods", "2019");
  await expect(editor).toContainText("(Okafor, 2019)", { timeout: 5000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Kelp shelters fish.");
  await citeBook(page, "Ada Adler", "Kelp Forests", "2021");
  await expect(editor).toContainText("(Adler, 2021)", { timeout: 5000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await expect(editor.locator("[data-footnote-id]:not(.cite-inline)")).toHaveText("1");
  await page.getByRole("button", { name: "Close research" }).click();
  return editor;
}

const side = (page: Page) => page.getByRole("complementary", { name: "Project sidebar" });
const read = (page: Page) => page.getByRole("button", { name: "Read manuscript", exact: true });

test("APA template: References everywhere, APA Read view, Chicago gives Bibliography back", async ({ page }, testInfo) => {
  await create(page, "APA references", "APA 7 student paper");
  const row = await styleRow(page);
  await expect(row.getByRole("button", { name: "Citation style" })).toContainText("APA 7");
  await closeSettings(page);
  await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially("Tide pools matter.");
  await citeBook(page, "Tunde Okafor", "Coastal Methods", "2019");
  await expect(editor).toContainText("(Okafor, 2019)", { timeout: 5000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" Kelp shelters fish.");
  await citeBook(page, "Ada Adler", "Kelp Forests", "2021");
  await expect(editor).toContainText("(Adler, 2021)", { timeout: 5000 });
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await expect(editor.locator("[data-footnote-id]:not(.cite-inline)")).toHaveText("1");
  await page.getByRole("button", { name: "Close research" }).click();

  // The sidebar row and the list page say "References", entries in APA order (Adler before Okafor, though Okafor was cited first).
  const sidebarRow = side(page).getByRole("button", { name: "References", exact: true });
  await expect(sidebarRow).toBeVisible();
  await expect(side(page).getByRole("button", { name: "Bibliography", exact: true })).toHaveCount(0);
  await sidebarRow.click();
  await expect(page.getByRole("heading", { name: "References", level: 1 })).toBeVisible();
  const entries = page.locator(".bibliography-entries p, .bibliography-page > p");
  await expect(entries.first()).toContainText("Adler, A.", { timeout: 10000 });
  await expect(entries.nth(1)).toContainText("Okafor, T.");
  await page.screenshot({ path: testInfo.outputPath("apa-references-page.png") });

  // Read: the citations in the sentence, a Notes list only for the free note, and the heading References.
  await read(page).click();
  const reader = page.locator(".manuscript-read");
  await expect(reader).toContainText("(Okafor, 2019)");
  await expect(reader).toContainText("(Adler, 2021)");
  await expect(reader.getByRole("heading", { name: "Notes", exact: true })).toBeVisible();
  // One number in the text (the free note) and one in the Notes list: the two citations take none.
  await expect(reader.locator("sup")).toHaveCount(2);
  await expect(reader.getByRole("heading", { name: "References", exact: true })).toBeVisible();
  await expect(reader.getByRole("heading", { name: "Bibliography", exact: true })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("apa-read.png") });

  // Back to Chicago: every label reads "Bibliography" again.
  await chooseStyle(page, "Chicago");
  await expect(reader.getByRole("heading", { name: "Bibliography", exact: true })).toBeVisible();
  await expect(reader.getByRole("heading", { name: "References", exact: true })).toHaveCount(0);
  await expect(reader).not.toContainText("(Okafor, 2019)");
  await expect(side(page).getByRole("button", { name: "Bibliography", exact: true })).toBeVisible();
  await side(page).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bibliography", level: 1 })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("chicago-bibliography-page.png") });
});

test("a Chicago project still says Bibliography", async ({ page }) => {
  await create(page, "Chicago stays", "Chicago");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially("Tide pools matter.");
  await citeBook(page, "Tunde Okafor", "Coastal Methods", "2019");
  await expect(side(page).getByRole("button", { name: "Bibliography", exact: true })).toBeVisible();
  await side(page).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Bibliography", level: 1 })).toBeVisible();
  await expect(side(page).getByRole("button", { name: "References", exact: true })).toHaveCount(0);
});

// SHOTS: the References page and the Read view of an APA paper, at rest, with the pointer over the sidebar row and with
// keyboard focus on it, light and dark, at three window widths, in both palettes, and with Reduce Motion.
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: References page and Read view, ${palette} palette`, async ({ page }, testInfo) => {
    test.setTimeout(300_000);
    await apaPaper(page, `APA ref shots ${palette}`);
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await closeSettings(page);
    const sidebarRow = side(page).getByRole("button", { name: "References", exact: true });
    const shoot = async (screen: string, state: string, width: number, scheme: string, reduced: boolean) => {
      await page.waitForTimeout(150);
      await page.screenshot({ path: testInfo.outputPath(`${screen}-${state}-${palette}-${scheme}-${width}${reduced ? "-reduce" : ""}.png`) });
    };
    for (const width of [1600, 1280, 900]) {
      for (const scheme of ["light", "dark"] as const) {
        for (const reduced of width === 1280 ? [false, true] : [false]) {
          await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduced ? "reduce" : "no-preference" });
          await page.setViewportSize({ width, height: 1000 });
          await sidebarRow.click();
          await page.mouse.move(600, 600);
          await shoot("references", "rest", width, scheme, reduced);
          await sidebarRow.hover();
          await shoot("references", "hover-row", width, scheme, reduced);
          await page.mouse.move(600, 600);
          await page.keyboard.press("Shift");
          await sidebarRow.focus();
          await shoot("references", "focus-row", width, scheme, reduced);
          await read(page).click();
          await page.mouse.move(5, 5);
          await shoot("read", "rest", width, scheme, reduced);
          await page.getByRole("button", { name: "Page view", exact: true }).click();
          await shoot("read-continuous", "rest", width, scheme, reduced);
          await page.getByRole("button", { name: "Page view", exact: true }).click();
          await page.getByRole("button", { name: "Introduction", exact: true }).first().click();
        }
      }
    }
  });
}
