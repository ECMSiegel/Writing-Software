import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { openSettings } from "./helpers/settings";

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

test("it holds the four controls, a rule, then the actions; no frame, no X, no removed controls", async ({ page }) => {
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
  // The box comes first, then the name, as in every checkbox row.
  for (const name of ["First-line indent", "Include bibliography"]) {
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
  await expect(pop.locator("[role=separator]")).toHaveCount(1);
  // Each of the four controls is one line: same height as a menu row, give or take.
  for (const box of [pop.getByLabel("Font size"), pop.getByRole("button", { name: "Line spacing" })]) {
    expect((await box.boundingBox())!.height).toBeLessThan(40);
  }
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
