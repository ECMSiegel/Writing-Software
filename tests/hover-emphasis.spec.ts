// The hover inventory: a crawl of the app's controls, and checks of the shared hover and focus emphasis.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { closeSettings } from "./helpers/settings";
import { setPageView } from "./pages-helpers";
import { crawlControls, focusSample, hoverSample, readEmphasis, type Control, type HoverSample } from "./hover-helpers";
import { closeDocumentSetup, openDocumentSetup } from "./helpers/documentSetup";
import { clip } from "./helpers/clip";

const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n", "ascii");

// Wave 6 T1: `.emph-row` is a control whose right-side content (a hint, dates) must not move, so
// the row itself never scales. Its `.emph-label` child carries the shared faux bold without a grow; the
// crawler therefore samples the label for the emphasis and keeps the row's own sample to prove it
// does not scale.
type Row = Control & {
  hover: HoverSample | null;
  sampled: boolean;
  focus?: HoverSample | null;
  emphRow?: boolean;
  labelRestWeight?: string;
  rowHover?: HoverSample | null;
  rowFocus?: HoverSample | null;
};
type Sampled = { hover: HoverSample | null; focus: HoverSample | null; rowHover?: HoverSample | null; rowFocus?: HoverSample | null; labelRestWeight?: string };
const rows: Row[] = [];
const skipped: string[] = [];
const seen = new Set<string>();
const byShape = new Map<string, Sampled>();

/** Read the label's emphasis while the pointer still rests on its `.emph-row` (after hoverSample). */
async function labelHover(page: Page, id: string): Promise<HoverSample | null> {
  const label = page.locator(`[data-h1-id="${id}"] .emph-label`);
  if ((await label.count()) !== 1) return null;
  try {
    return await label.evaluate(readEmphasis);
  } catch {
    return null;
  }
}

/** Focus the row from the keyboard, read its label's emphasis, then restore focus. */
async function labelFocus(page: Page, id: string): Promise<HoverSample | null> {
  const row = page.locator(`[data-h1-id="${id}"]`);
  if ((await row.count()) !== 1) return null;
  try {
    await page.mouse.move(720, 892);
    await page.keyboard.press("Shift"); // keyboard modality, so :focus-visible applies on focus()
    await row.evaluate((el) => (el as HTMLElement).focus());
    await page.waitForTimeout(220);
    const ok = await row.evaluate((el) => el.matches(":focus-visible"));
    const out = ok ? await page.locator(`[data-h1-id="${id}"] .emph-label`).evaluate(readEmphasis) : null;
    await row.evaluate((el) => (el as HTMLElement).blur());
    return out;
  } catch {
    return null;
  }
}

async function sampleControl(page: Page, id: string): Promise<Sampled> {
  const emphRow = (await page.locator(`[data-h1-id="${id}"].emph-row`).count()) === 1;
  const label = page.locator(`[data-h1-id="${id}"] .emph-label`);
  const labelRestWeight = emphRow && (await label.count()) === 1
    ? await label.evaluate((el) => getComputedStyle(el).fontWeight)
    : undefined;
  const own = await hoverSample(page, id);
  const hover = emphRow ? await labelHover(page, id) : own;
  const focusOwn = await focusSample(page, id);
  const focus = emphRow ? await labelFocus(page, id) : focusOwn;
  return emphRow ? { hover, focus, rowHover: own, rowFocus: focusOwn, labelRestWeight } : { hover, focus };
}

async function record(page: Page, screen: string) {
  await page.mouse.move(2, 2);
  const controls = await crawlControls(page, screen);
  for (const c of controls) {
    const key = screen.replace(/ \(popup \d+\)$/, "") + "|" + c.selector + "|" + c.text;
    if (seen.has(key)) continue;
    seen.add(key);
    // computed hover style is class-driven, so one sample per distinct selector shape is enough
    const gk = c.selector + "|" + c.kind;
    let sampled = byShape.get(gk);
    const fresh = sampled === undefined;
    if (!sampled) {
      sampled = await sampleControl(page, c.id);
      byShape.set(gk, sampled);
    }
    rows.push({ ...c, hover: sampled.hover, sampled: fresh, focus: sampled.focus, emphRow: sampled.rowHover !== undefined, labelRestWeight: sampled.labelRestWeight, rowHover: sampled.rowHover, rowFocus: sampled.rowFocus });
  }
  await page.mouse.move(2, 2);
}

// Every crawl step is bounded (60 s) and every action inside it times out after 8 s (set below), so a
// stale selector shows up as a named skipped step instead of a 20-minute hang.
async function step(name: string, fn: () => Promise<void>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      fn(),
      new Promise<never>((_, rej) => {
        timer = setTimeout(() => rej(new Error(`step "${name}" exceeded 60 s`)), 60_000);
      }),
    ]);
  } catch (e) {
    skipped.push(`${name}: ${String((e as Error).message).split("\n")[0]}`);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Close the open dialog: Escape, then its Cancel button if Escape was not enough, and wait until it is gone. */
async function closeDialog(page: Page) {
  await page.keyboard.press("Escape");
  const dlg = page.getByRole("dialog");
  if (await dlg.count()) {
    const cancel = dlg.getByRole("button", { name: "Cancel", exact: true });
    if (await cancel.count()) await cancel.click({ timeout: 3000 });
  }
  await expect(dlg).toHaveCount(0, { timeout: 5000 });
}

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
}
const group = (page: Page, name: string) =>
  page.locator(".group-title").filter({ hasText: new RegExp("^" + name) });
/** Waits until nothing on the page is still moving. */
const still = (page: Page) => page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));

/** Open each menu/dropdown trigger inside `scope` one at a time, crawl it, then close it. */
async function crawlPopups(page: Page, scope: string, screen: string) {
  const n = await page.locator(`${scope} [aria-haspopup], ${scope} [aria-expanded="false"]`).count();
  for (let i = 0; i < Math.min(n, 14); i++) {
    await step(`${screen} popup ${i}`, async () => {
      const t = page.locator(`${scope} [aria-haspopup], ${scope} [aria-expanded="false"]`).nth(i);
      if (!(await t.isVisible())) return;
      await t.click({ timeout: 5000 });
      await page.waitForTimeout(250);
      await record(page, `${screen} (popup ${i})`);
      await page.keyboard.press("Escape");
      await page.mouse.click(700, 5);
      await page.waitForTimeout(150);
    });
  }
}

test("hover inventory: crawl controls across screens", async ({ page }) => {
  test.setTimeout(1_200_000);
  page.setDefaultTimeout(8000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");

  // 1. Projects screen (empty library), create menu, sort
  await record(page, "Projects (empty)");
  await step("projects popups", () => crawlPopups(page, "body", "Projects"));

  await createProject(page, "Hover inventory");
  // 2. Writing screen
  await record(page, "Writing");
  await step("writing popups", () => crawlPopups(page, ".format-bar, .topbar, .sidebar", "Writing"));
  await step("sections", async () => {
    for (const t of ["One", "Two"]) {
      await page.getByRole("button", { name: "New section", exact: true }).click();
      await page.getByLabel("Title", { exact: true }).fill(t);
      await page.getByRole("button", { name: "Save", exact: true }).click();
    }
    await record(page, "Writing (sections in sidebar)");
  });
  await step("page view", async () => {
    await setPageView(page, true);
    await record(page, "Writing (page view)");
    await setPageView(page, false); // back to continuous
  });
  await step("document setup", async () => {
    await openDocumentSetup(page);
    await record(page, "Document setup");
    await closeDocumentSetup(page);
  });
  await step("snapshot dialog", async () => {
    await page.locator(".snapshot-button").click({ timeout: 5000 });
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
    await record(page, "Dialog: Snapshot name");
    await closeDialog(page);
  });

  // 3. Fragments
  await step("fragments", async () => {
    const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
    await editor.fill("Some words to keep");
    await editor.press("ControlOrMeta+a");
    await page.getByRole("button", { name: "Move to Fragments" }).click({ timeout: 5000 });
    await group(page, "Fragments").click();
    await expect(page.locator(".fragment-library")).toBeVisible();
    await record(page, "Fragments panel");
  });

  // 4. Research with a source, note, quote and PDF
  await step("research", async () => {
    await group(page, "Research").click();
    await expect(page.locator(".research-panel")).toBeVisible();
    await record(page, "Research (empty)");
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel("Title", { exact: true }).fill("Hover source");
    await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
    await page.getByLabel("Year", { exact: true }).fill("2026");
    const source = page.locator(".source-item").filter({ hasText: "Hover source" });
    await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "s.pdf", mimeType: "application/pdf", buffer: pdfBytes });
    await expect(source.locator(".source-pdf-name")).toHaveText("s.pdf");
    await record(page, "Research (source with PDF)");
    await step("research popups", () => crawlPopups(page, ".research-panel", "Research"));
  });
  await step("research note", async () => {
    for (const tab of ["Notes", "Quotes"]) {
      const b = page.locator(".research-tabs button", { hasText: new RegExp("^" + tab) });
      if (await b.count()) {
        await b.first().click();
        const add = page.getByRole("button", { name: /^(Add|New) (note|quote)/i }).first();
        if (await add.count()) await add.click({ timeout: 5000 });
        await record(page, `Research (${tab})`);
      }
    }
    // Research stays open beside History, and the two of them fold the sidebar away.
    await page.getByRole("button", { name: "Close research" }).click();
  });

  // 5. History
  await step("History", async () => {
    await group(page, "Snapshots").click({ timeout: 6000 });
    await expect(page.locator(".versions")).toBeVisible();
    await still(page);
    await record(page, "History");
  });

  // 6. Settings
  await step("settings", async () => {
    await group(page, "Settings").click();
    await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
    await still(page);
    await record(page, "Settings");
    // The popover's panel scrolls: its last buttons are only reachable at the end.
    await page.getByRole("dialog", { name: "Settings" }).getByRole("tabpanel").evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.waitForTimeout(200);
    await record(page, "Settings (end of tab)");
    await closeSettings(page);
  });

  // 7. Split view
  await step("split", async () => {
    await group(page, "Manuscript").click();
    const entries = page.locator(".sidebar .entry-main");
    await entries.first().click();
    await entries.nth(1).click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await record(page, "Split view");
  });

  // 8. Projects screen with a project in the library
  await step("projects library", async () => {
    await page.getByRole("button", { name: /Projects/ }).first().click({ timeout: 5000 });
    await record(page, "Projects (with a project)");
    await step("library popups", () => crawlPopups(page, "body", "Projects(lib)"));
  });

  // Output
  const screens = [...new Set(rows.map((r) => r.screen.replace(/ \(popup \d+\)$/, "")))];
  // UI wave 4 H3: every crawled text control carries the shared emphasis; icon-only controls do not scale.
  const scaleOf = (t: string) => Number(/matrix\(([^,]+)/.exec(t)?.[1] ?? 1);
  const failures: string[] = [];
  // Controls whose hover could not be sampled (off-screen, covered, moved) are listed, not skipped
  // silently; a handful is tolerated, more means the crawl no longer covers the app.
  const MAX_UNHOVERABLE = 12;
  // A control that sits out of reach on one screen (below a scrolled panel) but is hovered on another record counts as hoverable.
  const hovered = new Set(rows.filter((r) => r.hover).map((r) => `${r.selector} | ${r.text}`));
  const unhoverable = rows.filter((r) => !r.hover && !r.disabled && !hovered.has(`${r.selector} | ${r.text}`)).map((r) => `${r.screen} | ${r.selector} | ${r.text}`);
  console.log(`H3 un-hoverable controls: ${unhoverable.length}\n${unhoverable.join("\n")}`);
  for (const r of rows) {
    if (!r.hover || r.disabled) continue;
    const id = `${r.screen} | ${r.selector} | ${r.text}`;
    if (r.emphRow) {
      // Wave 6 T1: the grow lives on the label; the row holding right-side content must stay put.
      if (!r.rowHover) failures.push(`no row hover sample: ${id}`);
      else {
        if (r.rowHover.stroke > 0) failures.push(`emph-row takes the faux bold itself: ${id}`);
        if (Math.abs(scaleOf(r.rowHover.transform) - 1) > 0.002) failures.push(`emph-row scales instead of its label (${r.rowHover.transform}): ${id}`);
      }
    }
    if (r.kind === "text") {
      const restWeight = r.emphRow ? r.labelRestWeight : r.rest.weight;
      if (r.sampled && r.hover.weight !== restWeight) failures.push(`hover changes weight ${restWeight}->${r.hover.weight}: ${id}`);
      if (!(r.hover.stroke > 0.2)) failures.push(`no faux bold: ${id}`);
      else if (r.hover.strokeColor !== r.hover.color) failures.push(`faux bold colour != text colour: ${id}`);
      if (Math.abs(scaleOf(r.hover.transform) - 1) > 0.002) failures.push(`text control grows (${r.hover.transform}): ${id}`);
    } else if (r.kind === "icon") {
      if (r.hover.stroke > 0) failures.push(`icon-only control has a faux bold: ${id}`);
      if (Math.abs(scaleOf(r.hover.transform) - 1) > 0.002) failures.push(`icon-only control scales: ${id}`);
    }
  }
  // UI wave 4 H4: keyboard focus gets exactly the hover treatment, with the same transition duration.
  for (const r of rows) {
    if (!r.sampled || !r.hover || r.disabled || !r.focus) continue;
    const id = `${r.screen} | ${r.selector} | ${r.text}`;
    if (r.emphRow) {
      if (!r.rowFocus) failures.push(`focus: no row sample: ${id}`);
      else {
        if (r.rowFocus.stroke > 0) failures.push(`focus: emph-row takes the faux bold itself: ${id}`);
        if (Math.abs(scaleOf(r.rowFocus.transform) - 1) > 0.002) failures.push(`focus: emph-row scales instead of its label (${r.rowFocus.transform}): ${id}`);
      }
    }
    if (r.kind === "text") {
      if (!(r.focus.stroke > 0.2)) failures.push(`focus: no faux bold: ${id}`);
      if (Math.abs(r.focus.stroke - r.hover.stroke) > 0.01) failures.push(`focus faux bold differs from hover: ${id}`);
      if (Math.abs(scaleOf(r.focus.transform) - 1) > 0.002) failures.push(`focus: text control grows (${r.focus.transform}): ${id}`);
      if (r.focus.duration !== r.hover.duration) failures.push(`focus duration ${r.focus.duration} != hover ${r.hover.duration}: ${id}`);
    } else if (r.kind === "icon") {
      if (r.focus.stroke > 0 || Math.abs(scaleOf(r.focus.transform) - 1) > 0.002) failures.push(`focus: icon-only control got emphasis: ${id}`);
    }
  }
  expect(failures, "emphasis exceptions").toEqual([]);
  expect(skipped, "crawl steps skipped").toEqual([]);
  expect(unhoverable.length, `un-hoverable controls (cap ${MAX_UNHOVERABLE}):\n${unhoverable.join("\n")}`).toBeLessThanOrEqual(MAX_UNHOVERABLE);
  expect(rows.length, "inventory printed").toBeGreaterThanOrEqual(60);
  expect(screens.length).toBeGreaterThanOrEqual(8);
});

// UI wave 4 H2: the one emphasis rule (owner: no-shift faux bold). Each named control must get a text
// stroke and no grow on hover (after 250 ms), keep its layout width, and move no neighbour.
async function assertEmphasis(page: Page, loc: Locator, label: string) {
  const el = loc.first();
  await el.scrollIntoViewIfNeeded();
  await page.mouse.move(720, 892);
  await page.waitForTimeout(200);
  const siblings = async () =>
    el.evaluate((n) =>
      [...(n.parentElement?.children ?? [])].filter((c) => c !== n).map((c) => c.getBoundingClientRect().left),
    );
  const own = () =>
    el.evaluate((n) => {
      return { left: (n as HTMLElement).offsetLeft, w: (n as HTMLElement).offsetWidth };
    });
  const before = await siblings();
  const o0 = await own();
  await el.hover({ timeout: 8000 });
  await page.waitForTimeout(250);
  const got = await el.evaluate(readEmphasis);
  const after = await siblings();
  const o1 = await own();
  expect(got.stroke, `${label} stroke`).toBeGreaterThan(0.2);
  expect(got.strokeColor, `${label} stroke colour is currentColor`).toBe(got.color);
  expect(Math.abs(got.a - 1), `${label} scale x ${got.a}`).toBeLessThan(0.002);
  expect(Math.abs(got.d - 1), `${label} scale y ${got.d}`).toBeLessThan(0.002);
  expect(o1.w, `${label} layout width`).toBe(o0.w);
  expect(o1.left, `${label} layout left`).toBe(o0.left);
  before.forEach((x, i) => expect(Math.abs(after[i] - x), `${label} neighbour ${i} moved`).toBeLessThan(0.01));
  await page.mouse.move(720, 892);
}

test("H2 emphasis: no-shift faux bold and no grow on hover", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await assertEmphasis(page, page.locator(".popover-item").first(), "create menu row");
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Emphasis");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  // K3: Snapshot is an icon button: the icon grows 25 percent, the button neither grows nor takes the faux bold.
  const snapshot = page.locator(".snapshot-button");
  await snapshot.hover();
  await expect(snapshot.locator("svg")).toHaveCSS("transform", "matrix(1.25, 0, 0, 1.25, 0, 0)");
  await expect(snapshot).toHaveCSS("transform", "none");
  await expect(snapshot).toHaveCSS("text-shadow", "none");
  await expect(snapshot).toHaveCSS("border-top-width", "0px");
  await assertEmphasis(page, page.locator(".tabs-library"), "Projects tab");
  await assertEmphasis(page, page.locator(".sidebar .entry-main").first(), "sidebar entry");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.fill("Some words to keep");
  await editor.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments" }).click();
  await group(page, "Fragments").click();
  await expect(page.locator(".fragment-library")).toBeVisible();
  await group(page, "Research").click();
  await page.locator(".research-tabs button", { hasText: /^Notes/ }).first().click();
  await page.getByRole("button", { name: /^Add note/i }).first().click();
  await assertEmphasis(page, page.getByRole("button", { name: "Delete note" }), "Delete note");
  await group(page, "Settings").click();
  await assertEmphasis(page, page.locator(".settings-button").first(), "settings button");
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  await assertEmphasis(page, page.locator(".settings-row label").first(), "settings checkbox label");

  // A number input's Settings row is a div with a text span beside the input (MY09 tabs), not a label
  // around it, so nothing can grow around the input box: the row does not scale and the box keeps its size.
  await page.getByRole("tab", { name: "Goals", exact: true }).click();
  const numberField = page.locator(".settings-field:has(input[type=number])").first();
  const numberInput = numberField.locator("input[type=number]");
  await numberField.scrollIntoViewIfNeeded();
  await page.mouse.move(720, 892);
  const inputBefore = (await numberInput.boundingBox())!;
  await numberField.hover();
  await page.waitForTimeout(250);
  const nl = await numberField.evaluate((n) => new DOMMatrix(getComputedStyle(n).transform).a);
  expect(nl, "number-input row does not scale").toBeCloseTo(1, 3);
  const inputAfter = (await numberInput.boundingBox())!;
  expect(inputAfter.width, "number input keeps its width").toBeCloseTo(inputBefore.width, 3);
  expect(inputAfter.height, "number input keeps its height").toBeCloseTo(inputBefore.height, 3);

  // A checkbox label gets the same treatment from the keyboard (focus-visible on its input).
  await page.mouse.move(720, 892);
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const box = page.locator(".settings-row label input[type=checkbox]").first();
  await page.keyboard.press("Tab"); // a key press first, so the programmatic focus below is :focus-visible
  await box.focus();
  await expect(box).toBeFocused();
  await page.waitForTimeout(250);
  const kb = await box.locator("xpath=..").evaluate(readEmphasis);
  expect(kb.stroke, "checkbox label stroke on keyboard focus").toBeGreaterThan(0.2);
  expect(kb.a, "checkbox label scale on keyboard focus").toBeCloseTo(1, 3);
});

// UI wave 4 review finding 1: the interface emphasis must never reach the user's document.
test("H5 emphasis never touches links inside the document (editor)", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await createProject(page, "Emphasis links");
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.click();
  await clip(editor, "paste", { give: { html: '<p>See <a href="https://example.com/">linked words</a> here</p>', text: "See linked words here" } });
  const probe = async (loc: Locator) => {
    await page.mouse.move(720, 892);
    await page.waitForTimeout(200);
    await loc.hover();
    await page.waitForTimeout(250);
    return loc.evaluate(readEmphasis);
  };
  const inEditor = page.locator(".ProseMirror a").first();
  await expect(inEditor).toBeVisible();
  const e = await probe(inEditor);
  expect(e.stroke, "editor link stroke").toBe(0);
  expect(e.a, "editor link scale").toBe(1);
});

// UI wave 4 H4: Reduce Motion keeps the faux bold but drops the scale and every transition; danger stays red;
// a brand-new text button gets the treatment with no new CSS (drift probe).
test("H4 emphasis: Reduce Motion, danger colour and the drift probe", async ({ page }) => {
  test.setTimeout(300_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await createProject(page, "Emphasis H4");

  // dialog footer buttons (Snapshot name dialog): Cancel and Save get the full treatment
  await page.locator(".snapshot-button").click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await still(page);
  await assertEmphasis(page, page.locator(".dialog-actions button").first(), "dialog Cancel");
  await page.getByLabel("Snapshot name").fill("H4 snapshot"); // Save is disabled while the name is empty
  await assertEmphasis(page, page.locator(".dialog-actions button.primary"), "dialog Save");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // drift probe: a button nobody styled
  await page.evaluate(async () => {
    const b = document.createElement("button");
    b.id = "drift-probe";
    b.textContent = "Drift probe";
    b.style.cssText = "position:fixed;left:300px;top:300px;z-index:9999";
    document.body.appendChild(b);
  });
  await page.locator("#drift-probe").hover();
  await page.waitForTimeout(250);
  const drift = await page.locator("#drift-probe").evaluate(readEmphasis);
  expect(drift.stroke).toBeGreaterThan(0.2);
  expect(drift.a).toBeCloseTo(1, 3);
  // pressed text buttons use --duration-press, not the hover duration
  await page.mouse.down();
  await page.waitForTimeout(150);
  const pressed = await page.locator("#drift-probe").evaluate((n) => getComputedStyle(n).transitionDuration);
  await page.mouse.up();
  expect(pressed, "pressed text button uses --duration-press (80ms)").toBe("0.08s");
  await page.evaluate(() => document.getElementById("drift-probe")?.remove());

  // danger stays red: a danger control's hover colour is its rest colour
  await group(page, "Research").click();
  await page.locator(".research-tabs button", { hasText: /^Notes/ }).first().click();
  await page.getByRole("button", { name: /^Add note/i }).first().click();
  const del = page.getByRole("button", { name: "Delete note" });
  await page.mouse.move(720, 892);
  await page.waitForTimeout(200);
  const rest = await del.evaluate((n) => getComputedStyle(n).color);
  await del.hover();
  await page.waitForTimeout(250);
  const hov = await del.evaluate((n) => getComputedStyle(n).color);
  expect(hov).toBe(rest);
  const [r, g] = hov.match(/\d+/g)!.map(Number);
  expect(r, `danger colour ${hov}`).toBeGreaterThan(g + 40);

  // Reduce Motion
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.mouse.move(720, 892);
  await page.waitForTimeout(200);
  await del.hover();
  await page.waitForTimeout(250);
  const rm = await del.evaluate(readEmphasis);
  expect(rm.stroke, "stroke kept under Reduce Motion").toBeGreaterThan(0.2);
  expect(rm.a, "scale dropped under Reduce Motion").toBeCloseTo(1, 3);
  expect(rm.duration).toBe("0s");
});
