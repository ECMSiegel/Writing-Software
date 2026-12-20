import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { closeSettings, openSettings } from "./helpers/settings";

// FP34 (owner pick e-1): Export is a 320 px popover under the top-bar button. Font size, Line spacing,
// First-line indent and Include bibliography first, a thin rule, then the export actions as menu rows.
// No dialog frame, no X. The removed controls live in Settings and the Page setup panel.

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}
const exportButton = (page: Page) =>
  page.locator(".topbar").getByRole("button", { name: "Export", exact: true });
const popover = (page: Page) => page.getByRole("menu", { name: "Export" });

/** Chooses Export > Plain text (opening the popover if it is closed) and returns the downloaded file's text. */
async function plainTextExport(page: Page): Promise<string> {
  if (!(await popover(page).isVisible())) await exportButton(page).click();
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    popover(page).getByRole("menuitem", { name: "Plain text" }).click(),
  ]);
  const stream = await download.createReadStream();
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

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

test("it holds the five controls, a rule, then the actions; no frame, no X, no removed controls", async ({ page }) => {
  await createProject(page, "Export contents");
  await exportButton(page).click();
  const pop = popover(page);
  await expect(pop).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Export" })).toHaveCount(0);
  await expect(pop.getByRole("button", { name: "Close" })).toHaveCount(0);
  await expect(pop.getByLabel("Font size")).toBeVisible();
  await expect(pop.getByRole("button", { name: "Line spacing" })).toBeVisible();
  await expect(pop.getByRole("checkbox", { name: "First-line indent" })).toBeVisible();
  await expect(pop.getByRole("checkbox", { name: "Include bibliography" })).toBeVisible();
  const sectionHeadings = pop.getByRole("checkbox", { name: "Section headings" });
  await expect(sectionHeadings).toBeVisible();
  await expect(sectionHeadings).toBeChecked();
  // The box comes first, then the name, as in every checkbox row.
  for (const name of ["First-line indent", "Include bibliography", "Section headings"]) {
    const box = (await pop.getByRole("checkbox", { name }).boundingBox())!;
    const text = (await pop.getByText(name, { exact: true }).boundingBox())!;
    expect(box.x + box.width, `${name}: box before name`).toBeLessThanOrEqual(text.x + 1);
  }
  await expect(pop.getByRole("menuitem")).toHaveText([
    /^Word \(\.docx\)$/,
    /^PDF$/,
    /^Markdown$/,
    /^Markdown with images \(\.zip\)$/,
    /^Plain text$/,
    /^Preview PDF$/,
    /^Complete project \(\.json\)$/,
  ]);
  // MN-19: three rules: before the first format, before "Preview PDF", before "Complete project (.json)".
  await expect(pop.locator("[role=separator]")).toHaveCount(3);
  // Each of the top controls is one line: same height as a menu row, give or take.
  for (const box of [pop.getByLabel("Font size"), pop.getByRole("button", { name: "Line spacing" })]) {
    expect((await box.boundingBox())!.height).toBeLessThan(40);
  }
  // Tab reaches "Section headings".
  for (let i = 0; i < 12; i++) {
    if (await sectionHeadings.evaluate((el) => el === document.activeElement)) break;
    await page.keyboard.press("Tab");
  }
  await expect(sectionHeadings).toBeFocused();
  // Reach (RD-1 step 9): ticked, Plain text has the project title and the first section's title line ("Opening", the
  // section a new project starts with); unticked, the next Plain text keeps the title and loses that line.
  const withTitles = await plainTextExport(page);
  expect(withTitles).toContain("Export contents\n===============");
  expect(withTitles).toContain("Opening\n-------");
  if (!(await pop.isVisible())) await exportButton(page).click();
  await sectionHeadings.click();
  await expect(sectionHeadings).not.toBeChecked();
  const withoutTitles = await plainTextExport(page);
  expect(withoutTitles).toContain("Export contents\n===============");
  expect(withoutTitles, "Section headings off: no section-title line").not.toContain("Opening\n-------");
  if (!(await pop.isVisible())) await exportButton(page).click();
  // None of the removed controls or paragraphs.
  for (const gone of [
    pop.getByRole("button", { name: "Export typeface" }),
    pop.getByLabel("Link margins"),
    pop.getByLabel("left export margin in inches"),
    pop.getByRole("checkbox", { name: "Page numbers" }),
    pop.getByRole("textbox", { name: "Page header text" }),
    pop.getByRole("checkbox", { name: "Different first page" }),
    pop.getByRole("button", { name: "Page number position" }),
    pop.getByRole("menuitem", { name: "Export settings..." }),
    pop.getByText("Exports include writing sections"),
  ])
    await expect(gone).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Export document" })).toHaveCount(0);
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

test("typing in Font size or opening Line spacing leaves the popover open; the settings are saved with the project", async ({ page }) => {
  await createProject(page, "Export settings");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("One line of text.");
  const lineHeight = () => editor.evaluate((el) => getComputedStyle(el.querySelector("p") ?? el).lineHeight);
  await exportButton(page).click();
  const pop = popover(page);
  await pop.getByRole("button", { name: "Line spacing" }).click();
  await page.getByRole("option", { name: "Single" }).click();
  await expect(pop).toBeVisible();
  const single = await lineHeight();
  await pop.getByRole("button", { name: "Line spacing" }).click();
  await page.getByRole("option", { name: "Double" }).click();
  await expect(pop).toBeVisible();
  expect(await lineHeight()).not.toBe(single);
  const size = pop.getByLabel("Font size");
  await size.fill("14");
  await expect(size).toHaveValue("14");
  await expect(pop).toBeVisible();
  // ArrowDown inside the number box steps the number; it does not jump to a menu row.
  await size.press("ArrowDown");
  await expect(size).toHaveValue("13");
  await pop.getByRole("checkbox", { name: "First-line indent" }).uncheck();
  await pop.getByRole("checkbox", { name: "Include bibliography" }).uncheck();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
        const d = JSON.parse(localStorage.getItem(key)!).documentSettings ?? {};
        return [d.fontSize, d.lineSpacing, d.firstLineIndent, d.bibliography];
      }),
    )
    .toEqual([13, 2, false, false]);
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
    [/^Complete project \(\.json\)$/, "Every export.json"],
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
    // The value "Sans (Arial in Word, Noto Sans in PDF)" needs about 280 px; the control column is 300 (FP32).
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

// FP44 FAIL 1: the box clamped on every key, so "1" became 8 and "13" became 36.
test("Font size can be typed one digit at a time; a value out of range is clamped when the box is left", async ({ page }) => {
  await createProject(page, "Export typed size");
  await exportButton(page).click();
  const size = popover(page).getByLabel("Font size");
  // Opening puts the focus on the first item a frame later; typed before that, the box loses it after one digit.
  await expect(popover(page).locator("[data-popover-item]:focus")).toHaveCount(1);
  await size.selectText();
  await page.keyboard.type("13");
  await expect(size).toHaveValue("13");
  const stored = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      return (JSON.parse(localStorage.getItem(key)!).documentSettings ?? {}).fontSize;
    });
  await expect.poll(stored).toBe(13);
  await size.selectText();
  await page.keyboard.type("5");
  await expect(size).toHaveValue("5");
  await size.evaluate((el) => (el as HTMLInputElement).blur());
  await expect(size).toHaveValue("8");
  await expect.poll(stored).toBe(8);
});

// SHOTS (RD-1): the Export popover with the "Section headings" row, at rest and with keyboard focus on it, light and dark.
// Question: which row turns section titles off in exports, and is it ticked?
test("SHOTS: Export popover with the Section headings row", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await createProject(page, "Export section headings");
  for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]]) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height });
      await exportButton(page).click();
      const row = popover(page).getByRole("checkbox", { name: "Section headings" });
      await expect(row).toBeChecked();
      await page.mouse.move(5, 5);
      await page.waitForTimeout(400);
      await page.screenshot({ path: testInfo.outputPath(`rd1-rest-${scheme}-${width}x${height}.png`) });
      await page.keyboard.press("Shift");
      await row.focus();
      await page.waitForTimeout(250);
      await page.screenshot({ path: testInfo.outputPath(`rd1-focus-${scheme}-${width}x${height}.png`) });
      await page.keyboard.press("Escape");
      await expect(popover(page)).toHaveCount(0);
    }
  }
});

// RD-1 Reach: the two "Section headings" rows in Settings > Writing. At 1280 (the 900 case of this file meets WS-1's
// tucked sidebar). The Contents one is the project's export setting, the same one as the Export popover's box; the
// Reading one is the app's Read setting and keeps its value when Settings is closed and opened again.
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
  // Untick the Contents one: the Export popover's box is the same project setting.
  await contents.click();
  await expect(contents).not.toBeChecked();
  await expect(reading).toBeChecked();
  await closeSettings(page);
  await exportButton(page).click();
  await expect(popover(page).getByRole("checkbox", { name: "Section headings" })).not.toBeChecked();
  // MAC-1: the popover takes the focus one frame after it opens (its keys, Escape too, are handled inside it).
  await expect(popover(page).getByRole("menuitem").first()).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(popover(page)).toHaveCount(0);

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

// MN-19: the three values start at one x with no top edge, the two checkbox rows line up, and a long value wraps inside.
async function valueCells(pop: ReturnType<typeof popover>) {
  return [pop.getByLabel("Font size"), pop.getByRole("button", { name: "Line spacing" }), pop.getByRole("button", { name: "PDF engine" })];
}
async function checkAlignment(page: Page) {
  const pop = popover(page);
  const cells = await valueCells(pop);
  const lefts: number[] = [];
  const insets: number[] = [];
  for (const cell of cells) {
    // Soft, so a missing top-edge rule and a misplaced value are both reported in one run.
    expect.soft(await cell.evaluate((el) => getComputedStyle(el).borderTopWidth), "no top edge").toBe("0px");
    // Where the value's text starts: inside the input's border and padding; for a dropdown, its value text.
    const { text, column } = await cell.evaluate((el) => {
      const value = el.querySelector(".dropdown-value");
      const style = getComputedStyle(el);
      return {
        text: value ? value.getBoundingClientRect().left : el.getBoundingClientRect().left + parseFloat(style.borderLeftWidth) + parseFloat(style.paddingLeft),
        column: el.closest(".row-trail")!.getBoundingClientRect().left,
      };
    });
    lefts.push(text);
    insets.push(Math.round((text - column) * 10) / 10);
  }
  // Each value's text starts at its column's own left edge (no box border or padding before it).
  expect.soft(Math.max(...insets.map(Math.abs)), `value insets from the column ${insets}`).toBeLessThanOrEqual(1);
  expect(Math.max(...lefts) - Math.min(...lefts), `value lefts ${lefts}`).toBeLessThanOrEqual(1);
  const boxes: number[] = [];
  const labels: number[] = [];
  for (const name of ["Include bibliography", "Section headings"]) {
    boxes.push((await pop.getByRole("checkbox", { name }).boundingBox())!.x);
    labels.push((await pop.getByText(name, { exact: true }).boundingBox())!.x);
  }
  expect(Math.abs(boxes[0] - boxes[1]), `checkbox lefts ${boxes}`).toBeLessThanOrEqual(1);
  expect(Math.abs(labels[0] - labels[1]), `label lefts ${labels}`).toBeLessThanOrEqual(1);
}

test("MN-19: the values start at one x, the rules divide the groups, and a long value stays inside", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await createProject(page, "Export values");
  for (const [width, height] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]]) {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height });
      await exportButton(page).click();
      const pop = popover(page);
      await expect(pop).toBeVisible();
      await page.waitForTimeout(400);
      await expect(pop.locator("[role=separator]")).toHaveCount(3);
      await checkAlignment(page);
      const b = (await exportButton(page).boundingBox())!;
      const p = (await pop.boundingBox())!;
      expect(p.y, "under the trigger").toBeGreaterThanOrEqual(b.y + b.height - 1);
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.x + p.width).toBeLessThanOrEqual(width);
      await page.screenshot({ path: testInfo.outputPath(`mn19-rest-${scheme}-${width}x${height}.png`) });
      // Card's Stop-and-ask: does the number field show spin buttons on hover, and do they change the look?
      if (scheme === "light" && width === 1240) {
        const field = pop.getByLabel("Font size");
        const before = await field.boundingBox();
        await field.hover();
        await page.waitForTimeout(150);
        const after = await field.boundingBox();
        console.log(`MN-19 Font size hover 1240x840: box before ${JSON.stringify(before)} after ${JSON.stringify(after)}`);
        await page.screenshot({ path: testInfo.outputPath("mn19-fontsize-hover-light-1240x840.png") });
        await pop.getByText("Font size", { exact: true }).hover();
      }
      // The long-value stress test: 40-character text in two buttons (a layout test, not a saved value).
      if (scheme === "light") {
        await page.evaluate(() => {
          for (const name of ["PDF engine", "Line spacing"]) {
            const el = document.querySelector(`[role=menu] button[aria-label="${name}"], [role=menu] [aria-label="${name}"]`);
            const text = el?.querySelector(".dropdown-value") ?? el;
            if (text) text.textContent = "x".repeat(40);
          }
        });
        await page.waitForTimeout(150);
        await checkAlignment(page);
        const q = (await pop.boundingBox())!;
        expect(q.x + q.width, "long value: inside the window").toBeLessThanOrEqual(width);
        for (const cell of await valueCells(pop)) {
          expect(await cell.evaluate((el) => el.scrollWidth <= el.clientWidth + 1), "value fits its cell").toBe(true);
        }
        await page.screenshot({ path: testInfo.outputPath(`mn19-long-${width}x${height}.png`) });
      }
      await page.keyboard.press("Escape");
      await expect(pop).toHaveCount(0);
      await expect(exportButton(page)).toBeFocused();
    }
  }
});
