import { test, expect, type Page } from "@playwright/test";
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { seedSections } from "./helpers/sectionScroll";
import { openSettings } from "./helpers/settings";
import { editorCaughtUp } from "./editor-sync";
import { closeDocumentSetup, openDocumentSetup, setupRow } from "./helpers/documentSetup";

// SC-18 / SD15: containment. A build with VITE_SC_DISABLED=1 never registers the setting or the action, so a project
// that stores `true` opens in today's ordinary writer, with no row, no search hit, no palette row and no shortcut, and
// the stored `true` survives an edit and a reload. The enabled build then opens the same saved fixture and the mode
// returns. These cases run only on a withdrawn build (`VITE_SC_DISABLED=1`), and the round trip only with SC_ROUNDTRIP=1
// on an ordinary build, after the withdrawn run.
const KEY = "writing.scrollThroughSections";
const withdrawn = process.env.VITE_SC_DISABLED === "1";
const roundTrip = process.env.SC_ROUNDTRIP === "1";
// Outside every Playwright output folder (`v7/SC-18*` are emptied by their own runs).
const FIXTURE_DIR = "node_modules/.cache/personal-word-beta/v7/SC-18-fixture";
const FIXTURE = join(FIXTURE_DIR, "fixture.json");
// T1078 finding 5: the gate names its run (SC_FIXTURE_ID, the same value for the withdrawn run and the round trip); the
// withdrawn run writes it into the fixture and the round trip refuses a fixture written by any other run.
const RUN = process.env.SC_FIXTURE_ID ?? "";

// The ordinary writer's tree (the same fingerprint and recorded digest as tests/sc-off.spec.ts, so: the default window).
const VOLATILE = /^(ProseMirror-focused|focus-visible|is-hover|is-revealed)$/;
async function fingerprint(page: Page): Promise<string[]> {
  return page.locator(".writer").first().evaluate((root, volatile) => {
    const skip = new RegExp(volatile);
    const out: string[] = [];
    const walk = (el: Element, depth: number) => {
      const classes = [...el.classList].filter((c) => !skip.test(c)).sort().join(".");
      const label = el.getAttribute("aria-label");
      out.push(`${depth} ${el.tagName.toLowerCase()}${classes ? "." + classes : ""}${label ? ` [${label}]` : ""}`);
      for (const child of el.children) walk(child, depth + 1);
    };
    walk(root, 0);
    return out;
  }, VOLATILE.source);
}
function digest(lines: string[]): string {
  let h = 0x811c9dc5;
  for (const ch of lines.join("\n")) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `${lines.length}:${h.toString(16)}`;
}
// Recorded again 2026-12-24: the same tree as sc-off.spec.ts, line for line; the changes since 0.7.0 are named there.
const RECORDED = "169:c8c18497";

type Stored = { id: string; title: string; settings?: Record<string, unknown> };
const storedProjects = (page: Page) =>
  page.evaluate(() =>
    Object.keys(localStorage)
      .filter((k) => k.startsWith("folio.preview.project."))
      .map((k) => JSON.parse(localStorage.getItem(k)!) as Stored),
  );
const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
/** What an ordinary or withdrawn build must not hold: the trial harness, its probes and its forced occupancy (SC-21, SC-8, SC-20). */
const TRIAL_MARKERS = ["sc-trial-harness", "__scTrial", "__scWindow", "__scCounts"];
function expectNoTrial(scripts: string[]) {
  expect(scripts.filter((f) => /sectionTrial/i.test(f)), "no trial chunk").toEqual([]);
  for (const marker of TRIAL_MARKERS) expect(scripts.filter((f) => readFileSync(f, "utf-8").includes(marker)), marker).toEqual([]);
}
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const full = join(dir, name);
    return statSync(full).isDirectory() ? files(full) : [full];
  });
}

test.describe("withdrawn build", () => {
  test.skip(!withdrawn, "runs only on a build with VITE_SC_DISABLED=1");

  test("a stored true opens today's ordinary writer; no row, no search hit, no palette row, no shortcut; the true survives an edit and a reload", async ({ page }, testInfo) => {
    await seedSections(page, { count: 3, scroll: true });
    // Ordinary writer: one paper, one textbox named exactly "Writing editor", today's tree.
    await expect(page.locator(".editor-paper")).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: /Writing editor/ })).toHaveCount(1);
    await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toHaveCount(1);
    await expect(page.locator(".section-scroll, .section-slot")).toHaveCount(0);
    await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    const first = await fingerprint(page);
    await expect.poll(async () => digest(await fingerprint(page))).toBe(digest(first));
    expect(digest(first), first.join("\n")).toBe(RECORDED);

    // The palette: no row of that name.
    await page.getByRole("textbox", { name: "Writing editor", exact: true }).click();
    await page.keyboard.press("Meta+Shift+p");
    await expect(palette(page)).toBeVisible();
    await page.getByRole("combobox", { name: "Search commands" }).fill("Scroll through");
    await expect(palette(page).getByRole("option")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(palette(page)).toHaveCount(0);

    // Settings: no row, and search finds nothing, by name, keyword or explanation.
    const dialog = await openSettings(page, "Writing");
    const panel = dialog.getByRole("tabpanel");
    await expect(panel.getByRole("heading", { name: "Prose check", exact: true })).toBeVisible();
    await expect(panel.locator(`[data-setting="${KEY}"]`)).toHaveCount(0);
    await expect(panel).not.toContainText("Scroll through sections");
    const search = dialog.getByRole("searchbox", { name: "Search settings" });
    for (const term of ["scroll", "all sections", "one after another"]) {
      await search.fill(term);
      await expect(dialog.getByRole("region", { name: "Search results" })).toContainText("No settings match.");
    }
    await search.fill("");
    // Shortcuts: no row.
    await dialog.getByRole("tab", { name: "Shortcuts", exact: true }).click();
    const section = dialog.getByRole("region", { name: "Shortcuts" });
    await expect(section).toBeVisible();
    const closed = section.locator('button[aria-expanded="false"]');
    while ((await closed.count()) > 0) await closed.first().click();
    await expect(section.locator('[data-shortcut="view.scrollThroughSections"]')).toHaveCount(0);
    await expect(section).not.toContainText("Scroll through sections");
    await page.screenshot({ path: testInfo.outputPath("withdrawn-settings.png") });
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "Settings" })).toHaveCount(0);
    // Document setup > Writing view: no row either.
    await openDocumentSetup(page, "writing-view");
    await expect(setupRow(page, "rulerTop")).toBeVisible();
    await expect(setupRow(page, "scrollThroughSections")).toHaveCount(0);
    await closeDocumentSetup(page);

    // An edit and a reload leave the stored true alone.
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await editor.click();
    await editorCaughtUp(editor);
    await page.keyboard.type("Edited while withdrawn ");
    await expect.poll(async () => JSON.stringify(await storedProjects(page))).toContain("Edited while withdrawn ");
    await expect(page.locator(".save-status.saved")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
    await expect(page.locator(".section-scroll, .section-slot")).toHaveCount(0);
    const after = await storedProjects(page);
    expect(after).toHaveLength(1);
    expect(after[0].settings?.[KEY]).toBe(true);
    // Save the post-edit fixture, outside the slot's output folder, for the enabled round trip.
    const snapshot = await page.evaluate(() => {
      const out: Record<string, string> = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i)!;
        out[k] = localStorage.getItem(k)!;
      }
      return out;
    });
    mkdirSync(FIXTURE_DIR, { recursive: true });
    writeFileSync(FIXTURE, JSON.stringify({ run: RUN, storage: snapshot }));
  });

  test("the withdrawn bundle holds neither the row's explanation nor the action, and no trial chunk, probe or forced occupancy", async () => {
    const out = process.env.PW_OUTDIR || "dist";
    const scripts = files(out).filter((f) => f.endsWith(".js"));
    expect(scripts.length).toBeGreaterThan(0);
    expect(scripts.filter((f) => readFileSync(f, "utf-8").includes("one after another in one scroll")), "no explanation").toEqual([]);
    expect(scripts.filter((f) => readFileSync(f, "utf-8").includes("view.scrollThroughSections")), "no action id").toEqual([]);
    expectNoTrial(scripts);
  });
});

test.describe("enabled build, the withdrawn build's fixture", () => {
  test.skip(withdrawn || !roundTrip, "runs only with SC_ROUNDTRIP=1 on an ordinary build, after the withdrawn run");

  test("the ordinary bundle holds no trial chunk, probe or forced occupancy, and does hold the action", async () => {
    const scripts = files(process.env.PW_OUTDIR || "dist").filter((f) => f.endsWith(".js"));
    expect(scripts.length).toBeGreaterThan(0);
    expectNoTrial(scripts);
    expect(scripts.filter((f) => readFileSync(f, "utf-8").includes("view.scrollThroughSections")).length, "the action is in the bundle").toBeGreaterThan(0);
  });

  test("the mode and its controls return, and the stored true is still there", async ({ browser }) => {
    expect(existsSync(FIXTURE), "the withdrawn run saved its fixture").toBe(true);
    expect(RUN, "SC_FIXTURE_ID names this gate's run").not.toBe("");
    const saved = JSON.parse(readFileSync(FIXTURE, "utf-8")) as { run?: string; storage?: Record<string, string> };
    expect(saved.run, "the fixture was written by this gate's withdrawn run, not left over").toBe(RUN);
    const snapshot = saved.storage!;
    const context = await browser.newContext(); // a separate context: only the saved bytes cross
    const page = await context.newPage();
    await page.goto("/");
    await page.evaluate((data) => {
      localStorage.clear();
      for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
    }, snapshot);
    await page.reload();
    await expect(page.getByRole("textbox", { name: "Writing editor, Section 1", exact: true })).toBeVisible();
    await expect(page.locator(".section-scroll")).toHaveCount(1); // the mode is back
    await expect(page.locator(".section-slot").first()).toContainText("Edited while withdrawn");
    await openDocumentSetup(page, "writing-view");
    await expect(setupRow(page, "scrollThroughSections").getByRole("checkbox")).toBeChecked();
    await closeDocumentSetup(page);
    await page.keyboard.press("Meta+Shift+p");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Scroll through");
    await expect(palette(page).getByRole("option")).toHaveCount(1);
    expect((await storedProjects(page))[0].settings?.[KEY]).toBe(true);
    await context.close();
  });
});
