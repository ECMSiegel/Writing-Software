import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { closeSettings, openSettings } from "./helpers/settings";
import { openExportBox, seedHeadingAndSource } from "./look-surfaces/I1";

// Export is a 320 px popover under the top-bar button (FP34). 0.8.0 (I1): two ticks, Contents and Bibliography, then
// Preview, the formats and the complete project, a thin rule between each block. No dialog frame, no X. Size, line
// spacing, indent, section headings and the PDF engine are not in the box.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
const exportButton = (page: Page) =>
  page.locator(".topbar").getByRole("button", { name: "Export", exact: true });
const popover = (page: Page) => page.getByRole("menu", { name: "Export" });

for (const width of [900, 1280, 1600]) {
  test(`the popover sits under the Export button, 320 px wide, inside the window at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await createProject(page, "Export popover");
    await exportButton(page).click();
    await expect(popover(page)).toBeVisible();
    await page.waitForTimeout(400);
    const b = (await exportButton(page).boundingBox())!;
    const p = (await popover(page).boundingBox())!;
    expect(p.y).toBeGreaterThanOrEqual(b.y + b.height - 1);
    expect(p.y).toBeLessThan(b.y + b.height + 12);
    expect(Math.abs(p.width - 320)).toBeLessThanOrEqual(2);
    expect(p.x).toBeGreaterThanOrEqual(0);
    expect(p.x + p.width).toBeLessThanOrEqual(width);
    expect(p.y + p.height).toBeLessThanOrEqual(800);
    // The popover's right edge meets the button's right edge (it is anchored to it), unless the window clamps it.
    expect(Math.abs(p.x + p.width - (b.x + b.width))).toBeLessThanOrEqual(2);
  });
}

const rows = (page: Page) => popover(page).locator(".tick-row, .popover-item");
const storedDocument = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    return JSON.parse(localStorage.getItem(key)!).documentSettings ?? {};
  });

test("it holds two ticks, then Preview, the formats and the complete project, a rule between each block", async ({ page }) => {
  await createProject(page, "Export contents");
  await seedHeadingAndSource(page);
  await openExportBox(page);
  const pop = popover(page);
  await expect(page.getByRole("dialog", { name: "Export" })).toHaveCount(0);
  await expect(pop.getByRole("button", { name: "Close" })).toHaveCount(0);
  await expect(pop.getByRole("group", { name: "Include" }).getByRole("checkbox")).toHaveCount(2);
  await expect(pop.getByRole("checkbox", { name: "Contents" })).not.toBeChecked();
  await expect(pop.getByRole("checkbox", { name: "Contents" })).toBeEnabled();
  await expect(pop.getByRole("checkbox", { name: "Bibliography" })).toBeChecked();
  await expect(pop.getByRole("checkbox", { name: "Bibliography" })).toBeEnabled();
  await expect(pop.getByRole("menuitem")).toHaveText([
    /^Preview the PDF\.\.\.$/,
    /^PDF$/,
    /^Word \(\.docx\)$/,
    /^Markdown$/,
    /^Markdown with images \(\.zip\)$/,
    /^Plain text$/,
    /^Complete project \(\.pwproject\)$/,
  ]);
  await expect(pop.getByRole("menuitem").first()).toHaveAccessibleName("Preview PDF");
  await expect(pop.locator("[role=separator]")).toHaveCount(3);
  // The rows and the rules, top to bottom.
  expect(await pop.locator(".tick-row, .popover-item, .menu-rule").evaluateAll((els) => els.map((e) => (e.classList.contains("menu-rule") ? "--" : e.textContent)))).toEqual([
    "Contents", "Bibliography", "--", "Preview the PDF...", "--", "PDF", "Word (.docx)", "Markdown", "Markdown with images (.zip)", "Plain text", "--", "Complete project (.pwproject)",
  ]);
  // The box comes first, then the name, as in every checkbox row.
  for (const name of ["Contents", "Bibliography"]) {
    const box = (await pop.getByRole("checkbox", { name }).boundingBox())!;
    const text = await pop.getByText(name, { exact: true }).evaluate((label) => {
      const range = document.createRange();
      range.selectNodeContents([...label.childNodes].find((n) => n.nodeType === Node.TEXT_NODE)!);
      return range.getBoundingClientRect().x;
    });
    expect(box.x + box.width, `${name}: box before name`).toBeLessThanOrEqual(text);
  }
  // Every row is 32 px high; the boxes start where the words of the rows below start.
  expect(await rows(page).evaluateAll((els) => els.map((e) => (e as HTMLElement).offsetHeight))).toEqual(Array(9).fill(32));
  const boxLefts = await pop.locator(".tick-row input").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  const wordLefts = await pop.locator(".popover-item .row-label").evaluateAll((els) => els.map((e) => e.getBoundingClientRect().left));
  expect(Math.max(...boxLefts, ...wordLefts) - Math.min(...boxLefts, ...wordLefts), `${boxLefts} ${wordLefts}`).toBeLessThanOrEqual(1);
  // What left the box, and what left it before.
  for (const gone of [
    pop.getByLabel("Font size"),
    pop.getByLabel("Line spacing"),
    pop.getByRole("checkbox", { name: "First-line indent" }),
    pop.getByRole("checkbox", { name: "Section headings" }),
    pop.getByLabel("PDF engine"),
    pop.getByRole("button", { name: "Export typeface" }),
    pop.getByLabel("Link margins"),
    pop.getByRole("checkbox", { name: "Page numbers" }),
    pop.getByRole("textbox", { name: "Page header text" }),
    pop.getByRole("menuitem", { name: "Export settings..." }),
  ])
    await expect(gone).toHaveCount(0);
});

test("on a project with no heading and no source both ticks are greyed, reached by Tab, and say why", async ({ page }) => {
  await createProject(page, "Export greyed");
  const before = await storedDocument(page);
  expect(before.toc, "a new project never set toc").toBeUndefined();
  await openExportBox(page);
  const pop = popover(page);
  const contents = pop.getByRole("group", { name: "Contents", exact: true });
  const bibliography = pop.getByRole("group", { name: "Bibliography", exact: true });
  const tip = page.getByRole("tooltip");
  await expect(pop.getByRole("checkbox", { name: "Contents" })).toBeDisabled();
  await expect(pop.getByRole("checkbox", { name: "Bibliography" })).toBeDisabled();
  await expect(tip).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(bibliography).toBeFocused();
  await expect(tip).toHaveText("No sources yet");
  await expect(bibliography).toHaveAccessibleDescription("No sources yet");
  await page.keyboard.press("Shift+Tab");
  await expect(contents).toBeFocused();
  await expect(tip).toHaveText("No headings yet");
  await expect(contents).toHaveAccessibleDescription("No headings yet");
  // Neither key writes anything on a greyed tick.
  await page.keyboard.press("Space");
  await page.keyboard.press("Enter");
  expect(await storedDocument(page)).toEqual(before);
  // The shared tip takes the first Escape; the second closes the box.
  await page.keyboard.press("Escape");
  await expect(tip).toHaveCount(0);
  await expect(pop).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(exportButton(page)).toBeFocused();
  // A pointer that rests on the row, or on its greyed box, is told the same.
  await openExportBox(page);
  await pop.getByText("Contents", { exact: true }).hover();
  await expect(tip).toHaveText("No headings yet");
  await page.mouse.move(5, 5);
  await expect(tip).toHaveCount(0);
  await pop.getByRole("checkbox", { name: "Bibliography" }).hover({ force: true });
  await expect(tip).toHaveText("No sources yet");
  await pop.getByText("Bibliography", { exact: true }).click({ force: true });
  expect(await storedDocument(page)).toEqual(before);
});

test("Escape and a click outside close it", async ({ page }) => {
  await createProject(page, "Export close");
  await exportButton(page).click();
  await expect(popover(page)).toBeVisible();
  // The popover moves focus to its first row on the next frame; until then a key goes to the Export button, outside it.
  await expect(popover(page).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(popover(page)).toHaveCount(0);
  await exportButton(page).click();
  await expect(popover(page)).toBeVisible();
  await page.getByRole("textbox", { name: "Writing editor" }).click({ position: { x: 20, y: 20 } });
  await expect(popover(page)).toHaveCount(0);
});

test("a tick is written into the project, the box stays open, and Cmd+Z takes it back", async ({ page }) => {
  await createProject(page, "Export ticks");
  await seedHeadingAndSource(page);
  const pop = popover(page);
  const before = await storedDocument(page);
  expect(before.toc, "a new project never set toc").toBeUndefined();
  await openExportBox(page);
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  expect(await storedDocument(page), "opening the box writes nothing").toEqual(before);
  await openExportBox(page);
  await pop.getByText("Contents", { exact: true }).click();
  await expect(pop.getByRole("checkbox", { name: "Contents" })).toBeChecked();
  await expect(pop).toBeVisible();
  await expect.poll(() => storedDocument(page)).toEqual({ ...before, toc: true });
  // The box's own keys do not undo (as before); closed, one Cmd+Z takes the tick back.
  await exportButton(page).click();
  await expect(pop).toHaveCount(0);
  await page.keyboard.press("Meta+z");
  await expect.poll(() => storedDocument(page), "toc is unset again").toEqual(before);
  await openExportBox(page);
  await expect(pop.getByRole("checkbox", { name: "Contents" })).not.toBeChecked();
  // By key: Space on the Bibliography box unticks it.
  await page.keyboard.press("Shift+Tab");
  await expect(pop.getByRole("checkbox", { name: "Bibliography" })).toBeFocused();
  await page.keyboard.press("Space");
  await expect.poll(async () => (await storedDocument(page)).bibliography).toBe(false);
  await page.keyboard.press("Escape");
  await expect(pop).toHaveCount(0);
  await expect(exportButton(page)).toBeFocused();
  await page.keyboard.press("Meta+z");
  await expect.poll(() => storedDocument(page)).toEqual(before);
});

test("every export row downloads a file named for the project", async ({ page }, testInfo) => {
  await createProject(page, "Every export");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Some text to export.");
  const names: [RegExp, string][] = [
    [/^Word \(\.docx\)$/, "Every export.docx"],
    [/^PDF$/, "Every export.pdf"],
    [/^Markdown$/, "Every export.md"],
    [/^Markdown with images \(\.zip\)$/, "Every export.zip"],
    [/^Plain text$/, "Every export.txt"],
    [/^Complete project \(\.pwproject\)$/, "Every export.pwproject"],
  ];
  for (const [label, file] of names) {
    await exportButton(page).click();
    const downloaded = page.waitForEvent("download", { timeout: 30_000 });
    await popover(page).getByRole("menuitem", { name: label }).click();
    const d = await downloaded;
    expect(d.suggestedFilename()).toContain(file.split(".").pop()!);
    if (file.endsWith(".txt") || file.endsWith(".md")) {
      const path = testInfo.outputPath(d.suggestedFilename());
      await d.saveAs(path);
      expect(readFileSync(path, "utf8")).toContain("Some text to export.");
    }
    await expect(popover(page)).toHaveCount(0);
  }
});

test("Preview PDF opens the preview in its own dialog", async ({ page }) => {
  await createProject(page, "Preview export");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Preview me.");
  await exportButton(page).click();
  await popover(page).getByRole("menuitem", { name: "Preview PDF" }).click();
  await expect(page.getByTitle("PDF export preview")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByRole("dialog", { name: "PDF preview" })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  for (const width of [900, 1280, 1600]) {
    test(`picture: Export popover, ${scheme}, ${width}`, async ({ page }, testInfo) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await createProject(page, "Export picture");
      await exportButton(page).click();
      await expect(popover(page)).toBeVisible();
      await page.waitForTimeout(500);
      await page.screenshot({ path: testInfo.outputPath(`fp34-${scheme}-${width}.png`) });
    });
  }
}

// Card step 6 (hand-test line 127): in Settings the two typeface rows show their whole value.
for (const width of [900, 1280]) {
  test(`Settings typeface rows show their whole value at ${width}`, async ({ page }, testInfo) => {
    // The control column is 300 (FP32); the typeface values, "Serif (Times New Roman)" the longest keyword, fit it.
    await page.setViewportSize({ width, height: 800 });
    await createProject(page, "Typeface rows");
    const dialog = await openSettings(page, "Writing");
    await page.screenshot({ path: testInfo.outputPath(`fp34-typeface-rows-${width}.png`) });
    for (const name of ["On-screen typeface", "Document typeface"]) {
      const button = dialog.getByRole("button", { name, exact: true });
      await expect(button).toBeVisible();
      const cut = await button.evaluate((el) =>
        [el, ...el.querySelectorAll("*")].filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => `${n.className} ${n.scrollWidth}>${n.clientWidth}: ${n.textContent}`),
      );
      expect(cut, `${name} is cut`).toEqual([]);
    }
  });
}

// SHOTS (I1): the box with headings and a source, and on an empty project with a greyed tick under the key focus.
for (const state of ["full", "empty"] as const) {
  test(`SHOTS: the Export box, ${state} project`, async ({ page }, testInfo) => {
    test.setTimeout(120_000);
    await createProject(page, `Export box ${state}`);
    if (state === "full") await seedHeadingAndSource(page);
    for (const [width, height] of [[2560, 1440], [1240, 840]] as const) {
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme });
        await page.setViewportSize({ width, height });
        await openExportBox(page);
        await page.mouse.move(5, 5);
        await page.waitForTimeout(500);
        await page.screenshot({ path: testInfo.outputPath(`i1-${state}-rest-${scheme}-${width}x${height}.png`) });
        // Shift+Tab from the first row is the Bibliography tick.
        await page.keyboard.press("Shift+Tab");
        await page.waitForTimeout(400);
        await page.screenshot({ path: testInfo.outputPath(`i1-${state}-focus-${scheme}-${width}x${height}.png`) });
        await page.keyboard.press("Escape");
        if (state === "empty") await page.keyboard.press("Escape"); // the first one took the tip
        await expect(popover(page)).toHaveCount(0);
      }
    }
  });
}

// RD-1 Reach: the two "Section headings" rows in Settings > Writing. At 1280 (the 900 case of this file meets WS-1's
// tucked sidebar). The Contents one is the project's export setting; the Reading one is the app's Read setting and
// keeps its value when Settings is closed and opened again.
test("Settings > Writing has Section headings under Reading and under This document > Contents, and each keeps its own value", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Section headings settings");
  const rows = async () => {
    const dialog = await openSettings(page, "Writing");
    const group = (name: string) =>
      dialog.locator("section.settings-section", { has: page.getByRole("heading", { name, exact: true, level: 2 }) });
    const reading = group("Reading").locator('[data-setting="read.sectionHeadings"]').getByRole("checkbox", { name: "Section headings" });
    const contents = group("This document")
      .locator("div.stack", { has: page.getByRole("heading", { name: "Contents", exact: true, level: 3 }) })
      .locator('[data-setting="export.sectionHeadings"]')
      .getByRole("checkbox", { name: "Section headings" });
    await expect(reading).toBeVisible();
    await expect(contents).toBeVisible();
    return { reading, contents };
  };

  let { reading, contents } = await rows();
  await expect(reading).toBeChecked();
  await expect(contents).toBeChecked();
  await contents.click();
  await expect(contents).not.toBeChecked();
  await expect(reading).toBeChecked();
  await closeSettings(page);

  // Toggle the Reading one; it stays toggled after Settings is closed and opened again, and the Contents one is unchanged.
  ({ reading, contents } = await rows());
  await reading.click();
  await expect(reading).not.toBeChecked();
  await closeSettings(page);
  ({ reading, contents } = await rows());
  await expect(reading).not.toBeChecked();
  await expect(contents).not.toBeChecked();
  await closeSettings(page);
});
