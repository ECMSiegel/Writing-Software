import { expect, test, type Page } from "@playwright/test";
import { runFromPalette } from "./helpers/documentSetup";
import { cssColour } from "./helpers/colour";
import { DAMAGED, projectWithPdf } from "./helpers/pdf";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";
import { ink } from "./layout-helpers";
import { create, drawnPng, setZoom, settle } from "./pages-helpers";
import { textPdf } from "../src/research/pdf/testPdfs";

// PIX: faults the reference pictures of 0.8.0 showed (Z4's list). Each case measures the screen; the colour
// cases read real pixels of a screenshot, not computed styles.

type Size = [number, number];
type Scheme = "light" | "dark";
const WIDE: Size = [2560, 1415];
const MID: Size = [1440, 900];
const STD: Size = [1240, 840];
const NARROW: Size = [850, 600];
const SCHEMES: Scheme[] = ["light", "dark"];

async function look(page: Page, [width, height]: Size, scheme: Scheme) {
  await page.setViewportSize({ width, height });
  await page.emulateMedia({ colorScheme: scheme });
  await page.mouse.move(2, 2);
  await settle(page);
  await page.waitForTimeout(250);
}

/** Each look of the sizes and schemes, handed to `check`. */
async function tour(page: Page, name: string, sizes: Size[], check: (label: string, size: Size) => Promise<void>, schemes: Scheme[] = SCHEMES) {
  for (const size of sizes) {
    for (const scheme of schemes) {
      await look(page, size, scheme);
      const label = `${name}-${size[0]}x${size[1]}-${scheme}`;
      await check(label, size);
    }
  }
}

// ---------- 1: the desk reaches the footer ----------

/** Device pixels of one screenshot, at window points. */
async function pixels(page: Page, points: { x: number; y: number }[]) {
  const shot = await drawnPng(page, await page.screenshot());
  return shot.evaluate((context, points) => {
    const k = context.canvas.width / window.innerWidth;
    return points.map((p) => Array.from(context.getImageData(Math.floor(p.x * k), Math.floor(p.y * k), 1, 1).data.slice(0, 3)));
  }, points);
}

const token = async (page: Page, name: string) => (await cssColour(page, `var(${name})`)).match(/[\d.]+/g)!.slice(0, 3).map(Number);

/** The lowest line of every scrolling desk on screen, beside the sheets and, where no sheet reaches, under them. */
async function deskPoints(page: Page) {
  return page.evaluate(() => {
    const out: { x: number; y: number }[] = [];
    const scrollers = [...document.querySelectorAll<HTMLElement>(".writer-scroll, .bibliography-page, .manuscript-read")]
      .filter((el) => el.getClientRects().length && el.querySelector(".page-sheet") && !el.closest(".offscreen"));
    for (const el of scrollers) {
      const r = el.getBoundingClientRect();
      const y = r.bottom - 4;
      const sheets = [...el.querySelectorAll<HTMLElement>(".page-sheet")].map((s) => s.getBoundingClientRect());
      const onSheet = (x: number) => sheets.some((s) => x >= s.left - 2 && x <= s.right + 2 && y >= s.top - 2 && y <= s.bottom + 2);
      const sheet = sheets[0]!;
      for (const x of [r.left + 3, sheet.left - 8, sheet.left + sheet.width / 2, sheet.right + 8, r.right - 30]) {
        if (x > r.left && x < r.right && !onSheet(x)) out.push({ x, y });
      }
    }
    return out;
  });
}

async function deskWrong(page: Page, label: string) {
  const points = await deskPoints(page);
  if (!points.length) return [`${label}: no point to read`];
  const desk = await token(page, "--desk");
  const found = await pixels(page, points);
  return found.flatMap((rgb, i) => rgb.every((v, c) => Math.abs(v - desk[c]!) <= 2)
    ? []
    : [`${label}: (${Math.round(points[i]!.x)}, ${Math.round(points[i]!.y)}) is ${rgb.join(",")}, the desk is ${desk.join(",")}`]);
}

/** Opens Snapshots & history from the sidebar and keeps one snapshot. */
async function takeSnapshot(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".sidebar").getByRole("button", { name: /^Snapshots & history/ }).click();
  await page.locator(".versions").getByRole("button", { name: "Take snapshot" }).click();
  const dialog = page.getByRole("dialog", { name: "Take snapshot" });
  await dialog.locator("input").first().fill("Kept");
  await dialog.getByRole("button", { name: /^(Save|Take snapshot)$/ }).click();
  await expect(page.locator(".version-item").first()).toBeVisible();
}

async function seedDesk(page: Page, floating: boolean, settings?: Record<string, unknown>) {
  await page.addInitScript(({ floating, settings }) => {
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating }));
    if (settings) localStorage.setItem("folio.workspace.settings", JSON.stringify(settings));
  }, { floating, settings });
  await seedSections(page, {
    count: 2,
    scroll: false,
    blocks: (i) => [
      { type: "heading", attrs: { level: 1 }, content: [{ type: "text", text: `Heading ${i + 1}` }] },
      { type: "paragraph", content: [{ type: "text", text: "A very short section." }] },
    ],
  });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.research = { ...project.research, sources: [{ id: "book", kind: "book", title: "Crossings", authors: ["Anne Reed"], year: "1994" }] };
    project.documentSettings = { ...project.documentSettings, bibliography: true };
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
  await expect(page.locator(".is-paged").first()).toBeVisible();
}

test("floating mode: the desk reaches the footer in every view", async ({ page }) => {
  test.setTimeout(240_000);
  const wrong: string[] = [];
  const check = (sizes: Size[], name: string) => tour(page, name, sizes, async (label) => { wrong.push(...(await deskWrong(page, label))); });
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedDesk(page, true);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
  await check([WIDE, STD], "f1-floating");

  await look(page, WIDE, "light");
  await setZoom(page, 50);
  await check([WIDE, STD], "f1-floating-zoomed-out");
  await look(page, STD, "light");
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);

  await look(page, WIDE, "light");
  await runFromPalette(page, "Scroll through sections");
  await expect(page.locator(".section-scroll")).toBeVisible();
  await check([WIDE, STD], "f1-floating-scroll-through");
  await look(page, WIDE, "light");
  await runFromPalette(page, "Scroll through sections");
  await expect(page.locator(".section-scroll")).toHaveCount(0);

  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2$/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await check([WIDE], "f1-floating-split");
  await look(page, WIDE, "light");
  await page.getByRole("button", { name: "Close right pane" }).click();

  await page.locator(".sidebar .entry-main").filter({ hasText: /^Bibliography$/ }).click();
  await expect(page.locator(".bibliography-page.is-page-view")).toBeVisible();
  await check([WIDE, STD], "f1-bibliography");

  await look(page, WIDE, "light");
  await runFromPalette(page, "Contents");
  await expect(page.getByRole("region", { name: "Contents" })).toBeVisible();
  await check([WIDE], "f1-contents");

  await look(page, WIDE, "light");
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 1$/ }).click();
  await takeSnapshot(page);
  await page.locator(".version-item").first().click();
  await expect(page.locator(".version-pages")).toBeVisible();
  await check([WIDE], "f1-version");

  expect(wrong).toEqual([]);
});

test("not floating: the desk reaches the footer", async ({ page }) => {
  const wrong: string[] = [];
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedDesk(page, false);
  await setZoom(page, 50);
  await tour(page, "f1-docked", [WIDE, STD], async (label) => { wrong.push(...(await deskWrong(page, label))); });
  expect(wrong).toEqual([]);
});

for (const id of ["paper", "night"]) {
  test(`floating mode, the ${id} look: the desk reaches the footer`, async ({ page }) => {
    const wrong: string[] = [];
    await page.setViewportSize({ width: 2560, height: 1415 });
    await seedDesk(page, true, { "look.id": id });
    await setZoom(page, 50);
    await tour(page, `f1-look-${id}`, [WIDE, STD], async (label) => { wrong.push(...(await deskWrong(page, label))); });
    expect(wrong).toEqual([]);
  });
}

// ---------- 2: the pane of a PDF that cannot be read ----------

/** Low in the pane, at its left, middle and right: what stands behind the message or the pages. */
async function paneWrong(page: Page, label: string, pane: string) {
  const box = (await page.locator(pane).boundingBox())!;
  const y = box.y + box.height - 12;
  const points = [box.x + 6, box.x + box.width / 2, box.x + box.width - 24].map((x) => ({ x, y }));
  const desk = await token(page, "--desk");
  return (await pixels(page, points)).flatMap((rgb) => rgb.every((v, c) => Math.abs(v - desk[c]!) <= 2)
    ? []
    : [`${label}: ${rgb.join(",")}, the desk is ${desk.join(",")}`]);
}

const RIGHT = '.split-pane[data-side="right"]';

/** The message starts where the pane's title starts. */
async function aligned(page: Page, label: string) {
  const title = await ink(page.locator(`${RIGHT} .split-pane-title`));
  const message = await ink(page.locator(`${RIGHT} .pdf-pane-loading, ${RIGHT} [role="alert"]`).first());
  return Math.abs(title.left - message.left) <= 1 ? [] : [`${label}: the title starts at ${title.left}, the message at ${message.left}`];
}

test("a PDF that cannot be read leaves its pane on the desk, its words under the title", async ({ page, browserName }) => {
  const wrong: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await (await projectWithPdf(page, "PDF pane", "damaged.pdf", DAMAGED)).click();
  await expect(page.locator(".pdf-pane-loading")).toContainText("This PDF could not be read", { timeout: 15_000 });
  // WebKit's own viewer paints the frame white for this file, whatever stands behind it: there the app's layer
  // under the frame is read.
  const frame = (opacity: string) => browserName === "webkit"
    ? page.locator("iframe.pdf-pane-frame").evaluate((el, opacity) => { (el as HTMLElement).style.opacity = opacity; }, opacity)
    : null;
  await tour(page, "f2-damaged", [WIDE, STD], async (label) => {
    await frame("0");
    wrong.push(...(await paneWrong(page, label, RIGHT)), ...(await aligned(page, label)));
    await frame("");
  });
  expect(wrong).toEqual([]);
});

test("a PDF that is not stored leaves its pane on the desk", async ({ page }) => {
  const wrong: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await projectWithPdf(page, "PDF pane", "gone.pdf", await textPdf([["Page one", "A line."]]));
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.research.sources[0].pdf.assetId = "0".repeat(64);
    localStorage.setItem(key, JSON.stringify(project));
    localStorage.setItem("folio.lastProject", project.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
  });
  await page.reload();
  await expect(page.locator(".project-tabs, nav").first()).toBeVisible();
  if (!(await page.locator(".writer-scroll").count())) await page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name: "PDF pane", exact: true }).click();
  await showTuckedSidebar(page);
  await page.locator(".sidebar .entry-main").filter({ hasText: /gone\.pdf/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(`${RIGHT} [role="alert"]`)).toContainText("not stored");
  await tour(page, "f2-missing", [WIDE, STD], async (label) => {
    wrong.push(...(await paneWrong(page, label, RIGHT)), ...(await aligned(page, label)));
  });
  expect(wrong).toEqual([]);
});

test("the PDF bar: the zoom percentage stands as far from the sun as the buttons stand from each other", async ({ page }) => {
  const wrong: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await (await projectWithPdf(page, "PDF pane", "read.pdf", await textPdf([["Page one", "A line of text."]]))).click();
  await expect(page.locator(".pdf-page-draw canvas").first()).toBeAttached();
  await tour(page, "f3-pdfbar", [WIDE, MID, STD, NARROW], async (label) => {
    const fit = (await page.locator('.pdf-toolbar button[aria-label="Fit width"] svg').boundingBox())!;
    const sun = (await page.locator(".pdf-toolbar .pdf-brightness svg").boundingBox())!;
    const percent = await ink(page.locator(".pdf-toolbar .pdf-zoom-percent"));
    const between = sun.x - (fit.x + fit.width);
    const after = percent.left - (sun.x + sun.width);
    if (Math.abs(after - between) > 1) wrong.push(`${label}: buttons ${between.toFixed(1)} apart, the percentage ${after.toFixed(1)}`);
  }, ["light"]);
  expect(wrong).toEqual([]);
});

// ---------- 5: the footer of a paused split ----------

const PAUSED = "Scrolling through sections is paused while more than one pane is open";

async function footers(page: Page, label: string) {
  return page.evaluate(([label, words]) => {
    const out: string[] = [];
    const bars = [...document.querySelectorAll<HTMLElement>(".split-pane .pane-footer")];
    const heights = bars.map((bar) => bar.getBoundingClientRect().height);
    // Three panes of an 850 px window are narrower than their counts alone, which stay whole: two lines there.
    const fits = bars.every((bar) => {
      const style = getComputedStyle(bar);
      const counts = [...bar.querySelectorAll<HTMLElement>(":scope > span")].filter((s) => !s.textContent!.startsWith("Scrolling"));
      const need = counts.reduce((sum, s) => sum + s.getBoundingClientRect().width, (counts.length - 1) * parseFloat(style.columnGap));
      return need <= bar.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
    });
    if (heights.some((h) => Math.abs(h - heights[0]!) > 0.5 || (fits && Math.abs(h - 32) > 0.5))) out.push(`${label}: footer heights ${heights.join(", ")}`);
    if (!fits && !label.includes("three-panes-850")) out.push(`${label}: the counts alone do not fit`);
    for (const bar of bars) {
      for (const span of bar.querySelectorAll<HTMLElement>(":scope > span")) {
        const paused = span.textContent!.startsWith("Scrolling");
        if (paused && span.textContent !== words) out.push(`${label}: says "${span.textContent}"`);
        const r = span.getBoundingClientRect();
        const b = bar.getBoundingClientRect();
        if (r.height > 22) out.push(`${label}: "${span.textContent}" takes ${r.height} px of height`);
        if (r.left < b.left - 0.5 || r.right > b.right + 0.5) out.push(`${label}: "${span.textContent}" stands outside its footer`);
        if (!paused && span.scrollWidth > span.clientWidth + 0.5 && span.clientWidth > 0) out.push(`${label}: "${span.textContent}" is cut`);
      }
    }
    return out;
  }, [label, PAUSED] as const);
}

test("the paused line keeps the footer one line high, with two panes and with three", async ({ page }) => {
  const wrong: string[] = [];
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 3, scroll: true });
  await showTuckedSidebar(page);
  const row = (n: number) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^Section ${n}$`) });
  await row(2).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const sizes: Size[] = [WIDE, MID, STD, NARROW];
  await tour(page, "f5-two-panes", sizes, async (label) => { wrong.push(...(await footers(page, label))); }, ["light"]);
  await look(page, WIDE, "light");
  await row(3).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await tour(page, "f5-three-panes", sizes, async (label) => { wrong.push(...(await footers(page, label))); }, ["light"]);
  expect(wrong).toEqual([]);

  // Cut, it shows whole in the app's tip: by pointer rest, and by keyboard focus.
  await look(page, STD, "light");
  const line = page.locator('.split-pane[data-side="left"] .pane-footer > span').filter({ hasText: "Scrolling" });
  expect(await line.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  await line.hover();
  await expect(page.getByRole("tooltip")).toHaveText(PAUSED);
  await page.mouse.move(2, 2);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  // A real Tab onto the line: away with Tab, back with Shift+Tab (WebKit: with Option, as macOS has it). The other
  // way round goes into the page, where Tab indents.
  const tab = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";
  await line.focus();
  await page.keyboard.press(tab);
  await expect(line).not.toBeFocused();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(line).toBeFocused();
  await expect(page.getByRole("tooltip")).toHaveText(PAUSED);
  await expect(line).toHaveAccessibleDescription(PAUSED);

  // In Focus mode the line is no Tab stop: what follows it leads past it.
  await page.locator(".split-pane").nth(1).locator(".split-close").focus();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(line).toBeFocused();
  await runFromPalette(page, "Focus mode");
  await page.locator(".split-pane").nth(1).locator(".split-close").focus();
  await page.keyboard.press(`Shift+${tab}`);
  await expect(line).not.toBeFocused();
  await expect(line).toHaveText(PAUSED);
});

// ---------- 11: the empty page with comments ----------

test("empty page with comments: the button and the cards share their edges", async ({ page }) => {
  const wrong: string[] = [];
  await page.addInitScript(() => ((window as unknown as { __COMMENT_VIEW_TEST__: boolean }).__COMMENT_VIEW_TEST__ = true));
  await page.setViewportSize({ width: 1440, height: 900 });
  await seedSections(page, { count: 1 });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    project.annotations = [{ id: "gone", entryId: "gone", quote: "the words it was on", text: "A comment of a section that is gone, long enough to wrap onto a second line of its card.", resolved: false, createdAt: "2026-12-16T00:00:00.000Z", kind: "comment" }];
    project.entries = [];
    project.order = [];
    localStorage.setItem(key, JSON.stringify(project));
  });
  await page.reload();
  const button = page.getByRole("button", { name: "Create a section" });
  await expect(button).toBeVisible();
  const plain = (await button.boundingBox())!.width;
  await page.evaluate(() => (window as unknown as { __commentView: { setOn(on: boolean): void } }).__commentView.setOn(true));
  await page.getByRole("button", { name: /^From deleted sections/ }).click();
  const card = page.locator(".comments-alone section.comment-card");
  await expect(card).toBeVisible();
  await tour(page, "f11-empty", [WIDE, STD], async (label) => {
    const b = (await button.boundingBox())!;
    const c = (await card.boundingBox())!;
    if (Math.abs(b.x - c.x) > 0.5 || Math.abs(b.x + b.width - c.x - c.width) > 0.5) wrong.push(`${label}: button ${b.x}..${b.x + b.width}, card ${c.x}..${c.x + c.width}`);
    // A card wide, or as wide as the button was: a long comment must not widen the column, and the button with it.
    if (c.width > Math.max(280, plain) + 0.5) wrong.push(`${label}: the comment widened the column to ${c.width}`);
  }, ["light"]);
  expect(wrong).toEqual([]);
  // With the comments closed again the button is as it was.
  await page.evaluate(() => (window as unknown as { __commentView: { setOn(on: boolean): void } }).__commentView.setOn(false));
  expect((await button.boundingBox())!.width).toBe(plain);
});

// ---------- 12: the rows of "Citations and notes" ----------

test("Research: with the longest answers too, the citation rows break all in one way at every panel width", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Citations");
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const rules = page.getByRole("button", { name: "Citation rules", exact: true });
  if ((await rules.getAttribute("aria-expanded")) === "false") await rules.click();
  await page.getByLabel("Use repeat citation rules", { exact: true }).check();
  const pick = async (row: string, option: string) => {
    await page.locator(".research-panel .field-row").filter({ hasText: row }).locator(".dropdown-button").click();
    await page.getByRole("option", { name: option }).click();
  };
  await pick("Note numbering", "Restart each section");
  await pick("Full citation again", "In each section");
  const mixed = await page.evaluate(() => {
    const aside = document.querySelector<HTMLElement>(".research-aside")!;
    const out: string[] = [];
    const seen = new Set<boolean>();
    for (const scale of ["1", "0.9"]) for (let width = 260; width <= 420; width += 2) {
      document.documentElement.style.setProperty("--type-scale", scale); // Settings > Text size
      for (const p of ["width", "min-width", "flex-basis"]) aside.style.setProperty(p, `${width}px`, "important");
      for (const list of document.querySelectorAll(".research-panel .field-list")) {
        const broken = [...list.querySelectorAll(".field-row")].map((row) =>
          row.querySelector(".dropdown-button")!.getBoundingClientRect().top >= row.firstElementChild!.getBoundingClientRect().bottom - 1);
        broken.forEach((b) => seen.add(b));
        if (new Set(broken).size > 1) out.push(`text ${scale}, panel ${width}: rows broken ${broken.join(" ")}`);
      }
    }
    if (seen.size !== 2) out.push("only one way was seen, nothing was measured");
    return out;
  });
  expect(mixed).toEqual([]);
});

// ---------- 13: Snapshots & history ----------

test("Snapshots & history: title, tabs, help, Take snapshot and the versions share one edge", async ({ page }) => {
  const wrong: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Edges");
  await showTuckedSidebar(page);
  await page.locator(".sidebar").getByRole("button", { name: /^Snapshots & history/ }).click();
  const hint = page.locator(".versions").getByText("Take a snapshot before taking a new direction.");
  const none = (await ink(hint)).left - (await ink(page.locator(".versions h2"))).left;
  if (Math.abs(none) > 1.5) wrong.push(`with no snapshot yet: the hint starts ${none} px in`);
  await page.locator(".versions").getByRole("button", { name: /^Close/ }).click();
  await takeSnapshot(page);
  await expect(page.locator(".version-item")).toHaveCount(1);
  await tour(page, "f13-history", [WIDE, STD], async (label) => {
    const title = (await ink(page.locator(".versions h2"))).left;
    const edges = {
      tabs: (await ink(page.locator(".version-tabs button").first())).left,
      help: (await ink(page.locator(".versions .panel-help"))).left,
      take: (await page.locator(".versions .cluster button svg, .versions button.row:not(.version-item) svg").first().boundingBox())!.x,
      version: (await page.locator(".version-item svg").boundingBox())!.x,
    };
    for (const [name, left] of Object.entries(edges)) if (Math.abs(left - title) > 1.5) wrong.push(`${label}: ${name} at ${left}, title at ${title}`);
  }, ["light"]);
  expect(wrong).toEqual([]);
});

test("Document setup at 260 px: a box or list on its own line takes the whole line", async ({ page }) => {
  const wrong: string[] = [];
  await page.addInitScript(() => localStorage.setItem("personal-word.asidePanelWidth", "260"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Setup");
  await page.getByRole("button", { name: "Document setup" }).first().click();
  const panel = page.locator(".research-aside[aria-label='Document setup']");
  await expect(panel).toBeVisible();
  await tour(page, "r5-setup", [STD], async (label) => {
    const rows = await panel.locator(".field-row").evaluateAll((rows) => rows.filter((row) => row.getClientRects().length).map((row) => {
      const name = row.firstElementChild!;
      const control = row.lastElementChild!;
      const box = row.getBoundingClientRect();
      const c = control.getBoundingClientRect();
      return {
        text: name.textContent!,
        stretches: control.matches("input:not([type=checkbox]), .dropdown"),
        alone: c.top >= name.getBoundingClientRect().bottom - 1,
        short: Math.round(box.right - parseFloat(getComputedStyle(row).paddingRight) - c.right),
      };
    }));
    if (!rows.some((row) => row.alone && row.stretches)) wrong.push(`${label}: no row is broken, nothing was measured`);
    for (const row of rows) if (row.alone && row.short > 1) wrong.push(`${label}: "${row.text}" ends ${row.short} px short`);
  }, ["light"]);
  expect(wrong).toEqual([]);
});

test("the PDF bar: room under its last row, and Find's words are whole", async ({ page }) => {
  const wrong: string[] = [];
  await page.setViewportSize({ width: 1440, height: 900 });
  await (await projectWithPdf(page, "PDF pane", "two.pdf", await textPdf([["Page one", "A line."], ["Page two", "A line."]]))).click();
  await expect(page.locator(".pdf-toolbar")).toBeVisible();
  await tour(page, "r6-pdfbar", [WIDE, MID, STD], async (label) => {
    const found = await page.locator(".pdf-toolbar").evaluate((bar) => {
      const boxes = [...bar.querySelectorAll<HTMLElement>("button, input")].map((el) => el.getBoundingClientRect());
      const top = bar.getBoundingClientRect().top;
      const line = bar.getBoundingClientRect().bottom - 1;
      const input = bar.querySelector<HTMLInputElement>(".pdf-find-input")!;
      const style = getComputedStyle(input);
      const context = document.createElement("canvas").getContext("2d")!;
      context.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      return {
        over: Math.min(...boxes.map((b) => b.top)) - top,
        under: line - Math.max(...boxes.map((b) => b.bottom)),
        words: context.measureText(input.placeholder).width,
        room: input.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
        rows: new Set(boxes.map((b) => Math.round((b.top + b.height / 2) / 8))).size,
      };
    });
    if (found.under < 3.5) wrong.push(`${label}: ${found.under.toFixed(1)} px under the last row (${found.over.toFixed(1)} over the first)`);
    if (found.words > found.room) wrong.push(`${label}: the words are ${found.words.toFixed(1)} px in ${found.room.toFixed(1)}`);
  }, ["light"]);
  expect(wrong).toEqual([]);
});
