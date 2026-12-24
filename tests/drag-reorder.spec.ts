import { test, expect, type Page } from "@playwright/test";
import { openList } from "./helpers/settings";

// Sidebar groups, sections, fragments, research sources and notes reorder by
// pointer drag (useDragReorder); Option+Up/Down on the focused row or group
// heading is the keyboard way (wave 5 A2: the arrow buttons are gone).

const SHOTS = process.env.N4_SHOTS;

async function createProject(page: Page, title: string) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".entry-main").filter({ hasText: title })).toBeVisible();
}

const heading = (page: Page, group: string) => page.locator(`.sidebar-groups [data-group="${group}"] .group-title`);
const groupNames = (page: Page) =>
  page.locator(".sidebar-groups > .sidebar-group").evaluateAll((els) => els.map((el) => el.getAttribute("data-group")));
const entryTitles = (page: Page) =>
  page.locator('[data-group="manuscript"] .entry-row .entry-main > span').allTextContents();

/** Mouse down on `from`'s centre, then travel to `toY`; leaves the button down. */
async function pickUp(page: Page, from: ReturnType<Page["locator"]>, toY: (box: { y: number; height: number }) => number) {
  const box = (await from.boundingBox())!;
  const x = box.x + box.width / 2;
  await page.mouse.move(x, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(x, box.y + box.height / 2 + (toY(box) > box.y ? 8 : -8), { steps: 3 });
  await page.mouse.move(x, toY(box), { steps: 8 });
}

test("dragging Fragments above Manuscript reorders the groups and the order survives a reload", async ({ page }) => {
  await createProject(page, "Group drag fixture");
  expect(await groupNames(page)).toEqual(["manuscript", "fragments", "research"]);
  const manuscript = (await heading(page, "manuscript").boundingBox())!;
  await pickUp(page, heading(page, "fragments"), () => manuscript.y + 2);

  // Mid-drag: the lifted group follows the pointer, the landing slot shows a 2 px accent line, no shadow.
  const lifted = page.locator('.sidebar-groups > [data-drag-state="lifted"]');
  await expect(lifted).toHaveAttribute("data-group", "fragments");
  const line = page.locator("[data-drag-edge]");
  await expect(line).toHaveCount(1);
  const look = await line.evaluate((el) => {
    const after = getComputedStyle(el, "::after");
    return { height: after.height, color: after.backgroundColor, shadow: after.boxShadow };
  });
  const accent = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--accent)";
    document.body.append(probe);
    const c = getComputedStyle(probe).color;
    probe.remove();
    return c;
  });
  expect(look).toEqual({ height: "2px", color: accent, shadow: "none" });
  expect(await lifted.evaluate((el) => getComputedStyle(el).boxShadow)).toBe("none");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/group-drag-${process.env.N4_SCHEME ?? "light"}.png` });

  await page.mouse.up();
  await expect(page.locator("[data-drag-state]")).toHaveCount(0);
  expect(await groupNames(page)).toEqual(["fragments", "manuscript", "research"]);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(await groupNames(page)).toEqual(["fragments", "manuscript", "research"]);
});

test("dragging an entry below its sibling reorders the manuscript and persists", async ({ page }) => {
  await createProject(page, "Entry drag fixture");
  await addSection(page, "Second section");
  const first = await entryTitles(page);
  expect(first).toHaveLength(2);
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  const last = (await rows.nth(1).boundingBox())!;
  await pickUp(page, rows.nth(0), () => last.y + last.height - 2);
  await expect(page.locator('.entry-row[data-drag-state="lifted"]')).toHaveCount(1);
  await expect(page.locator(".entry-row[data-drag-edge]")).toHaveCount(1);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/entry-drag-${process.env.N4_SCHEME ?? "light"}.png` });
  await page.mouse.up();
  expect(await entryTitles(page)).toEqual([first[1], first[0]]);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(await entryTitles(page)).toEqual([first[1], first[0]]);
});

test("a drag that ends on its own slot, or is cancelled with Escape, changes nothing", async ({ page }) => {
  await createProject(page, "Cancel fixture");
  await addSection(page, "Second section");
  const before = await entryTitles(page);
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  const last = (await rows.nth(1).boundingBox())!;
  await pickUp(page, rows.nth(0), () => last.y + last.height - 2);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(page.locator("[data-drag-state]")).toHaveCount(0);
  expect(await entryTitles(page)).toEqual(before);
});

test("a press that barely moves is still a click", async ({ page }) => {
  await createProject(page, "Click fixture");
  await addSection(page, "Second section");
  const row = page.locator('[data-group="manuscript"] .entry-row').nth(0);
  const box = (await row.boundingBox())!;
  await page.mouse.move(box.x + 40, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 42, box.y + box.height / 2 + 2);
  await page.mouse.up();
  await expect(row).toHaveClass(/selected/);
});

test("Option+Up/Down reorders groups and sections from the keyboard", async ({ page }) => {
  await createProject(page, "Chord fixture");
  await addSection(page, "Second section");
  const before = await entryTitles(page);
  await page.locator('[data-group="manuscript"] .entry-main').filter({ hasText: before[0] }).focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await entryTitles(page)).toEqual([before[1], before[0]]);
  await heading(page, "manuscript").focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await groupNames(page)).toEqual(["fragments", "manuscript", "research"]);
});

test("under reduced motion, rows that step aside do not animate", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await createProject(page, "Reduced motion fixture");
  await addSection(page, "Second section");
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  const last = (await rows.nth(1).boundingBox())!;
  await pickUp(page, rows.nth(0), () => last.y + last.height - 2);
  const shifted = page.locator('.entry-row[data-drag-state="shifted"]');
  await expect(shifted).toHaveCount(1);
  expect(await shifted.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe("0s");
  await page.mouse.up();
});

test("without reduced motion, the shifted row animates transform only", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await createProject(page, "Motion fixture");
  await addSection(page, "Second section");
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  const last = (await rows.nth(1).boundingBox())!;
  await pickUp(page, rows.nth(0), () => last.y + last.height - 2);
  const shifted = page.locator('.entry-row[data-drag-state="shifted"]');
  await expect(shifted).toHaveCount(1);
  expect(await shifted.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe("transform");
  await page.mouse.up();
});

test("a press released outside the row does not leave the row armed", async ({ page }) => {
  await createProject(page, "Stray release fixture");
  await addSection(page, "Second section");
  const before = await entryTitles(page);
  const row = page.locator('[data-group="manuscript"] .entry-row').nth(0);
  const box = (await row.boundingBox())!;
  const editor = (await page.getByRole("textbox", { name: "Writing editor" }).boundingBox())!;
  const y = box.y + 6;
  await page.mouse.move(box.x + 40, y);
  await page.mouse.down();
  await page.mouse.move(editor.x + editor.width / 2, y, { steps: 6 });
  await page.mouse.up();
  // Button is up: crossing the row lower down must not lift it.
  await page.mouse.move(box.x + 40, box.y + box.height - 4, { steps: 6 });
  await page.mouse.move(box.x + 44, box.y + box.height - 2, { steps: 3 });
  await expect(page.locator("[data-drag-state]")).toHaveCount(0);
  await page.mouse.click(box.x + 40, box.y + box.height - 2);
  expect(await entryTitles(page)).toEqual(before);
});

// ---- Wave 5 A2 (docs/agent-work/2026-11-01-ui-wave-5/PLAN.md): no arrows,
// drag for fragments, sources and notes, Option+Up/Down with an announcement.

const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n", "ascii");

const rowTitles = (page: Page, group: string) =>
  page.locator(`[data-group="${group}"] .entry-row .entry-main > span`).allTextContents();
const mainRow = (page: Page, group: string, text: string) =>
  page.locator(`[data-group="${group}"] .entry-main`).filter({ hasText: text }).first();
const status = (page: Page) => page.locator('.sidebar [role="status"]');

async function addFragment(page: Page, title: string) {
  await page.locator('[data-group="fragments"] .group-heading').hover();
  await page.getByRole("button", { name: "New fragment", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(mainRow(page, "fragments", title)).toBeVisible();
}

/** Two sources (the first with a PDF) and two notes, all made through the Research panel. */
async function seedResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  await page.getByLabel("Zotero CSL JSON file").setInputFiles({
    name: "sources.json",
    mimeType: "application/json",
    buffer: Buffer.from(
      JSON.stringify([
        { type: "book", title: "Alpha source", author: [{ given: "Ann", family: "Ames" }], issued: { "date-parts": [[2020]] } },
        { type: "book", title: "Beta source", author: [{ given: "Bo", family: "Barr" }], issued: { "date-parts": [[2021]] } },
      ]),
    ),
  });
  await page.getByRole("button", { name: "Add sources", exact: true }).click();
  const alpha = page.locator(".source-item").filter({ hasText: "Alpha source" });
  const toggle = alpha.locator(".source-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await alpha.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: "alpha.pdf",
    mimeType: "application/pdf",
    buffer: pdfBytes,
  });
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  for (const text of ["Note one", "Note two"]) {
    await page.getByRole("button", { name: "Add note", exact: true }).click();
    await page.locator(".note-item textarea").last().fill(text);
  }
  // Bibliography, Alpha, its PDF, Beta, Note one, Note two.
  await expect(page.locator('.sidebar [data-group="research"] .entry-row')).toHaveCount(6);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
}

async function reloadAndWait(page: Page) {
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await expect(page.locator(".sidebar")).toBeVisible();
}

/** Drag `from` so its centre lands just inside the bottom of `onto`. */
async function dragBelow(page: Page, from: ReturnType<Page["locator"]>, onto: ReturnType<Page["locator"]>) {
  const target = (await onto.boundingBox())!;
  await pickUp(page, from, () => target.y + target.height - 2);
  await expect(page.locator("[data-drag-state=lifted]")).toHaveCount(1);
  await page.mouse.up();
  await expect(page.locator("[data-drag-state]")).toHaveCount(0);
}

test("the sidebar has no move arrow buttons anywhere", async ({ page }) => {
  await createProject(page, "No arrows");
  await addSection(page, "Second section");
  await addFragment(page, "Frag one");
  for (const group of ["manuscript", "fragments", "research"]) {
    await page.locator(`[data-group="${group}"] .group-heading`).hover();
    await expect(page.locator('.sidebar button[aria-label^="Move "]')).toHaveCount(0);
  }
  await page.locator('[data-group="manuscript"] .entry-row').first().hover();
  await expect(page.locator('.sidebar button[aria-label^="Move "]')).toHaveCount(0);
  // The add button stays; there is no view toggle.
  await page.locator('[data-group="manuscript"] .group-title').focus();
  await expect(page.getByRole("button", { name: "Show Manuscript cards" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "New section", exact: true })).toBeVisible();
});

test("dragging a fragment reorders the fragments and persists", async ({ page }) => {
  await createProject(page, "Fragment drag");
  await addFragment(page, "Frag one");
  await addFragment(page, "Frag two");
  expect(await rowTitles(page, "fragments")).toEqual(["Frag one", "Frag two"]);
  const rows = page.locator('[data-group="fragments"] .entry-row');
  await dragBelow(page, rows.nth(0), rows.nth(1));
  expect(await rowTitles(page, "fragments")).toEqual(["Frag two", "Frag one"]);
  await reloadAndWait(page);
  expect(await rowTitles(page, "fragments")).toEqual(["Frag two", "Frag one"]);
});

test("dragging a source carries its PDF row, dragging a note reorders notes, and both persist", async ({ page }) => {
  // WS-17: Research is open with one writing pane; at Playwright's default 1280 x 720 the fit tucks the sidebar (WS-1).
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Research drag");
  await seedResearch(page);
  const before = await rowTitles(page, "research");
  expect(before[0]).toBe("Bibliography");
  expect(before[1]).toContain("Alpha source");
  expect(before[2]).toBe("alpha.pdf");
  expect(before[3]).toContain("Beta source");
  expect(before.slice(4)).toEqual(["Note one", "Note two"]);

  const units = page.locator('[data-group="research"] .entry-sublist[data-list="sources"] > .entry-unit');
  await expect(units).toHaveCount(2);
  if (SHOTS) {
    const target = (await units.nth(1).boundingBox())!;
    await pickUp(page, units.nth(0), () => target.y + target.height - 2);
    await page.screenshot({ path: `${SHOTS}/source-drag-${process.env.N4_SCHEME ?? "light"}.png` });
    await page.mouse.up();
  } else {
    await dragBelow(page, units.nth(0), units.nth(1));
  }
  const afterSources = await rowTitles(page, "research");
  expect(afterSources[1]).toContain("Beta source");
  expect(afterSources[2]).toContain("Alpha source");
  expect(afterSources[3]).toBe("alpha.pdf");

  const notes = page.locator('[data-group="research"] .entry-sublist[data-list="notes"] > .entry-row');
  await expect(notes).toHaveCount(2);
  await dragBelow(page, notes.nth(0), notes.nth(1));
  expect((await rowTitles(page, "research")).slice(4)).toEqual(["Note two", "Note one"]);

  // A drag never crosses sublists: Bibliography stays first, notes stay after sources.
  await reloadAndWait(page);
  const reloaded = await rowTitles(page, "research");
  expect(reloaded[0]).toBe("Bibliography");
  expect(reloaded[1]).toContain("Beta source");
  expect(reloaded[2]).toContain("Alpha source");
  expect(reloaded[3]).toBe("alpha.pdf");
  expect(reloaded.slice(4)).toEqual(["Note two", "Note one"]);
});

test("Option+Down moves a fragment, a source, a note, a section and a group; focus stays and the move is announced", async ({ page }) => {
  // WS-17: Research is open with one writing pane; at Playwright's default 1280 x 720 the fit tucks the sidebar (WS-1).
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Chord everywhere");
  await addSection(page, "Second section");
  await addFragment(page, "Frag one");
  await addFragment(page, "Frag two");
  await seedResearch(page);

  // Fragment
  await mainRow(page, "fragments", "Frag one").focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await rowTitles(page, "fragments")).toEqual(["Frag two", "Frag one"]);
  await expect(status(page)).toHaveText("Moved Frag one to position 2 of 2");
  await expect(mainRow(page, "fragments", "Frag one")).toBeFocused();
  await expect(page.locator("[data-drag-state]")).toHaveCount(0);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(status(page)).toHaveText("Frag one is already last");
  expect(await rowTitles(page, "fragments")).toEqual(["Frag two", "Frag one"]);

  // Source (its PDF row follows)
  await mainRow(page, "research", "Alpha source").focus();
  await page.keyboard.press("Alt+ArrowDown");
  const research = await rowTitles(page, "research");
  expect(research[1]).toContain("Beta source");
  expect(research[2]).toContain("Alpha source");
  expect(research[3]).toBe("alpha.pdf");
  await expect(status(page)).toContainText("to position 2 of 2");
  await expect(mainRow(page, "research", "Alpha source")).toBeFocused();

  // Note
  await mainRow(page, "research", "Note one").focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect((await rowTitles(page, "research")).slice(4)).toEqual(["Note two", "Note one"]);
  await expect(status(page)).toHaveText("Moved Note one to position 2 of 2");
  await expect(mainRow(page, "research", "Note one")).toBeFocused();

  // Bibliography ignores the chord
  await mainRow(page, "research", "Bibliography").focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect((await rowTitles(page, "research"))[0]).toBe("Bibliography");

  // Section
  const sections = await entryTitles(page);
  await mainRow(page, "manuscript", sections[0]).focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await entryTitles(page)).toEqual([sections[1], sections[0]]);
  await expect(status(page)).toHaveText(`Moved ${sections[0]} to position 2 of 2`);
  await expect(mainRow(page, "manuscript", sections[0])).toBeFocused();

  // Group heading
  await heading(page, "manuscript").focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await groupNames(page)).toEqual(["fragments", "manuscript", "research"]);
  await expect(status(page)).toHaveText("Moved Manuscript to position 2 of 3");
  await expect(heading(page, "manuscript")).toBeFocused();
  await page.keyboard.press("Alt+ArrowUp");
  await expect(status(page)).toHaveText("Moved Manuscript to position 1 of 3");
  expect(await groupNames(page)).toEqual(["manuscript", "fragments", "research"]);
  await page.keyboard.press("Alt+ArrowUp");
  await expect(status(page)).toHaveText("Manuscript is already first");
  expect(await groupNames(page)).toEqual(["manuscript", "fragments", "research"]);

  // Everything survives a reload.
  await reloadAndWait(page);
  expect(await rowTitles(page, "fragments")).toEqual(["Frag two", "Frag one"]);
  expect(await entryTitles(page)).toEqual([sections[1], sections[0]]);
  const reloaded = await rowTitles(page, "research");
  expect(reloaded[1]).toContain("Beta source");
  expect(reloaded.slice(4)).toEqual(["Note two", "Note one"]);
});

test("with a search query the chord moves the focused fragment past its visible neighbour", async ({ page }) => {
  await createProject(page, "Chord search");
  await addFragment(page, "Frag one");
  await addFragment(page, "Other two");
  await addFragment(page, "Frag three");
  await page.getByLabel("Search project").fill("Frag");
  expect(await rowTitles(page, "fragments")).toEqual(["Frag one", "Frag three"]);
  await mainRow(page, "fragments", "Frag three").focus();
  await page.keyboard.press("Alt+ArrowUp");
  expect(await rowTitles(page, "fragments")).toEqual(["Frag three", "Frag one"]);
  await expect(mainRow(page, "fragments", "Frag three")).toBeFocused();
  await page.getByLabel("Search project").fill("");
  expect(await rowTitles(page, "fragments")).toEqual(["Frag three", "Frag one", "Other two"]);
});

test("a repeated announcement is re-read: the live region text is rewritten on the second press", async ({ page }) => {
  // A2 review follow-up (wave 5 A3): setAnnouncement(sameString) was a React no-op, so a
  // screen reader heard "already last" only once.
  await createProject(page, "Chord repeat");
  await addFragment(page, "Frag one");
  await addFragment(page, "Frag two");
  await mainRow(page, "fragments", "Frag two").focus();
  await status(page).evaluate((el) => {
    const w = window as unknown as { liveWrites: number };
    w.liveWrites = 0;
    new MutationObserver((records) => {
      w.liveWrites += records.length;
    }).observe(el, { childList: true, characterData: true, subtree: true });
  });
  const writes = () => page.evaluate(() => (window as unknown as { liveWrites: number }).liveWrites);
  await page.keyboard.press("Alt+ArrowDown");
  await expect(status(page)).toHaveText("Frag two is already last");
  await page.waitForTimeout(200);
  const first = await writes();
  expect(first).toBeGreaterThan(0);
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(writes, { timeout: 2000 }).toBeGreaterThan(first);
  await expect(status(page)).toHaveText("Frag two is already last");
  await expect(mainRow(page, "fragments", "Frag two")).toBeFocused();
  expect(await rowTitles(page, "fragments")).toEqual(["Frag one", "Frag two"]);
});

// ---- M6 (#settle): dropped row settles from its lifted position in 120 ms, transform only.

type SettleSample = {
  liftedTop: number;
  liftedLeft: number;
  finalTop: number;
  finalLeft: number;
  duration: unknown;
  easing: string;
  props: string[];
  fromTransform: string;
  toTransform: string;
  composite: string | undefined;
  count: number;
  finalCount: number;
  finalTransform: string;
};

/** Installs a one-shot pointerup listener on `row` (already lifted), releases the mouse, and
 *  reads the settle animation started on that row on the next animation frame. */
async function releaseAndMeasureSettle(page: Page, row: ReturnType<Page["locator"]>): Promise<SettleSample> {
  await row.evaluate((el) => {
    const w = window as unknown as { __m6Settle?: Promise<SettleSample> };
    const lifted = el.getBoundingClientRect();
    w.__m6Settle = new Promise<SettleSample>((resolve) => {
      window.addEventListener(
        "pointerup",
        () => {
          requestAnimationFrame(async () => {
            const anims = el.getAnimations({ subtree: false });
            const first = anims[0];
            const effect = first?.effect as KeyframeEffect | undefined;
            const frames = effect?.getKeyframes() ?? [];
            const props = [
              ...new Set(
                frames.flatMap((f) =>
                  Object.keys(f).filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k)),
                ),
              ),
            ];
            const timing = effect?.getTiming();
            const sample = {
              liftedTop: lifted.top,
              liftedLeft: lifted.left,
              duration: timing?.duration,
              easing: String(timing?.easing ?? ""),
              props,
              fromTransform: String(frames[0]?.transform ?? ""),
              toTransform: String(frames[frames.length - 1]?.transform ?? ""),
              composite: effect?.composite,
              count: anims.length,
            };
            await Promise.all(anims.map((a) => a.finished.catch(() => {})));
            await new Promise<void>((r) => requestAnimationFrame(() => r()));
            const after = el.getBoundingClientRect();
            resolve({
              ...sample,
              finalTop: after.top,
              finalLeft: after.left,
              finalCount: el.getAnimations({ subtree: false }).length,
              finalTransform: getComputedStyle(el).transform,
            });
          });
        },
        { once: true },
      );
    });
  });
  await page.mouse.up();
  return page.evaluate(() => (window as unknown as { __m6Settle: Promise<SettleSample> }).__m6Settle);
}

function parseTranslate(tf: string): { x: number; y: number } {
  const m = /translate\(\s*(-?[\d.]+)px\s*,\s*(-?[\d.]+)px\s*\)/.exec(tf);
  if (!m) throw new Error(`Expected translate(x, y), got: ${tf}`);
  return { x: parseFloat(m[1]), y: parseFloat(m[2]) };
}

function expectSettleFromLift(sample: SettleSample) {
  expect(sample.count).toBe(1);
  expect(sample.duration).toBe(120);
  expect(sample.easing).toBe("cubic-bezier(0.2, 0, 0, 1)");
  expect(sample.props).toEqual(["transform"]);
  expect(sample.toTransform).toBe("none");
  const { x, y } = parseTranslate(sample.fromTransform);
  expect(Math.abs(x) >= 1 || Math.abs(y) >= 1).toBe(true);
  expect(Math.abs(x - (sample.liftedLeft - sample.finalLeft))).toBeLessThanOrEqual(2);
  expect(Math.abs(y - (sample.liftedTop - sample.finalTop))).toBeLessThanOrEqual(2);
  expect(sample.finalCount).toBe(0);
  expect(sample.finalTransform).toBe("none");
}

test("M6: a pointer drop settles in 120 ms by transform only from where it was let go and ends at rest", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await createProject(page, "Settle fixture");
  await addSection(page, "Second section");
  const first = await entryTitles(page);
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  const dragged = rows.nth(0);
  const box = (await dragged.boundingBox())!;
  // Release past row 0's midpoint (reorders to slot 1) while well short of the bottom clamp so a real offset remains.
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 10, { steps: 3 });
  await expect(dragged).toHaveAttribute("data-drag-state", "lifted");
  const sample = await releaseAndMeasureSettle(page, dragged);
  expectSettleFromLift(sample);
  expect(await entryTitles(page)).toEqual([first[1], first[0]]);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(await entryTitles(page)).toEqual([first[1], first[0]]);
});

test("M6: dropping a row back on its own slot still settles from the lifted offset", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await createProject(page, "Settle same slot");
  await addSection(page, "Second section");
  const before = await entryTitles(page);
  // Drag row 1 slightly UP: row 0's midpoint stays above center and row 1's stays below it, so the slot is unchanged.
  const dragged = page.locator('[data-group="manuscript"] .entry-row').nth(1);
  const box = (await dragged.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 - 10, { steps: 3 });
  await expect(dragged).toHaveAttribute("data-drag-state", "lifted");
  const sample = await releaseAndMeasureSettle(page, dragged);
  expectSettleFromLift(sample);
  expect(await entryTitles(page)).toEqual(before);
});

test("M6: no settle on Escape, pointercancel, Option+Arrow, or Reduce Motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await createProject(page, "No settle fixture");
  await addSection(page, "Second section");
  const before = await entryTitles(page);
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  const firstRow = rows.nth(0);
  const last = (await rows.nth(1).boundingBox())!;

  // Escape
  await pickUp(page, firstRow, () => last.y + last.height - 2);
  await expect(firstRow).toHaveAttribute("data-drag-state", "lifted");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect(await firstRow.evaluate((el) => el.getAnimations({ subtree: false }).length)).toBe(0);
  expect(await entryTitles(page)).toEqual(before);

  // pointercancel
  await pickUp(page, firstRow, () => last.y + last.height - 2);
  await expect(firstRow).toHaveAttribute("data-drag-state", "lifted");
  await firstRow.evaluate((el) => {
    el.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, cancelable: true, pointerId: 1 }));
  });
  await page.mouse.up();
  expect(await firstRow.evaluate((el) => el.getAnimations({ subtree: false }).length)).toBe(0);
  expect(await entryTitles(page)).toEqual(before);

  // Option+Arrow
  await page.locator('[data-group="manuscript"] .entry-main').filter({ hasText: before[0] }).focus();
  await page.keyboard.press("Alt+ArrowDown");
  expect(await entryTitles(page)).toEqual([before[1], before[0]]);
  expect(await firstRow.evaluate((el) => el.getAnimations({ subtree: false }).length)).toBe(0);

  // Reduce Motion
  await page.emulateMedia({ reducedMotion: "reduce" });
  const movedRow = page.locator('[data-group="manuscript"] .entry-row').nth(1);
  const topBox = (await page.locator('[data-group="manuscript"] .entry-row').nth(0).boundingBox())!;
  await pickUp(page, movedRow, () => topBox.y + 2);
  await expect(movedRow).toHaveAttribute("data-drag-state", "lifted");
  await page.mouse.up();
  expect(await movedRow.evaluate((el) => el.getAnimations({ subtree: false }).length)).toBe(0);
  expect(await entryTitles(page)).toEqual(before);
});

test("M6: a press during the slide ends it, and the next drag starts from the row's own place", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await createProject(page, "Mid-slide drag");
  await addSection(page, "Second section");
  await addSection(page, "Third section");
  const initial = await entryTitles(page);
  const rows = page.locator('[data-group="manuscript"] .entry-row');
  const r0 = (await rows.nth(0).boundingBox())!;
  const r1 = (await rows.nth(1).boundingBox())!;
  // Release row 0 just past row 1's midpoint so it lands in slot 2 with ~25 px of slide still to travel.
  await page.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2);
  await page.mouse.down();
  await page.mouse.move(r0.x + r0.width / 2, r0.y + r0.height / 2 + 10, { steps: 3 });
  await page.mouse.move(r0.x + r0.width / 2, r1.y + r1.height / 2 + 6, { steps: 8 });
  await expect(rows.nth(0)).toHaveAttribute("data-drag-state", "lifted");
  const moving = rows.nth(0);
  await moving.evaluate((el) => {
    window.addEventListener(
      "pointerup",
      () => {
        requestAnimationFrame(() => {
          for (const a of el.getAnimations({ subtree: false })) a.playbackRate = 0.05;
        });
      },
      { once: true },
    );
  });
  await page.mouse.up();
  const settled = page.locator('[data-group="manuscript"] .entry-row').nth(2);
  await expect.poll(() => settled.evaluate((el) => el.getAnimations({ subtree: false }).length)).toBe(1);

  const mid = (await settled.boundingBox())!;
  const animOffset = await settled.evaluate((el) => new DOMMatrixReadOnly(getComputedStyle(el).transform).m42);
  expect(Math.abs(animOffset)).toBeGreaterThan(8);

  // Press during the slide: it is over, and the row stands in its place.
  const rest = mid.y - animOffset;
  await page.mouse.move(mid.x + mid.width / 2, mid.y + mid.height / 2);
  await page.mouse.down();
  const onDown = (await settled.boundingBox())!;
  expect(Math.abs(onDown.y - rest)).toBeLessThanOrEqual(1);
  expect(await settled.evaluate((el) => el.getAnimations({ subtree: false }).length)).toBe(0);

  // Cross the drag threshold upwards: the row follows the pointer from there.
  await page.mouse.move(mid.x + mid.width / 2, mid.y + mid.height / 2 - 12, { steps: 3 });
  await expect(settled).toHaveAttribute("data-drag-state", "lifted");
  const afterStart = (await settled.boundingBox())!;
  expect(Math.abs(afterStart.y - (rest - 12))).toBeLessThanOrEqual(1);

  // Finish dragging back to slot 0 (the row is held off its middle by what was left of the slide).
  const topBox = (await page.locator('[data-group="manuscript"] .entry-row').nth(0).boundingBox())!;
  await page.mouse.move(mid.x + mid.width / 2, topBox.y + 4 + animOffset, { steps: 6 });
  await page.mouse.up();
  expect(await entryTitles(page)).toEqual(initial);
});

test("M6: all six lists that use useDragReorder settle on drop", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Six lists alpha");
  await addFragment(page, "Frag one");
  await addFragment(page, "Frag two");
  await seedResearch(page);

  // Helper: drag a vertical row slightly down past its own midpoint (unclamped, real settle offset).
  async function dragDownPartial(handle: ReturnType<Page["locator"]>, row: ReturnType<Page["locator"]>) {
    const b = (await handle.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2 + 10, { steps: 3 });
    await expect(row).toHaveAttribute("data-drag-state", "lifted");
    expectSettleFromLift(await releaseAndMeasureSettle(page, row));
  }

  // 1. ProjectSidebar (groups)
  const msBox = (await heading(page, "manuscript").boundingBox())!;
  const fragGroup = page.locator('.sidebar-groups > [data-group="fragments"]');
  await pickUp(page, heading(page, "fragments"), () => msBox.y + 2);
  await expect(fragGroup).toHaveAttribute("data-drag-state", "lifted");
  expectSettleFromLift(await releaseAndMeasureSettle(page, fragGroup));

  // 2. SidebarGroup (manuscript sections)
  await addSection(page, "Second section");
  const sRows = page.locator('[data-group="manuscript"] .entry-row');
  await dragDownPartial(sRows.nth(0), sRows.nth(0));

  // 3. ProjectTabs (axis: "x")
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Six lists beta");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  const tabs = page.locator(".project-tabs .project-tab");
  const firstTab = (await tabs.nth(0).boundingBox())!;
  const secondTab = tabs.nth(1);
  const secondBox = (await secondTab.boundingBox())!;
  // Press near the second tab's left edge and cross tab 0's midpoint: swaps slots while well short of the left clamp.
  const tabY = secondBox.y + secondBox.height / 2;
  await page.mouse.move(secondBox.x + 12, tabY);
  await page.mouse.down();
  await page.mouse.move(secondBox.x + 2, tabY, { steps: 3 });
  await page.mouse.move(firstTab.x + firstTab.width / 2 - 4, tabY, { steps: 6 });
  await expect(secondTab).toHaveAttribute("data-drag-state", "lifted");
  expectSettleFromLift(await releaseAndMeasureSettle(page, secondTab));

  // 4. Research panel sources (useResearchPanel / SourceList)
  await tabs.filter({ hasText: "Six lists alpha" }).locator("> button:first-child").click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  const sourceItems = page.locator(".source-list > .source-item");
  await page.locator(".research-tabs").getByRole("button", { name: "Sources", exact: true }).click(); // it reopens on Notes
  await expect(sourceItems).toHaveCount(2);
  // Wait for the Research panel's own arrival slide to finish so horizontal coordinates are at rest.
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
  });
  await dragDownPartial(sourceItems.nth(0).locator("button.source-toggle.row[aria-controls]"), sourceItems.nth(0));

  // 5. Settings > Writing > Customise toolbar
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "toolbar.order");
  const tbRows = page.locator(".toolbar-customise-list [data-toolbar-setting-group]");
  await tbRows.first().scrollIntoViewIfNeeded();
  await page.evaluate(async () => {
    await Promise.all(document.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {})));
  });
  await dragDownPartial(tbRows.nth(0), tbRows.nth(0));

  // 6. Settings > Writing > Footer items
  await page.keyboard.press("Escape");
  await openList(page, "footer.items");
  const ftRows = page.locator(".footer-items [data-footer-item]");
  await ftRows.first().scrollIntoViewIfNeeded();
  await dragDownPartial(ftRows.nth(0), ftRows.nth(0));
});
