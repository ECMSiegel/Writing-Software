import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { create, setPageView } from "./pages-helpers";
import { showTuckedSidebar } from "./helpers/settings";
import { textPdf } from "../src/research/pdf/testPdfs";

// Card F9: in dark mode the writing page (#232327) is lighter than the desk (#161618),
// in both System dark (prefers-color-scheme: dark, no data-theme) and explicit data-theme="dark",
// while Night, High contrast and "Keep the page white in dark mode" keep their own colours
// and text, muted text, selection, find marks and comment highlights stay >= 4.5:1.

type Rgba = { r: number; g: number; b: number; a: number };

function parseColor(css: string): Rgba {
  const trimmed = css.trim();
  const hex = /^#([0-9a-f]+)$/i.exec(trimmed);
  if (hex) {
    const h = hex[1];
    if (h.length === 6 || h.length === 8) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
      };
    }
  }
  const m = /rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+%?))?\s*\)/i.exec(trimmed);
  if (!m) throw new Error(`Cannot parse CSS colour: ${css}`);
  const alphaRaw = m[4];
  const a = alphaRaw === undefined
    ? 1
    : alphaRaw.endsWith("%")
      ? parseFloat(alphaRaw) / 100
      : parseFloat(alphaRaw);
  return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a };
}

function rgbToHex({ r, g, b }: Pick<Rgba, "r" | "g" | "b">): string {
  return "#" + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, "0")).join("");
}

function over(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a;
  return {
    r: a * fg.r + (1 - a) * bg.r,
    g: a * fg.g + (1 - a) * bg.g,
    b: a * fg.b + (1 - a) * bg.b,
    a: 1,
  };
}

function luminance(c: Pick<Rgba, "r" | "g" | "b">): number {
  const [r, g, b] = [c.r, c.g, c.b].map((v) => {
    const x = v / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrastRatio(a: Pick<Rgba, "r" | "g" | "b">, b: Pick<Rgba, "r" | "g" | "b">): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

async function readRootTokens(page: Page) {
  return page.locator("html").evaluate((el) => {
    const cs = getComputedStyle(el);
    const get = (k: string) => cs.getPropertyValue(k).trim();
    return {
      themeAttr: el.getAttribute("data-theme"),
      lookAttr: el.getAttribute("data-look"),
      page: get("--page"),
      desk: get("--desk"),
      paper: get("--paper"),
      surface: get("--surface"),
      line: get("--line"),
      text: get("--text"),
      muted: get("--muted"),
      pageText: get("--page-text"),
      pageMuted: get("--page-muted"),
      commentHl: get("--comment-hl"),
      commentHlSelected: get("--comment-hl-selected"),
    };
  });
}

async function measureSheetContrast(page: Page) {
  const raw = await page.evaluate(() => {
    const paper = document.querySelector(".is-paged .editor-paper") as HTMLElement | null;
    const sheet = document.querySelector(".is-paged .page-sheet") as HTMLElement | null;
    const paged = document.querySelector(".is-paged") as HTMLElement | null;
    if (!paper || !sheet || !paged) throw new Error("Expected paged editor elements");

    const probe = (parent: HTMLElement, cssText: string) => {
      const el = document.createElement("span");
      el.style.cssText = cssText;
      el.textContent = "Probe";
      parent.appendChild(el);
      const cs = getComputedStyle(el);
      const out = { color: cs.color, bg: cs.backgroundColor };
      el.remove();
      return out;
    };

    const pageBg = getComputedStyle(sheet).backgroundColor;
    const deskBg = getComputedStyle(paged).backgroundColor;
    const pageText = probe(paper, "color: var(--page-text, var(--text));");
    const pageMuted = probe(paper, "color: var(--page-muted, var(--muted));");
    const deskMuted = probe(paged, "color: var(--muted);");
    const hl = probe(paper, "color: var(--page-text, var(--text)); background-color: var(--comment-hl);");
    const hlSelected = probe(paper, "color: var(--page-text, var(--text)); background-color: var(--comment-hl-selected);");

    return { pageBg, deskBg, pageText, pageMuted, deskMuted, hl, hlSelected };
  });

  const pageBg = parseColor(raw.pageBg);
  const deskBg = parseColor(raw.deskBg);
  const pageText = parseColor(raw.pageText.color);
  const pageMuted = parseColor(raw.pageMuted.color);
  const deskMuted = parseColor(raw.deskMuted.color);
  const hlOverPage = over(parseColor(raw.hl.bg), pageBg);
  const hlSelOverPage = over(parseColor(raw.hlSelected.bg), pageBg);

  return {
    pageHex: rgbToHex(pageBg),
    deskHex: rgbToHex(deskBg),
    textOnPage: contrastRatio(pageText, pageBg),
    mutedOnPage: contrastRatio(pageMuted, pageBg),
    mutedOnDesk: contrastRatio(deskMuted, deskBg),
    textOnHl: contrastRatio(pageText, hlOverPage),
    textOnHlSelected: contrastRatio(pageText, hlSelOverPage),
  };
}

for (const mode of [
  { name: "System dark (colorScheme dark, no data-theme)", scheme: "dark" as const, appearance: null },
  { name: "Explicit dark theme (data-theme=\"dark\")", scheme: "light" as const, appearance: { theme: "dark" } },
]) {
  test(`${mode.name}: page is lighter than desk and tokens keep their values`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode.scheme });
    if (mode.appearance) {
      await page.addInitScript((a) => localStorage.setItem("folio.workspace.appearance", JSON.stringify(a)), mode.appearance);
    }
    await create(page, `Dark tokens ${mode.scheme}`);
    await setPageView(page, true);

    const tokens = await readRootTokens(page);
    if (mode.appearance) expect(tokens.themeAttr).toBe("dark");
    else expect(tokens.themeAttr).toBeNull();

    expect(tokens.page).toBe("#232327");
    expect(tokens.desk).toBe("#161618");
    expect(tokens.paper).toBe("#202023");
    expect(tokens.surface).toBe("#28282c");
    expect(tokens.line).toBe("#404046");
    expect(tokens.text).toBe("#ededf0");
    expect(tokens.muted).toBe("#a5a5af");

    const sheetLum = luminance(parseColor(await page.locator(".is-paged .page-sheet").first().evaluate((el) => getComputedStyle(el).backgroundColor)));
    const deskLum = luminance(parseColor(await page.locator(".is-paged").first().evaluate((el) => getComputedStyle(el).backgroundColor)));
    expect(sheetLum).toBeGreaterThan(deskLum);
  });
}

test("Night, High contrast and Keep the page white in dark mode keep their own values", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  const cases = [
    { name: "Night", settings: { "look.id": "night" }, pageHex: "#1a1d25", deskHex: "#0e1014", pageText: "", pageMuted: "" },
    { name: "High contrast", settings: { "look.id": "high-contrast" }, pageHex: "#000000", deskHex: "#1f1f1f", pageText: "", pageMuted: "" },
    { name: "Keep the page white in dark mode", settings: { "look.id": "default", "page.whiteInDark": true }, pageHex: "#ffffff", deskHex: "#161618", pageText: "#1d1d1f", pageMuted: "#6e6e73" },
  ];
  for (const c of cases) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, colorScheme: "dark" });
    const page = await context.newPage();
    try {
      await page.addInitScript((s) => localStorage.setItem("folio.workspace.settings", JSON.stringify(s)), c.settings);
      await create(page, c.name);
      await setPageView(page, true);
      const tokens = await readRootTokens(page);
      expect(tokens.page, c.name).toBe(c.pageHex);
      expect(tokens.desk, c.name).toBe(c.deskHex);
      if (c.name === "Night") expect(luminance(parseColor(tokens.page))).toBeGreaterThan(luminance(parseColor(tokens.desk)));
      if (c.pageText) expect(tokens.pageText, c.name).toBe(c.pageText);
      if (c.pageMuted) expect(tokens.pageMuted, c.name).toBe(c.pageMuted);
    } finally {
      await context.close();
    }
  }
});

const CONTRAST_MODES: {
  name: string;
  scheme: "light" | "dark";
  appearance?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}[] = [
  { name: "default-system-dark", scheme: "dark" },
  { name: "default-data-theme-dark", scheme: "light", appearance: { theme: "dark" } },
  { name: "white-in-dark", scheme: "dark", settings: { "page.whiteInDark": true } },
  { name: "paper", scheme: "dark", settings: { "look.id": "paper" } },
  { name: "sepia", scheme: "dark", settings: { "look.id": "sepia" } },
  { name: "night-light", scheme: "light", settings: { "look.id": "night" } },
  { name: "night-dark", scheme: "dark", settings: { "look.id": "night" } },
  { name: "high-contrast-light", scheme: "light", settings: { "look.id": "high-contrast" } },
  { name: "high-contrast-dark", scheme: "dark", settings: { "look.id": "high-contrast" } },
];

test("text, --page-muted, --muted on desk, and comment highlights stay >= 4.5:1 across all looks", async ({ browser }, testInfo) => {
  const baseURL = testInfo.project.use.baseURL!;
  const report: Record<string, Awaited<ReturnType<typeof measureSheetContrast>>> = {};

  for (const mode of CONTRAST_MODES) {
    const context = await browser.newContext({ baseURL, viewport: { width: 1440, height: 900 }, colorScheme: mode.scheme });
    const page = await context.newPage();
    try {
      await page.addInitScript(({ appearance, settings }) => {
        if (appearance) localStorage.setItem("folio.workspace.appearance", JSON.stringify(appearance));
        if (settings) localStorage.setItem("folio.workspace.settings", JSON.stringify(settings));
      }, { appearance: mode.appearance ?? null, settings: mode.settings ?? null });
      await create(page, `Contrast ${mode.name}`);
      await setPageView(page, true);
      const m = await measureSheetContrast(page);
      report[mode.name] = m;
      expect.soft(m.textOnPage, `${mode.name} textOnPage`).toBeGreaterThanOrEqual(4.5);
      expect.soft(m.mutedOnPage, `${mode.name} mutedOnPage`).toBeGreaterThanOrEqual(4.5);
      expect.soft(m.mutedOnDesk, `${mode.name} mutedOnDesk`).toBeGreaterThanOrEqual(4.5);
      expect.soft(m.textOnHl, `${mode.name} textOnHl`).toBeGreaterThanOrEqual(4.5);
      expect.soft(m.textOnHlSelected, `${mode.name} textOnHlSelected`).toBeGreaterThanOrEqual(4.5);
    } finally {
      await context.close();
    }
  }
  console.log("F9_CONTRAST_REPORT=" + JSON.stringify(report));
});

// A hand-written look may set --paper and --surface only: its page and desk must follow them in
// dark mode too, and leave nothing behind when another look is chosen.
for (const mode of [
  { name: "System dark", scheme: "dark" as const, appearance: null },
  { name: "Explicit dark theme", scheme: "light" as const, appearance: { theme: "dark" } },
]) {
  test(`${mode.name}: a look with --paper and no --page keeps its page colour and leaves none behind`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: mode.scheme });
    await page.addInitScript((appearance) => {
      const look = { id: "mine", name: "Mine", base: "auto", tokens: { "--paper": "#fffaf0", "--surface": "#f0e8d8", "--text": "#302010" } };
      localStorage.setItem("folio.workspace.looks", JSON.stringify([look]));
      localStorage.setItem("folio.workspace.settings", JSON.stringify({ "look.id": "mine" }));
      if (appearance) localStorage.setItem("folio.workspace.appearance", JSON.stringify(appearance));
    }, mode.appearance);
    await create(page, "Hand-written look");
    await setPageView(page, true);

    const mine = await measureSheetContrast(page);
    expect.soft(mine.textOnPage).toBeGreaterThanOrEqual(4.5);
    expect.soft(mine.pageHex).toBe("#fffaf0");
    expect.soft(mine.deskHex).toBe("#f0e8d8");

    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.locator('.dropdown-button[aria-label="Look"]').click();
    await page.getByRole("option", { name: "Default", exact: true }).click();

    await expect(page.locator("html")).toHaveAttribute("data-look", "default");
    const inline = await page.evaluate(() => [document.documentElement.style.getPropertyValue("--page"), document.documentElement.style.getPropertyValue("--desk")]);
    expect(inline).toEqual(["", ""]);
    const back = await measureSheetContrast(page);
    expect(back.pageHex).toBe("#232327");
    expect(back.deskHex).toBe("#161618");
  });
}

test("dark mode 2560x1440: writer (Page & Continuous), split, Read, Bibliography, PDF viewer, caret, selection and find marks", async ({ page }, testInfo: TestInfo) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  await page.emulateMedia({ colorScheme: "dark" });

  await create(page, "Dark mode inspection");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.fill("Alpha lantern beta. Another lantern line for contrast and selection checks.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

  // Add a second section for split view
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "New section", exact: true }).first().click();
  const dialog = page.getByRole("dialog");
  if (await dialog.waitFor({ timeout: 2000 }).then(() => true, () => false)) {
    await page.getByLabel("Title", { exact: true }).fill("Chapter two");
    await page.getByRole("button", { name: /^(Save|Create)$/, exact: true }).click();
    await expect(dialog).toHaveCount(0);
  }
  await editor.fill("Second section text for split view and Read mode.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });

  // Add a source + PDF + cite in first section so Bibliography & Read & PDF viewer have real content
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-main').first().click();
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Dark Paper Study");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "Dark Paper Study" });
  const pdfPages = [["Page 1", "Plain text on page 1."], ["Page 2", "Here is lantern on page 2."]];
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "study.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf(pdfPages)),
  });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("study.pdf", { exact: true })).toBeVisible();
  await editor.click();
  await source.getByRole("button", { name: "Cite here" }).click();
  await expect(editor.getByRole("button", { name: "Edit footnote 1" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Footnote text" })).toBeVisible();
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-panel")).toHaveCount(0);

  // 1. Writer Page view with Find marks + caret/selection check
  await setPageView(page, true);
  await editor.click({ position: { x: 10, y: 10 } });
  await expect(editor).toBeFocused();
  await page.keyboard.press("ControlOrMeta+f");
  const findBox = page.getByRole("textbox", { name: "Find", exact: true });
  await expect(findBox).toBeVisible();
  await findBox.fill("lantern");
  await expect(page.locator(".writer .find-match")).toHaveCount(2);
  await expect(page.locator(".writer .find-match.find-current")).toHaveCount(1);

  const writerMetrics = await page.evaluate(() => {
    const sheet = document.querySelector(".is-paged .page-sheet") as HTMLElement;
    const paged = document.querySelector(".is-paged") as HTMLElement;
    const surface = document.querySelector(".is-paged .writing-surface") as HTMLElement;
    const match = document.querySelector(".writer .find-match:not(.find-current)") as HTMLElement;
    const current = document.querySelector(".writer .find-match.find-current") as HTMLElement;
    const htmlCs = getComputedStyle(document.documentElement);
    return {
      pageBg: getComputedStyle(sheet).backgroundColor,
      deskBg: getComputedStyle(paged).backgroundColor,
      textColor: getComputedStyle(surface).color,
      caretColor: getComputedStyle(surface).caretColor,
      matchBg: getComputedStyle(match).backgroundColor,
      matchColor: getComputedStyle(match).color,
      currentBg: getComputedStyle(current).backgroundColor,
      currentColor: getComputedStyle(current).color,
      selectionToken: htmlCs.getPropertyValue("--selection").trim(),
    };
  });
  expect(rgbToHex(parseColor(writerMetrics.pageBg))).toBe("#232327");
  expect(rgbToHex(parseColor(writerMetrics.deskBg))).toBe("#161618");
  expect(contrastRatio(parseColor(writerMetrics.textColor), parseColor(writerMetrics.pageBg))).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(parseColor(writerMetrics.caretColor), parseColor(writerMetrics.pageBg))).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(parseColor(writerMetrics.matchColor), parseColor(writerMetrics.matchBg))).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(parseColor(writerMetrics.currentColor), parseColor(writerMetrics.currentBg))).toBeGreaterThanOrEqual(4.5);
  expect(contrastRatio(parseColor(writerMetrics.textColor), parseColor(writerMetrics.selectionToken))).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: testInfo.outputPath("writer-page-2560x1440-dark.png") });

  await page.keyboard.press("Escape");
  await expect(page.locator(".find-bar")).toHaveCount(0);
  await editor.click({ position: { x: 10, y: 10 } });
  await page.keyboard.press("ControlOrMeta+a");
  await page.screenshot({ path: testInfo.outputPath("writer-selection-2560x1440-dark.png") });
  await page.keyboard.press("ArrowRight");

  // 2. Writer Continuous view
  await setPageView(page, false);
  const contContrast = await page.evaluate(() => {
    const surface = document.querySelector(".is-continuous .writing-surface") as HTMLElement;
    const ws = document.querySelector(".workspace") as HTMLElement;
    return { fg: getComputedStyle(surface).color, bg: getComputedStyle(ws).backgroundColor };
  });
  expect(contrastRatio(parseColor(contContrast.fg), parseColor(contContrast.bg))).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: testInfo.outputPath("writer-continuous-2560x1440-dark.png") });

  // 3. Split view (Page view)
  await setPageView(page, true);
  await showTuckedSidebar(page);
  const secondRow = page.locator('.sidebar-group[data-group="manuscript"] .entry-row').nth(1);
  await secondRow.hover();
  await secondRow.getByRole("button", { name: /^Open .* beside$/ }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.screenshot({ path: testInfo.outputPath("split-2560x1440-dark.png") });
  await page.locator(".split-close").last().click();
  await expect(page.locator(".split-pane")).toHaveCount(1);

  // 4. Read (Page view & Continuous)
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const read = page.locator(".manuscript-read");
  await expect(read.locator(".page-sheet").first()).toBeVisible();
  const readPageContrast = await read.evaluate((el) => ({
    desk: getComputedStyle(el).backgroundColor,
    page: getComputedStyle(el.querySelector(".page-sheet")!).backgroundColor,
    fg: getComputedStyle(el.querySelector(".writing-surface p")!).color,
  }));
  expect(rgbToHex(parseColor(readPageContrast.desk))).toBe("#161618");
  expect(rgbToHex(parseColor(readPageContrast.page))).toBe("#232327");
  expect(contrastRatio(parseColor(readPageContrast.fg), parseColor(readPageContrast.page))).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: testInfo.outputPath("read-page-2560x1440-dark.png") });

  await read.getByRole("checkbox", { name: "Page view" }).uncheck();
  await expect(read.locator(".page-sheet")).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath("read-continuous-2560x1440-dark.png") });
  await read.getByRole("checkbox", { name: "Page view" }).check();

  // 5. Bibliography (always pages)
  await showTuckedSidebar(page);
  await page.locator('.sidebar-group[data-group="research"] .entry-main').filter({ hasText: /^Bibliography$/ }).click();
  const bib = page.locator(".bibliography-page");
  await expect(bib.locator(".page-sheet").first()).toBeVisible();
  const bibPageContrast = await bib.evaluate((el) => ({
    desk: getComputedStyle(el).backgroundColor,
    page: getComputedStyle(el.querySelector(".page-sheet")!).backgroundColor,
    fg: getComputedStyle(el.querySelector(".bibliography-entries p")!).color,
  }));
  expect(rgbToHex(parseColor(bibPageContrast.desk))).toBe("#161618");
  expect(rgbToHex(parseColor(bibPageContrast.page))).toBe("#232327");
  expect(contrastRatio(parseColor(bibPageContrast.fg), parseColor(bibPageContrast.page))).toBeGreaterThanOrEqual(4.5);
  await page.screenshot({ path: testInfo.outputPath("bibliography-page-2560x1440-dark.png") });

  // 6. PDF viewer beside writer
  await showTuckedSidebar(page);
  await page.locator('.sidebar-group[data-group="manuscript"] .entry-main').first().click();
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const srcOpen = page.locator(".source-item").filter({ hasText: "Dark Paper Study" });
  await srcOpen.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await srcOpen.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator('[role="region"][aria-label="PDF: study.pdf"]')).toBeVisible();
  await page.waitForFunction(() => {
    const draws = document.querySelectorAll(".pdf-page-draw canvas");
    return draws.length > 0 && Array.from(draws).every((c) => (c as HTMLCanvasElement).width > 0);
  });
  const pdfDesk = await page.locator(".pdf-scroll").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(rgbToHex(parseColor(pdfDesk))).toBe("#161618");
  await page.screenshot({ path: testInfo.outputPath("pdf-viewer-2560x1440-dark.png") });
});
