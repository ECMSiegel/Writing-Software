import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { SURFACES, settle } from "./helpers/galleryStates";
import { setPageView } from "./pages-helpers";
import { openSettings, showTuckedSidebar } from "./helpers/settings";
import { countTabStops, formatBarContentWidth } from "./helpers/baselineMeasures";
import { textPdf } from "../src/research/pdf/testPdfs";

// Writing Software 0.7.0, card W0-B: the before-pictures and the counts of the untouched tree.
// Only runs with W07_BASELINE=1 (the other runs skip every case):
//   W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/w07-baseline.spec.ts --trace off --output <folder>
// Writes into this test's own output folder: <scene>-<w>x<h>-<scheme>.png (72), manifest.json (one record
// per picture, setup apart from observations) and measures.json (tab stops, formatting bar width).
// Every picture gets its own browser context, so no setting is inherited. Isolated browser storage only.

const SURFACE_SCENES = ["projects", "editor-sidebar", "read-manuscript", "split-view"];
const SURFACE_SIZES: [number, number][] = [
  [850, 600],
  [900, 700],
  [1240, 840],
  [1280, 800],
  [1600, 1000],
  [2560, 1415],
];
const COMBINED_SCENES = ["research-source", "pdf-beside", "settings-writing", "find-replace"];
const COMBINED_SIZES: [number, number][] = [
  [850, 600],
  [1240, 840],
  [2560, 1415],
];
const SCHEMES = ["light", "dark"] as const;
type Scheme = (typeof SCHEMES)[number];

const groupTitle = (page: Page, name: string) =>
  page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) });

// ---------- combined scenes (set-up copied from the specs named beside each) ----------

/** tests/fp-research-rail.spec.ts addSources: sources through the CSL JSON import. */
async function importSources(page: Page, count: number) {
  const items = Array.from({ length: count }, (_, i) => ({
    id: `s${i}`,
    type: "book",
    title: `Source number ${i + 1}`,
    author: [{ family: `Author${i + 1}`, given: "A." }],
    publisher: "Press",
    "publisher-place": "Place",
    issued: { "date-parts": [[2000 + (i % 20)]] },
  }));
  await page.getByRole("button", { name: "Import file", exact: true }).click();
  await page.locator('input[aria-label^="Zotero"]').setInputFiles({
    name: "many.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(items)),
  });
  await page.getByRole("button", { name: "Add sources" }).click();
  await expect(page.locator("[data-research-row]")).toHaveCount(count);
}

const PHRASE = "the red lantern";
const PDF_PAGES = Array.from({ length: 12 }, (_, i) =>
  i === 1 || i === 4 || i === 8 ? [`Page ${i + 1}`, `Here is ${PHRASE} on this page.`] : [`Page ${i + 1}`, "Plain filler text only."],
);

type Extra = Record<string, unknown>;

const COMBINED: Record<string, (page: Page) => Promise<Extra>> = {
  // Research open (aside) beside a pinned sidebar, seven sources, the last one open and filled in, the panel scrolled to its foot.
  // Set-up from tests/fp-research-rail.spec.ts (importSources), the "research-source" surface of galleryStates.ts (manual form).
  "research-source": async (page) => {
    await openProjectWithEntry(page, "Gallery project");
    await showTuckedSidebar(page);
    const pin = page.getByRole("button", { name: "Pin sidebar", exact: true });
    if (await pin.count()) await pin.click();
    await expect(page.getByRole("button", { name: "Unpin sidebar", exact: true })).toBeVisible();
    await showTuckedSidebar(page);
    await groupTitle(page, "Research").click();
    await expect(page.locator(".research-panel")).toBeVisible();
    await importSources(page, 6);
    await expect(page.getByText("Selected sources added.")).toHaveCount(0, { timeout: 20_000 });
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel("Title", { exact: true }).fill("Interior Chinatown");
    await page.getByLabel("Authors", { exact: true }).fill("Charles Yu");
    await page.getByLabel("Publisher", { exact: true }).fill("Pantheon Books");
    await page.getByLabel("Year", { exact: true }).fill("2020");
    const target = page.locator(".source-item").filter({ hasText: "Interior Chinatown" });
    await expect(target).toBeVisible();
    await expect(page.getByLabel("Year", { exact: true })).toHaveValue("2020");
    await settle(page);
    // The form has grown by now; scroll every scrolling part of the panel to its foot, twice, so a late reflow cannot leave it short.
    let offset = { scrollersMoved: 0 };
    for (let pass = 0; pass < 2; pass++) {
      offset = await page.evaluate(() => {
        const panel = document.querySelector<HTMLElement>(".research-panel");
        const aside = panel?.closest<HTMLElement>(".research-aside") ?? null;
        const scrollers = [aside, panel, ...Array.from(panel?.querySelectorAll<HTMLElement>("*") ?? [])].filter(
          (el): el is HTMLElement => !!el && el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY),
        );
        for (const el of scrollers) el.scrollTop = el.scrollHeight;
        return { scrollersMoved: scrollers.length };
      });
      await page.waitForTimeout(200);
    }
    return { sources: 7, openSource: "Interior Chinatown", requestedOffset: "foot of the panel", focusAction: "typed the Year field", ...offset };
  },
  // A source PDF beside the writing, the phrase found so the count shows.
  // Set-up from tests/pv-find.spec.ts (projectWithPdf, findPhrase).
  "pdf-beside": async (page) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill("Gallery project");
    await page.getByRole("button", { name: "Create", exact: true }).click();
    await showTuckedSidebar(page);
    await groupTitle(page, "Research").click();
    await expect(page.locator(".research-panel")).toBeVisible();
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel("Title", { exact: true }).fill("A local source");
    await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
    await page.getByLabel("Year", { exact: true }).fill("2026");
    const source = page.locator(".source-item").filter({ hasText: "A local source" });
    await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
      name: "find.pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await textPdf(PDF_PAGES)),
    });
    await source.locator("details.source-more").evaluate((el) => {
      (el as HTMLDetailsElement).open = true;
    });
    await expect(source.getByText("find.pdf", { exact: true })).toBeVisible();
    await source.getByRole("button", { name: "Open beside" }).click();
    await expect(page.locator('[role="region"][aria-label="PDF: find.pdf"]')).toBeVisible();
    const box = page.getByRole("navigation", { name: "PDF controls" }).getByRole("textbox", { name: "Find in this PDF", exact: true });
    await expect(box).toBeVisible();
    await box.fill(PHRASE);
    await box.press("Enter");
    await expect(page.getByRole("navigation", { name: "PDF controls" }).getByText("1 of 3", { exact: true })).toBeVisible();
    await expect(page.locator(".pdf-page-draw canvas").first()).toBeVisible();
    return { pdf: "find.pdf, 12 pages", phrase: PHRASE, requestedOffset: "first hit (page 2)", focusAction: "Enter in the PDF find box" };
  },
  // Settings open on Writing, scrolled to the "Focus mode" group.
  // Set-up from tests/my-focus.spec.ts (writingTab) and tests/helpers/settings.ts.
  "settings-writing": async (page) => {
    await openProjectWithEntry(page, "Gallery project");
    const dialog = await openSettings(page, "Writing");
    const panel = dialog.getByRole("tabpanel");
    await expect(panel).toContainText("Focus mode");
    await panel.getByText("Focus mode", { exact: true }).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
    return { settingsTab: "Writing", requestedOffset: "Focus mode group at the top of the panel", focusAction: "clicked the Writing tab" };
  },
  // Find open with the Replace row, a query with matches.
  // Set-up from tests/my-find.spec.ts ("Option+Cmd+F opens the replace row").
  "find-replace": async (page) => {
    const ed = await openProjectWithEntry(page, "Gallery project");
    await ed.fill("The cat sat. The cat ran. A concatenation. One more cat.");
    await expect(page.getByText("Saved", { exact: true })).toBeVisible({ timeout: 10_000 });
    await ed.click();
    await page.keyboard.press("ControlOrMeta+Alt+f");
    await expect(page.getByRole("textbox", { name: "Replace with" })).toBeVisible();
    const find = page.getByRole("textbox", { name: "Find", exact: true });
    await find.fill("cat");
    const status = page.getByRole("status").filter({ hasText: /\d+ of \d+/ });
    await expect(status).toBeVisible();
    await expect.poll(async () => (await status.first().textContent())?.trim(), { timeout: 10_000 }).toMatch(/^\d+ of 4$/);
    // Which match is current depends on where the caret was; step to the first so the picture is the same every run.
    for (let i = 0; i < 5 && (await status.first().textContent())?.trim() !== "1 of 4"; i++) {
      await find.press("Enter");
      await page.waitForTimeout(100);
    }
    await expect(status.first()).toHaveText("1 of 4");
    const findStatus = (await status.first().textContent())?.trim();
    await page.getByRole("textbox", { name: "Replace with" }).fill("dog");
    return { query: "cat", replacement: "dog", findStatus, requestedOffset: "none", focusAction: "typed the Replace with field" };
  },
};

// ---------- readiness, setup and observations ----------

/** Fonts, images, any PDF page and the layout have all stopped changing. */
async function ready(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
  if (await page.locator(".pdf-page").count()) {
    await page.waitForFunction(() => {
      const draws = document.querySelectorAll(".pdf-page-draw canvas");
      return draws.length > 0 && Array.from(draws).every((c) => (c as HTMLCanvasElement).width > 0);
    });
  }
  await settle(page);
  // The layout is stable when two frames in a row see the same boxes.
  await page.waitForFunction(
    () =>
      new Promise<boolean>((resolve) => {
        const key = () =>
          Array.from(document.querySelectorAll(".topbar, .sidebar-shell, .writer, .editor-paper, .research-aside, .split-pane, .format-bar, .project-settings"))
            .map((el) => {
              const r = el.getBoundingClientRect();
              return [r.x, r.y, r.width, r.height].map(Math.round).join(",");
            })
            .join("|");
        const a = key();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(a === key())));
      }),
    undefined,
    { timeout: 10_000 },
  );
}

async function setupOf(page: Page, scene: string, width: number, height: number, scheme: Scheme, extra: Extra) {
  const read = await page.evaluate(() => {
    const html = document.documentElement;
    const parse = (key: string): unknown => {
      try {
        return JSON.parse(localStorage.getItem(key) ?? "null");
      } catch {
        return null;
      }
    };
    // Only the saved widths and shares, by name and without ids, so two runs of the same tree store the same setup.
    const sidebar = parse("folio.workspace.sidebar") as { width?: unknown; pinned?: unknown; floating?: unknown } | null;
    const splits: { kinds: unknown[]; focused: unknown; ratios: unknown }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (!key.startsWith("personal-word.split.")) continue;
      const split = parse(key) as { panes?: { kind?: unknown }[]; focused?: unknown; ratios?: unknown } | null;
      if (split) splits.push({ kinds: (split.panes ?? []).map((pane) => pane.kind), focused: split.focused, ratios: split.ratios });
    }
    splits.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return {
      appearance: { dataset: { ...html.dataset }, className: html.className, colorScheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" },
      interfaceFont: getComputedStyle(document.body).getPropertyValue("--ui-font").trim() || getComputedStyle(document.body).fontFamily,
      savedWidthsAndShares: {
        sidebar: sidebar ? { width: sidebar.width, pinned: sidebar.pinned, floating: sidebar.floating } : null,
        researchPanelWidth: parse("personal-word.asidePanelWidth"),
        splits,
      },
    };
  });
  const fixture = SURFACE_SCENES.includes(scene)
    ? `tests/helpers/galleryStates.ts SURFACES "${scene}" (project "Gallery project")`
    : `tests/w07-baseline.spec.ts combined scene "${scene}" (project "Gallery project")`;
  return {
    fixture,
    fixtureVersion: "0.7.0 baseline, commit a89e9f3",
    viewport: { width, height },
    scheme,
    reducedMotion: "reduce",
    requestedZoom: null as number | null,
    ...read,
    ...extra,
  };
}

async function observationsOf(page: Page) {
  return page.evaluate(() => {
    const describe = (el: Element | null) => {
      if (!el) return null;
      const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
      const label = el.getAttribute("aria-label");
      return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${label ? `[${label}]` : ""}`;
    };
    // The focused element also says which field it is: its label text, else its name, else its id.
    const describeFocus = (el: Element | null) => {
      const base = describe(el);
      if (!el || !base || el.getAttribute("aria-label")) return base;
      const labels = (el as HTMLInputElement).labels;
      const labelledBy = (el.getAttribute("aria-labelledby") ?? "")
        .split(/\s+/)
        .map((id) => (id ? document.getElementById(id)?.textContent?.trim() : ""))
        .filter(Boolean)
        .join(" ");
      const text = labels?.[0]?.textContent?.trim() || labelledBy;
      if (text) return `${base}{label: ${text.slice(0, 40)}}`;
      const name = el.getAttribute("name");
      if (name) return `${base}{name: ${name}}`;
      return el.id ? `${base}{id: ${el.id}}` : base;
    };
    const rect = (el: Element) => {
      const r = el.getBoundingClientRect();
      return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
    };
    const bounds: Record<string, unknown[]> = {};
    const clipped: string[] = [];
    for (const sel of [".topbar", ".sidebar-shell", ".writer", ".editor-paper", ".research-aside", ".split-pane", ".format-bar", ".project-settings", ".pdf-pages", ".find-bar"]) {
      const list = Array.from(document.querySelectorAll(sel)).map((el) => {
        const r = rect(el);
        if (r.width > 0 && (r.x < 0 || r.y < 0 || r.x + r.width > innerWidth + 1 || r.y + r.height > innerHeight + 1)) clipped.push(sel);
        return r;
      });
      if (list.length) bounds[sel] = list;
    }
    const scrollers = Array.from(document.querySelectorAll<HTMLElement>("*"))
      .filter((el) => el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))
      .slice(0, 40)
      .map((el) => ({ el: describe(el), scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
    const panes = Array.from(document.querySelectorAll(".split-pane")).map((el) => el.getBoundingClientRect().width);
    const paneTotal = panes.reduce((a, b) => a + b, 0);
    const paper = document.querySelector(".editor-paper");
    return {
      activeElement: describeFocus(document.activeElement),
      bounds,
      clippedOutsideWindow: Array.from(new Set(clipped)),
      documentScrolls: { x: document.documentElement.scrollWidth > innerWidth + 1, y: document.documentElement.scrollHeight > innerHeight + 1 },
      paperZoom: paper ? getComputedStyle(paper).zoom : null,
      dividerShares: paneTotal ? panes.map((w) => Math.round((w / paneTotal) * 1000) / 1000) : [],
      scrollers,
    };
  });
}

// ---------- the test ----------

type Record_ = {
  scene: string;
  size: string;
  scheme: Scheme;
  file: string;
  status: "taken" | "failed";
  error?: string;
  setup?: unknown;
  observations?: unknown;
};

test.describe("W0-B baseline", () => {
  test.skip(!process.env.W07_BASELINE, "baseline pictures and counts: run with W07_BASELINE=1");
  test.use({ reducedMotion: "reduce" });

  test("the 72 before-pictures, the manifest and the counts", async ({ browser }, testInfo: TestInfo) => {
    test.setTimeout(45 * 60_000);
    const baseURL = testInfo.project.use.baseURL!;
    const manifest: Record<string, Record_> = {};
    const measures: Record<string, unknown> = {};
    const failures: string[] = [];

    const jobs: { scene: string; w: number; h: number; scheme: Scheme }[] = [];
    for (const scheme of SCHEMES) {
      for (const [w, h] of SURFACE_SIZES) for (const scene of SURFACE_SCENES) jobs.push({ scene, w, h, scheme });
      for (const [w, h] of COMBINED_SIZES) for (const scene of COMBINED_SCENES) jobs.push({ scene, w, h, scheme });
    }

    for (const { scene, w, h, scheme } of jobs) {
      const key = `${scene}-${w}x${h}-${scheme}`;
      const file = `${key}.png`;
      const context = await browser.newContext({ baseURL, viewport: { width: w, height: h }, colorScheme: scheme, reducedMotion: "reduce" });
      const page = await context.newPage();
      // Every wait is bounded, so a stuck scene fails by name instead of holding the run (as tests/w07-scenes.spec.ts).
      page.setDefaultTimeout(20_000);
      try {
        let extra: Extra = {};
        if (COMBINED[scene]) extra = await COMBINED[scene](page);
        else await SURFACES.find((s) => s.name === scene)!.run(page);
        await ready(page);
        await page.screenshot({ path: testInfo.outputPath(file) });
        manifest[key] = {
          scene,
          size: `${w}x${h}`,
          scheme,
          file,
          status: "taken",
          setup: await setupOf(page, scene, w, h, scheme, extra),
          observations: await observationsOf(page),
        };

        // Measures (light only), after the picture so they cannot change it.
        if (scheme === "light" && w >= 1240 && (w === 1240 || w === 2560)) {
          if (scene === "editor-sidebar") {
            measures[`tabStops project window ${w}x${h}`] = {
              fixture: 'richProject: "Gallery project", three Manuscript sections, header "Part two" with "Interlude"',
              ...(await countTabStops(page)),
            };
            if (w === 2560) {
              await setPageView(page, true);
              await settle(page);
              measures[`formatBarContentWidth Page view ${w}x${h}`] = await formatBarContentWidth(page);
              await setPageView(page, false);
              await settle(page);
              measures[`formatBarContentWidth Continuous view ${w}x${h}`] = await formatBarContentWidth(page);
            }
          }
          if (scene === "projects") {
            measures[`tabStops Projects page ${w}x${h}`] = {
              fixture: 'one project, "Gallery project", opened then back to the Projects page',
              ...(await countTabStops(page)),
            };
          }
        }
      } catch (error) {
        const message = String((error as Error).message ?? error).split("\n").slice(0, 4).join(" | ");
        manifest[key] = { scene, size: `${w}x${h}`, scheme, file, status: "failed", error: message };
        failures.push(`${key}: ${message}`);
      } finally {
        await context.close();
      }
    }

    // Card default: when the formatting bar still needs "More formatting" at 2560 x 1415, measure again at 3200 x 1415.
    const page2560 = measures["formatBarContentWidth Page view 2560x1415"] as { hasMore: boolean } | undefined;
    const cont2560 = measures["formatBarContentWidth Continuous view 2560x1415"] as { hasMore: boolean } | undefined;
    if (page2560?.hasMore || cont2560?.hasMore) {
      const context = await browser.newContext({ baseURL, viewport: { width: 3200, height: 1415 }, colorScheme: "light", reducedMotion: "reduce" });
      const page = await context.newPage();
      await SURFACES.find((s) => s.name === "editor-sidebar")!.run(page);
      await settle(page);
      await setPageView(page, true);
      measures["formatBarContentWidth Page view 3200x1415"] = await formatBarContentWidth(page);
      await setPageView(page, false);
      measures["formatBarContentWidth Continuous view 3200x1415"] = await formatBarContentWidth(page);
      await context.close();
    }

    const { writeFileSync } = await import("node:fs");
    writeFileSync(testInfo.outputPath("measures.json"), JSON.stringify(measures, null, 2));
    writeFileSync(testInfo.outputPath("manifest.json"), JSON.stringify(manifest, null, 2));
    expect(Object.keys(manifest)).toHaveLength(72);
    expect(failures).toEqual([]);
  });
});
