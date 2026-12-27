import { test, expect, type Page, type TestInfo } from "@playwright/test";
import { openProjectWithEntry } from "./layout-helpers";
import { atPictureDay, importSources, observationsOf, ready, readSetup } from "./helpers/pictures";
import { SURFACES, settle } from "./helpers/galleryStates";
import { setPageView } from "./pages-helpers";
import { openSettings, showTuckedSidebar } from "./helpers/settings";
import { countTabStops, formatBarContentWidth } from "./helpers/baselineMeasures";
import { textPdf } from "../src/research/pdf/testPdfs";

// Writing Software 0.7.0, card W0-B: the before-pictures and the counts of the untouched tree.
// Only runs with W07_BASELINE=1 (the other runs skip every case):
//   W07_BASELINE=1 PLAYWRIGHT_PREVIEW=1 npm run test:e2e -- tests/w07-baseline.spec.ts --trace off --output <folder>
// Writes into this test's own output folder: <scene>-<w>x<h>-<scheme>.png (60), manifest.json (one record
// per picture, setup apart from observations) and measures.json (tab stops, formatting bar width).
// Every picture gets its own browser context, so no setting is inherited. Isolated browser storage only.

const SURFACE_SCENES = ["projects", "editor-sidebar", "split-view"];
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

const BOXES = ".topbar, .sidebar-shell, .writer, .editor-paper, .research-aside, .split-pane, .format-bar, .project-settings";

async function setupOf(page: Page, scene: string, width: number, height: number, scheme: Scheme, extra: Extra) {
  const read = await readSetup(page);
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

  test("the 60 before-pictures, the manifest and the counts", async ({ browser }, testInfo: TestInfo) => {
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
      await atPictureDay(context);
      const page = await context.newPage();
      // Every wait is bounded, so a stuck scene fails by name instead of holding the run (as tests/w07-scenes.spec.ts).
      page.setDefaultTimeout(20_000);
      try {
        let extra: Extra = {};
        if (COMBINED[scene]) extra = await COMBINED[scene](page);
        else await SURFACES.find((s) => s.name === scene)!.run(page);
        await ready(page, BOXES);
        await page.screenshot({ path: testInfo.outputPath(file) });
        manifest[key] = {
          scene,
          size: `${w}x${h}`,
          scheme,
          file,
          status: "taken",
          setup: await setupOf(page, scene, w, h, scheme, extra),
          observations: await observationsOf(page, [...BOXES.split(", "), ".pdf-pages", ".find-bar"]),
        };

        // Measures (light only), after the picture so they cannot change it.
        if (scheme === "light" && (w === 1240 || w === 2560)) {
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
      await atPictureDay(context);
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
    expect(Object.keys(manifest)).toHaveLength(60);
    expect(failures).toEqual([]);
  });
});
