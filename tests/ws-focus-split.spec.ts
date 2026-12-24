import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

// WS-11 (0.7.0, ledger WS-m; owner decision 14): Focus mode hides split view's shared formatting bar too. "Go to
// formatting bar" (the focusToolbar action) draws it over the top of the panes and focuses it; Escape hides it and
// returns the caret; the pointer at the top edge of the editor area reveals it. Revealing and hiding it moves nothing
// else: not the top bar's section name, not the footers, not the caret, not either page (review V7).

/** An action's default chord, read from its definition (src/actions/defs/view.ts), never typed here. */
function chordOf(id: string): string {
  const defs = readFileSync("src/actions/defs/view.ts", "utf8");
  const m = new RegExp(`id: "${id}",[\\s\\S]*?defaultChord: \\{ ([^}]*)\\}`).exec(defs)!;
  const key = /key: "([^"]+)"/.exec(m[1])![1];
  const mods = [/meta: true/.test(m[1]) && "ControlOrMeta", /alt: true/.test(m[1]) && "Alt", /shift: true/.test(m[1]) && "Shift"].filter(Boolean);
  return [...mods, key.length === 1 ? key.toUpperCase() : key].join("+");
}
const focusToolbarChord = () => chordOf("focusToolbar");

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const bar = (page: Page) => page.locator(".format-bar");

/** Escape out of the bar by key: the focused button's tip goes first (K2), the next press hides the bar. */
async function leaveBar(page: Page) {
  await expect(page.getByRole("tooltip")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.keyboard.press("Escape");
}

async function frames(page: Page, n = 3) {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let left = count;
        const step = () => (--left <= 0 ? resolve() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n,
  );
}

async function start(page: Page, title: string, panes: 1 | 2, size = { width: 1800, height: 900 }) {
  await page.setViewportSize(size);
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editor(page)).toBeVisible();
  await editor(page).click();
  await page.keyboard.insertText("The first paragraph of the opening section, long enough to wrap a little on the page.");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("A second paragraph where the caret rests.");
  if (panes === 2) {
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Two");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    const row = (t: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + t) });
    await row("Opening").click();
    await row("Two").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await editor(page).click();
    await page.keyboard.press("ControlOrMeta+End");
  }
}

/** Focus mode on or off by its own chord (read from src/actions/defs/view.ts; the bar may be hidden, so no button). */
async function focusOn(page: Page, on: boolean) {
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.press(chordOf("focusMode"));
  // Focus mode dims every paragraph but the caret's.
  if (on) await expect(page.locator(".writer .focus-dim").first()).toBeAttached();
  else await expect(page.locator(".writer .focus-dim")).toHaveCount(0);
  await page.mouse.move(900, 600);
  await frames(page);
}

/** What must not move while the bar is revealed and hidden (review V7). */
async function still(page: Page) {
  await frames(page);
  return page.evaluate(() => {
    const round = (n: number) => Math.round(n * 10) / 10;
    const sel = window.getSelection();
    const caret = sel && sel.rangeCount && document.activeElement?.closest(".ProseMirror") ? sel.getRangeAt(0).getBoundingClientRect() : null;
    return {
      // The top bar's section name (its breadcrumb), not the save status beside it, which changes on its own.
      topbar: (document.querySelector("header.topbar .breadcrumb")?.textContent ?? "").trim(),
      footers: [...document.querySelectorAll(".pane-footer")].map((f) => (f.textContent ?? "").replace(/\s+/g, " ").trim()),
      papers: [...document.querySelectorAll<HTMLElement>(".editor-paper, .writing-surface")].map((p) => {
        const r = p.getBoundingClientRect();
        return { left: round(r.left), top: round(r.top) };
      }),
      caret: caret ? { left: round(caret.left), top: round(caret.top) } : null,
    };
  });
}

type Still = Awaited<ReturnType<typeof still>>;
function same(now: Still, was: Still, when: string, withCaret: boolean) {
  expect(now.topbar, `${when}: the top bar's section name`).toBe(was.topbar);
  expect(now.footers, `${when}: the footers`).toEqual(was.footers);
  expect(now.papers.length, `${when}: the pages`).toBe(was.papers.length);
  now.papers.forEach((p, i) => {
    expect(Math.abs(p.left - was.papers[i].left), `${when}: page ${i} left`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(p.top - was.papers[i].top), `${when}: page ${i} top`).toBeLessThanOrEqual(0.5);
  });
  if (withCaret) {
    expect(now.caret, `${when}: the caret is in the editor`).not.toBeNull();
    expect(Math.abs(now.caret!.left - was.caret!.left), `${when}: caret left`).toBeLessThanOrEqual(0.5);
    expect(Math.abs(now.caret!.top - was.caret!.top), `${when}: caret top`).toBeLessThanOrEqual(0.5);
  }
}

async function barState(page: Page) {
  return bar(page).evaluate((el) => {
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return {
      hidden: el.hasAttribute("data-focus-hidden"),
      revealed: el.hasAttribute("data-toolbar-revealed"),
      opacity: cs.opacity,
      pointer: cs.pointerEvents,
      position: cs.position,
      top: r.top,
      bottom: r.bottom,
      focused: el.contains(document.activeElement),
    };
  });
}

test("two panes at 1800 x 900: Focus mode hides the shared bar; the key and the pointer reveal it over the panes; nothing else moves", async ({ page }) => {
  await start(page, "Focus split", 2);
  const chord = focusToolbarChord();
  await expect(bar(page)).toHaveCount(1);
  await focusOn(page, true);

  // (a) the shared bar is hidden (once its slide out, --duration-base, has ended).
  await expect.poll(async () => (await barState(page)).opacity).toBe("0");
  const hidden = await barState(page);
  console.log(`WS-11 (a) split, Focus on: ${JSON.stringify(hidden)}`);
  expect(hidden.hidden, "(a) the shared bar has data-focus-hidden").toBe(true);
  expect(hidden.opacity, "(a) and is not drawn").toBe("0");
  expect(hidden.pointer, "(a) and takes no clicks").toBe("none");
  // (b) no reserved band in either pane.
  await expect(page.locator(".split-pane .writer[data-focus-toolbar], .writer[data-focus-toolbar]"), "(b) no pane reserves a band").toHaveCount(0);

  const before = await still(page);
  // (c) the key reveals it over the top of the panes, focused.
  await page.keyboard.press(chord);
  await expect.poll(async () => (await barState(page)).revealed).toBe(true);
  const shown = await barState(page);
  console.log(`WS-11 (c) split, revealed by key: ${JSON.stringify(shown)}`);
  expect(shown.opacity).toBe("1");
  expect(shown.focused, "(c) keyboard focus is in the bar").toBe(true);
  const header = (await page.locator(".split-pane-header").first().boundingBox())!;
  expect(shown.bottom, "(c) the bar overlaps the pane headers").toBeGreaterThan(header.y);
  expect(shown.top, "(c) from the top of the panes").toBeLessThanOrEqual(header.y + 0.5);
  same(await still(page), before, "(f) revealed by key", false);
  await leaveBar(page);
  await expect.poll(async () => (await barState(page)).revealed).toBe(false);
  await expect(editor(page)).toBeFocused();
  same(await still(page), before, "(f) hidden again after Escape", true);

  // (d) the pointer at the top edge of the editor area reveals it; leaving hides it.
  const area = (await page.locator(".editor-area").boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + 10);
  await expect.poll(async () => (await barState(page)).revealed, { message: "(d) the pointer reveals the bar" }).toBe(true);
  same(await still(page), before, "(f) revealed by pointer", false);
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await expect.poll(async () => (await barState(page)).revealed).toBe(false);
  same(await still(page), before, "(f) hidden again after the pointer left", false);

  // (e) Focus mode off: the bar is back in the layout above the panes.
  await focusOn(page, false);
  const back = await barState(page);
  console.log(`WS-11 (e) split, Focus off: ${JSON.stringify(back)}`);
  expect(back.hidden).toBe(false);
  expect(back.position, "(e) the bar is in the layout, not an overlay").not.toBe("absolute");
  const header2 = (await page.locator(".split-pane-header").first().boundingBox())!;
  expect(back.bottom, "(e) the bar sits above the pane headers").toBeLessThanOrEqual(header2.y + 0.5);
});

test("one pane at 1800 x 900: revealing and hiding the bar in Focus mode moves nothing else", async ({ page }) => {
  await start(page, "Focus single", 1);
  const chord = focusToolbarChord();
  await focusOn(page, true);
  expect((await barState(page)).hidden).toBe(true);
  await expect(page.locator(".writer[data-focus-toolbar]"), "a single pane keeps its reserved band").toHaveCount(1);
  const before = await still(page);
  await page.keyboard.press(chord);
  await expect.poll(async () => (await barState(page)).revealed).toBe(true);
  same(await still(page), before, "(f) one pane, revealed by key", false);
  await leaveBar(page);
  await expect.poll(async () => (await barState(page)).revealed).toBe(false);
  await expect(editor(page)).toBeFocused();
  same(await still(page), before, "(f) one pane, hidden after Escape", true);
  const area = (await page.locator(".writer").first().boundingBox())!;
  await page.mouse.move(area.x + area.width / 2, area.y + 10);
  await expect.poll(async () => (await barState(page)).revealed).toBe(true);
  same(await still(page), before, "(f) one pane, revealed by pointer", false);
  await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
  await expect.poll(async () => (await barState(page)).revealed).toBe(false);
  same(await still(page), before, "(f) one pane, hidden after the pointer left", false);
});

// SHOTS (card step 5), light and dark. Question: "Did anything but the bar move?"
for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
  test(`WS-11 shots: two panes in Focus mode at ${size.width} x ${size.height}, bar hidden, then revealed by key`, async ({ page }, testInfo) => {
    await start(page, `Focus shots ${size.width}`, 2, size);
    await focusOn(page, true);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      // The bar's slide out has ended (a picture mid-fade shows it over the top bar).
      await expect.poll(async () => (await barState(page)).opacity).toBe("0");
      await frames(page);
      await page.screenshot({ path: testInfo.outputPath(`ws11-split-focus-hidden-${size.width}x${size.height}-${scheme}.png`) });
      await page.keyboard.press(focusToolbarChord());
      await expect.poll(async () => (await barState(page)).revealed).toBe(true);
      await frames(page);
      await page.screenshot({ path: testInfo.outputPath(`ws11-split-focus-revealed-${size.width}x${size.height}-${scheme}.png`) });
      await leaveBar(page);
      await expect.poll(async () => (await barState(page)).revealed).toBe(false);
    }
  });
}

// SHOTS (review V7, for the owner; no default changes): a dense manuscript in Focus mode at 2560 x 1415, the sidebar
// shown and hidden. Question: "Which is calmer to write in?"
test("WS-11 shots: a dense manuscript in Focus mode at 2560 x 1415, sidebar shown and hidden", async ({ page }, testInfo) => {
  test.setTimeout(120_000);
  await start(page, "Focus dense", 1, { width: 2560, height: 1415 });
  for (let i = 2; i <= 12; i++) {
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill(`Section ${i}`);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  }
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Opening/ }).click();
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+End");
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(`Paragraph ${i + 3} of a dense opening, with enough words in it to fill most of a line on the page at this size.`);
  }
  // Two footnotes, through the Research panel's Notes tab (as tests/accessibility.spec.ts does).
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  for (let i = 0; i < 2; i++) {
    await editor(page).click();
    await page.keyboard.press("ControlOrMeta+End");
    await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
    await page.getByLabel("Footnote text", { exact: true }).last().fill(`A footnote, number ${i + 1}, with a sentence of note text.`);
  }
  await expect(editor(page).locator("[data-footnote-id]:not(.cite-inline)")).toHaveCount(2);
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await focusOn(page, true);
  for (const sidebar of ["shown", "hidden"] as const) {
    if (sidebar === "hidden") {
      await page.keyboard.press("Meta+Backslash");
      await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
      await page.mouse.move(1400, 700);
      await editor(page).click();
    }
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await frames(page, 4);
      await page.screenshot({ path: testInfo.outputPath(`ws11-dense-focus-sidebar-${sidebar}-2560x1415-${scheme}.png`) });
    }
  }
});
