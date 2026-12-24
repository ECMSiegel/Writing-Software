import { test, expect, type Locator, type Page } from "@playwright/test";
import { create } from "./pages-helpers";
import { activeTarget, clearFocusCalls, focusCalls, recordFocusCalls } from "./helpers/focusCalls";
import { showTuckedSidebar } from "./helpers/settings";

// KB-21 (owner decision 20): the formatting bar is one Tab stop. Left and Right move along it, Home and End go to its
// ends; a control's own keys (Down on a menu trigger) work as before; on "Font size", Enter starts typing a size and
// Enter or Escape goes back to moving along the bar.
// Shift+Tab in the text outdents and never leaves it (src/editor/indent.ts, handleIndent returns true; KB-k), so the
// bar is reached from the text with the "Go to formatting bar" chord, and Tab and Shift+Tab are pressed from the bar's
// neighbours (card says "Shift+Tab from the editor": see notes/KB-21.md, card says / code says).

type Mode = "plain" | "focus" | "split";
type Size = { width: number; height: number };
const WIDE: Size = { width: 2560, height: 1415 };
const USUAL: Size = { width: 1240, height: 840 };
const MORE_SIZES: Size[] = [{ width: 862, height: 682 }, { width: 850, height: 600 }];
const BAR = ".format-bar";

const writing = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
const bar = (page: Page) => page.locator(BAR);
const inBar = (page: Page) => page.locator(`${BAR} :focus`);

/** The bar's controls a keyboard can reach, in DOM order: countTabStops' rule (tests/helpers/baselineMeasures.ts)
 * without its tabIndex filter, so the list does not depend on the roving code. Runs in the page. */
const CONTROLS = `(() => {
  const root = document.querySelector(${JSON.stringify(BAR)});
  if (!root) return [];
  const selector = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable="true"]';
  return Array.from(root.querySelectorAll(selector)).filter((el) =>
    !el.disabled && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden"
    && !el.closest("[inert]") && !el.closest(".popover"));
})()`;
const nameOf = `((el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 40))`;

const controlNames = (page: Page) => page.evaluate(`${CONTROLS}.map(${nameOf})`) as Promise<string[]>;
/** Where focus is in the bar's control list (-1 outside it). */
const focusIndex = (page: Page) => page.evaluate(`${CONTROLS}.indexOf(document.activeElement)`) as Promise<number>;
const focusedName = (page: Page) =>
  page.evaluate(`document.activeElement ? ${nameOf}(document.activeElement) : ""`) as Promise<string>;
/** The bar's Tab stops: countTabStops' rule (tabIndex >= 0 included) inside the bar. */
const barTabStops = (page: Page) =>
  page.evaluate(`(() => {
    const root = document.querySelector(${JSON.stringify(BAR)});
    if (!root) return [];
    const selector = 'a[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable="true"]';
    return Array.from(root.querySelectorAll(selector)).filter((el) => el.tabIndex >= 0 && !el.disabled
      && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden" && !el.closest("[inert]"))
      .map(${nameOf});
  })()`) as Promise<string[]>;
/** The focused control shows the keyboard focus look: the ring on a button, the accent underline on a text box
 * (src/styles.css, input:focus-visible). */
const ringShown = (page: Page) =>
  page.evaluate(() => {
    const a = document.activeElement as HTMLElement | null;
    if (!a || !a.matches(":focus-visible")) return false;
    const style = getComputedStyle(a);
    return a instanceof HTMLInputElement ? style.borderBottomStyle === "solid" : style.outlineStyle !== "none";
  });

/** A new window size, then a wait until the bar has refitted to it: the resize event, the ResizeObserver and the redraw
 * each come a frame or more later, so a control read or a key pressed at once still meets the old bar. */
async function resizeAndFit(page: Page, size: Size) {
  await page.setViewportSize(size);
  await page.waitForFunction((width) => window.innerWidth === width, size.width);
  await page.evaluate(async (selector) => {
    const shape = () => {
      const root = document.querySelector(selector);
      return root ? `${root.clientWidth}|${Array.from(root.querySelectorAll("button, input, select")).filter((el) => !el.closest(".popover")).map((el) => el.getAttribute("aria-label") ?? el.textContent).join("|")}` : "";
    };
    let last = shape();
    for (let still = 0; still < 6; ) {
      await new Promise((r) => requestAnimationFrame(r));
      const now = shape();
      still = now === last ? still + 1 : 0;
      last = now;
    }
  }, BAR);
}

async function addSection(page: Page, title: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** A project open with the caret in typed text; Focus mode (its bar hidden) or split view as asked. */
async function open(page: Page, mode: Mode, size: Size) {
  await page.setViewportSize(size);
  await recordFocusCalls(page);
  await create(page, "Bar stop");
  if (mode === "split") {
    await addSection(page, "Two");
    const row = (title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
    await showTuckedSidebar(page);
    await row("Opening").click();
    await showTuckedSidebar(page);
    await row("Two").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
  }
  await writing(page).click();
  await page.keyboard.type("Some words to format.");
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  if (mode === "focus") {
    await page.keyboard.press("Meta+Shift+f");
    await expect(bar(page)).toHaveAttribute("data-focus-hidden", "");
    await expect(bar(page)).not.toHaveAttribute("data-toolbar-revealed", "");
  }
  await expect(bar(page)).toHaveCount(1);
}

/** From the caret in the text into the bar with the "Go to formatting bar" chord (in Focus mode it also reveals the bar). */
async function enterBar(page: Page) {
  await page.keyboard.press("Meta+Alt+t");
  await expect(inBar(page)).toHaveCount(1);
}

const named = (name: string, n: string) => n === name || n.startsWith(name + " (");

/** Moves along the bar with ArrowRight (from Home) until the control named `name` has focus. */
async function arrowTo(page: Page, name: string) {
  await page.keyboard.press("Home");
  for (let i = 0; i < 80 && !named(name, await focusedName(page)); i++) await page.keyboard.press("ArrowRight");
  expect(named(name, await focusedName(page)), `focus on ${name}, not ${await focusedName(page)}`).toBe(true);
}

const MODES: Mode[] = ["plain", "focus", "split"];

// (k), first: every control of the bar is reached, in DOM order, none skipped and none twice; and back again.
for (const mode of MODES) {
  test(`(k) ${mode}: ArrowRight from the first stop visits every control of the bar in DOM order, Font size among them; ArrowLeft walks back`, async ({ page }) => {
    await open(page, mode, WIDE);
    if (mode === "plain") await expect(bar(page).getByRole("button", { name: "More formatting" })).toHaveCount(0);
    await enterBar(page);
    await expect(bar(page).locator(".popover")).toHaveCount(0);
    const names = await controlNames(page);
    test.info().annotations.push({ type: "controls", description: names.join(" | ") });
    expect(names.length).toBeGreaterThan(20);
    expect(names).toContain("Font size");
    await page.keyboard.press("Home");
    const forward: number[] = [await focusIndex(page)];
    for (let i = 0; i < names.length + 5; i++) {
      await page.keyboard.press("ArrowRight");
      const at = await focusIndex(page);
      if (at === forward[forward.length - 1]) break;
      forward.push(at);
    }
    expect(forward).toEqual(names.map((_, i) => i));
    const back: number[] = [await focusIndex(page)];
    for (let i = 0; i < names.length + 5; i++) {
      await page.keyboard.press("ArrowLeft");
      const at = await focusIndex(page);
      if (at === back[back.length - 1]) break;
      back.push(at);
    }
    expect(back).toEqual(names.map((_, i) => names.length - 1 - i));
  });
}

for (const size of [WIDE, USUAL]) {
  const at = `${size.width} x ${size.height}`;

  test(`(a) (b) at ${at}: the bar is one Tab stop; one Shift+Tab or Tab leaves it and one Tab or Shift+Tab comes back`, async ({ page }) => {
    await open(page, "plain", size);
    expect(await barTabStops(page)).toHaveLength(1);
    await enterBar(page);
    expect(await barTabStops(page)).toHaveLength(1);
    const stop = await focusIndex(page);
    await page.keyboard.press("Shift+Tab");
    await expect(inBar(page)).toHaveCount(0);
    await page.keyboard.press("Tab");
    expect(await focusIndex(page)).toBe(stop);
    // One Tab leaves too (into the text, where Shift+Tab outdents, so the chord comes back).
    await page.keyboard.press("Tab");
    await expect(inBar(page)).toHaveCount(0);
    await enterBar(page);
    expect(await focusIndex(page)).toBe(stop);
  });

  test(`(c) (d) at ${at}: arrows move along the bar with the ring, stop at the ends, and the bar remembers its place`, async ({ page }) => {
    await open(page, "plain", size);
    await enterBar(page);
    const names = await controlNames(page);
    await page.keyboard.press("Home");
    expect(await focusIndex(page)).toBe(0);
    await clearFocusCalls(page);
    await page.keyboard.press("ArrowRight");
    expect(await focusIndex(page)).toBe(1);
    expect(await ringShown(page)).toBe(true);
    expect(await focusCalls(page)).toContainEqual({ target: await activeTarget(page), focusVisible: true });
    await page.keyboard.press("ArrowLeft");
    expect(await focusIndex(page)).toBe(0);
    await page.keyboard.press("ArrowLeft");
    expect(await focusIndex(page)).toBe(0);
    await page.keyboard.press("End");
    expect(await focusIndex(page)).toBe(names.length - 1);
    await page.keyboard.press("ArrowRight");
    expect(await focusIndex(page)).toBe(names.length - 1);
    await page.keyboard.press("Home");
    expect(await focusIndex(page)).toBe(0);
    // (d) Three steps right, out with Shift+Tab, back with Tab: the same fourth control, with the ring.
    for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
    expect(await focusIndex(page)).toBe(3);
    await page.keyboard.press("Shift+Tab");
    await expect(inBar(page)).toHaveCount(0);
    await page.keyboard.press("Tab");
    expect(await focusIndex(page)).toBe(3);
    expect(await ringShown(page)).toBe(true);
    // And out into the text with Tab, back with the chord: still the fourth.
    await page.keyboard.press("Tab");
    await expect(inBar(page)).toHaveCount(0);
    await expect(writing(page)).toBeFocused();
    await enterBar(page);
    expect(await focusIndex(page)).toBe(3);
  });
}

// (e) and (m): the font menu keeps its own keys; with it open the arrows stay in it; Escape gives the bar back.
for (const mode of MODES) {
  test(`(e) (m) ${mode}: Down opens the font menu, Left and Right do not move along the bar while it is open, Escape returns to the trigger and Right moves on`, async ({ page }) => {
    await open(page, mode, USUAL);
    await enterBar(page);
    await arrowTo(page, "Font family");
    const trigger = bar(page).getByRole("button", { name: "Font family" });
    await page.keyboard.press("ArrowDown");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    const listbox = page.getByRole("listbox", { name: "Font family" });
    await expect(listbox).toBeVisible();
    const focusInMenu = () => listbox.evaluate((el) => el.contains(document.activeElement));
    expect(await focusInMenu()).toBe(true);
    for (const key of ["ArrowRight", "ArrowLeft", "ArrowRight"]) {
      await page.keyboard.press(key);
      expect(await focusInMenu(), `${key} stays in the open menu (focus: ${await focusedName(page)} ${await focusIndex(page)})`).toBe(true);
    }
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Escape");
    await expect(page.getByRole("listbox", { name: "Font family" })).toHaveCount(0);
    await expect(trigger).toBeFocused();
    const before = await focusIndex(page);
    await page.keyboard.press("ArrowRight");
    expect(await focusIndex(page)).toBe(before + 1);
    if (mode === "focus") await expect(bar(page)).toHaveAttribute("data-toolbar-revealed", "");
  });
}

// (f): More is one control of the line; what it holds is not.
for (const size of MORE_SIZES) {
  for (const mode of MODES) {
    test(`(f) ${mode} at ${size.width} x ${size.height}: ArrowRight reaches More formatting, Enter opens it, its controls are not bar stops, Escape returns to it`, async ({ page }) => {
      await open(page, mode, size);
      await enterBar(page);
      const more = bar(page).getByRole("button", { name: "More formatting" });
      await expect(more).toHaveCount(1);
      const names = await controlNames(page);
      await arrowTo(page, "More formatting");
      expect(await ringShown(page)).toBe(true);
      await page.keyboard.press("Enter");
      const panel = page.getByRole("dialog", { name: "More formatting" });
      await expect(panel).toBeVisible();
      const inside = await panel.evaluate((el) =>
        Array.from(el.querySelectorAll<HTMLElement>("button, input, select, [tabindex]"))
          .filter((c) => c !== el && c.getClientRects().length > 0)
          .map((c) => (c.getAttribute("aria-label") || c.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40)));
      expect(inside.length).toBeGreaterThan(0);
      for (const name of inside) expect(names, `"${name}" is inside More, not on the line`).not.toContain(name);
      expect(await barTabStops(page).then((s) => s.filter((n) => !inside.includes(n)))).toHaveLength(1);
      await page.keyboard.press("Escape");
      await expect(panel).toHaveCount(0);
      await expect(more).toBeFocused();
    });
  }
}

test("(g) with the spacing panel open, Tab moves inside the panel as before", async ({ page }) => {
  await open(page, "plain", WIDE);
  await enterBar(page);
  await arrowTo(page, "Line and paragraph spacing");
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Line and paragraph spacing" });
  await expect(panel).toBeVisible();
  await page.keyboard.press("Tab");
  expect(await panel.evaluate((el) => el.contains(document.activeElement) && el !== document.activeElement)).toBe(true);
  await page.keyboard.press("Tab");
  expect(await panel.evaluate((el) => el.contains(document.activeElement))).toBe(true);
});

async function openShortcuts(page: Page) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Shortcuts", exact: true }).click();
  const section = page.getByRole("region", { name: "Shortcuts" });
  await expect(section).toBeVisible();
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
  return section;
}

/** The chord shows the hidden bar with focus on its one Tab stop and the ring asked for. */
async function chordShowsBar(page: Page, chord: string) {
  await clearFocusCalls(page);
  await page.keyboard.press(chord);
  await expect(inBar(page)).toHaveCount(1);
  await expect(bar(page)).toHaveAttribute("data-toolbar-revealed", "");
  expect(await barTabStops(page)).toHaveLength(1);
  expect(await page.evaluate(() => (document.activeElement as HTMLElement).tabIndex)).toBe(0);
  expect(await focusCalls(page)).toContainEqual({ target: await activeTarget(page), focusVisible: true });
  expect(await ringShown(page)).toBe(true);
}

test("(h) (h2) Focus mode: the Go to formatting bar chord lands on the bar's one stop with the ring, Escape returns the caret, the place is kept; a reassigned chord replaces the old one", async ({ page }) => {
  await open(page, "focus", USUAL);
  await chordShowsBar(page, "Meta+Alt+t");
  await page.keyboard.press("Home");
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
  expect(await focusIndex(page)).toBe(3);
  const fourth = await focusedName(page);
  await page.keyboard.press("Escape"); // the button's tip takes the first one (K2)
  await page.keyboard.press("Escape");
  await expect(bar(page)).not.toHaveAttribute("data-toolbar-revealed", "");
  await expect(writing(page)).toBeFocused();
  await chordShowsBar(page, "Meta+Alt+t");
  expect(await focusedName(page)).toBe(fourth);
  await page.keyboard.press("Escape"); // the tip
  await page.keyboard.press("Escape");
  await expect(writing(page)).toBeFocused();

  // (h2) Settings > Shortcuts: Ctrl+Option+B for the action; the old chord then does nothing.
  const section = await openShortcuts(page);
  const row = section.locator('[data-shortcut="focusToolbar"]');
  await row.getByRole("button", { name: "Change" }).click();
  await page.keyboard.press("Control+Alt+b");
  await expect(row.locator(".shortcut-chord")).toHaveText("⌃⌥B");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("region", { name: "Shortcuts" })).toHaveCount(0);
  await writing(page).click();
  // The pointer away from the top of the writing area (near the top it reveals the bar, by design).
  await page.mouse.move(USUAL.width / 2, USUAL.height - 20);
  await expect(bar(page)).not.toHaveAttribute("data-toolbar-revealed", "");
  await page.keyboard.press("Meta+Alt+t");
  await expect(inBar(page)).toHaveCount(0);
  await expect(writing(page)).toBeFocused();
  await chordShowsBar(page, "Control+Alt+b");
  expect(await focusedName(page)).toBe(fourth);
});

test("(i) split view: the shared bar is one Tab stop and the arrows move along it", async ({ page }) => {
  await open(page, "split", USUAL);
  expect(await barTabStops(page)).toHaveLength(1);
  await enterBar(page);
  await page.keyboard.press("Home");
  await page.keyboard.press("ArrowRight");
  expect(await focusIndex(page)).toBe(1);
  expect(await barTabStops(page)).toHaveLength(1);
});

test("(j) moving along the bar writes nothing to storage", async ({ page }) => {
  await open(page, "plain", USUAL);
  const storage = () => page.evaluate(() => JSON.stringify(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
  const before = await storage();
  await enterBar(page);
  for (const key of ["ArrowRight", "ArrowRight", "End", "ArrowLeft", "Home"]) await page.keyboard.press(key);
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await expect(inBar(page)).toHaveCount(1);
  expect(await storage()).toBe(before);
});

// (l): the size box does not trap the arrows.
const sizeBox = (page: Page) => bar(page).getByRole("spinbutton", { name: "Font size" });
const navState = (box: Locator) =>
  box.evaluate((el: HTMLInputElement) => ({ readOnly: el.readOnly, nav: el.getAttribute("data-bar-nav") }));

for (const mode of MODES) {
  test(`(l) ${mode}: Font size is a plain stop by arrow; Enter edits it, Enter or Escape returns to moving along the bar`, async ({ page }) => {
    await open(page, mode, USUAL);
    await enterBar(page);
    await arrowTo(page, "Font size");
    const box = sizeBox(page);
    expect(await navState(box)).toEqual({ readOnly: true, nav: "true" });
    expect(await ringShown(page)).toBe(true);
    await page.keyboard.press("ArrowRight");
    expect(named("Increase font size", await focusedName(page))).toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect(box).toBeFocused();
    // Enter starts editing with the text selected: typing replaces it and applies at once.
    await page.keyboard.press("Enter");
    expect(await navState(box)).toEqual({ readOnly: false, nav: null });
    await page.keyboard.type("14");
    await expect(box).toHaveValue("14");
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("ArrowRight");
    await expect(box).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(box).toBeFocused();
    expect(await navState(box)).toEqual({ readOnly: true, nav: "true" });
    await expect(box).toHaveValue("14");
    await page.keyboard.press("ArrowRight");
    expect(named("Increase font size", await focusedName(page))).toBe(true);
    await page.keyboard.press("ArrowLeft");
    await expect(box).toBeFocused();
    // An out-of-range draft, then Escape: the applied size shows again, focus stays, the bar stays shown.
    await page.keyboard.press("Enter");
    await box.fill("999");
    await page.keyboard.press("Escape");
    await expect(box).toBeFocused();
    await expect(box).toHaveValue("14");
    expect(await navState(box)).toEqual({ readOnly: true, nav: "true" });
    await expect(bar(page)).toBeVisible();
    if (mode === "focus") {
      await expect(bar(page)).toHaveAttribute("data-toolbar-revealed", "");
      // A second Escape does what Escape does on the bar: in Focus mode it hides the bar and returns the caret.
      await page.keyboard.press("Escape");
      await expect(bar(page)).not.toHaveAttribute("data-toolbar-revealed", "");
      await expect(writing(page)).toBeFocused();
      // The text takes its focus again a frame later: a person's next key is never that close.
      await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
      await enterBar(page);
      await expect(box).toBeFocused();
    }
    // Tab and Shift+Tab while editing leave the bar as from any stop; coming back finds the box in its navigation state.
    await page.keyboard.press("Enter");
    expect(await navState(box)).toEqual({ readOnly: false, nav: null });
    await page.keyboard.press("Tab");
    await expect(inBar(page)).toHaveCount(0);
    // Back: Shift+Tab from where Tab went (split view: the divider), or the chord from the text (Shift+Tab outdents there).
    if (await page.evaluate(() => !!(document.activeElement as HTMLElement | null)?.isContentEditable)) await enterBar(page);
    else await page.keyboard.press("Shift+Tab");
    await expect(box).toBeFocused();
    expect(await navState(box)).toEqual({ readOnly: true, nav: "true" });
    await page.keyboard.press("Enter");
    expect(await navState(box)).toEqual({ readOnly: false, nav: null });
    await page.keyboard.press("Shift+Tab");
    await expect(inBar(page)).toHaveCount(0);
    await page.keyboard.press("Tab");
    await expect(box).toBeFocused();
    expect(await navState(box)).toEqual({ readOnly: true, nav: "true" });
    // A pointer click starts editing at once.
    await box.click();
    expect(await navState(box)).toEqual({ readOnly: false, nav: null });
    await page.keyboard.press("ControlOrMeta+a");
    await page.keyboard.type("16");
    await expect(box).toHaveValue("16");
  });
}

test("(n) the pressed look and the ring show on different controls; a focused group folding into More leaves focus on More formatting", async ({ page }) => {
  await open(page, "plain", WIDE);
  await page.keyboard.press("Meta+a");
  await page.keyboard.press("Meta+b");
  const bold = bar(page).getByRole("button", { name: /^Bold/ });
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  await enterBar(page);
  await arrowTo(page, "Italic");
  const italic = bar(page).getByRole("button", { name: /^Italic/ });
  await expect(italic).toBeFocused();
  expect(await ringShown(page)).toBe(true);
  await expect(italic).toHaveAttribute("aria-pressed", "false");
  await expect(bold).toHaveAttribute("aria-pressed", "true");
  const look = (el: Locator) => el.evaluate((b) => ({ color: getComputedStyle(b).color, outline: getComputedStyle(b).outlineStyle }));
  const boldLook = await look(bold);
  const underlineLook = await look(bar(page).getByRole("button", { name: /^Underline/ }));
  expect(boldLook.outline).toBe("none");
  expect(boldLook.color, "Bold is drawn pressed").not.toBe(underlineLook.color);

  // Narrow the window until the group holding the focused control folds into More.
  await arrowTo(page, "Headings");
  const headings = bar(page).getByRole("button", { name: "Headings", exact: true });
  let width = WIDE.width;
  while ((await headings.count()) > 0 && width > 500) {
    width -= 80;
    await page.setViewportSize({ width, height: WIDE.height });
  }
  await expect(headings).toHaveCount(0);
  await expect(bar(page).getByRole("button", { name: "More formatting" })).toBeFocused();
  expect(await barTabStops(page)).toHaveLength(1);
});

for (const mode of ["plain", "focus"] as const) {
  test(`(n2) ${mode}: a group folding into More after focus has left the bar moves no focus and reveals nothing`, async ({ page }) => {
    await open(page, mode, WIDE);
    await enterBar(page);
    await arrowTo(page, "Headings");
    await writing(page).click();
    await page.keyboard.type(" More.");
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    if (mode === "focus") await expect(bar(page)).not.toHaveAttribute("data-toolbar-revealed", "");
    const headings = bar(page).getByRole("button", { name: "Headings", exact: true });
    let width = WIDE.width;
    while ((await headings.count()) > 0 && width > 500) {
      width -= 80;
      await page.setViewportSize({ width, height: WIDE.height });
    }
    await expect(headings).toHaveCount(0);
    await page.waitForTimeout(300);
    await expect(inBar(page), "focus stays on the page").toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    if (mode === "focus") await expect(bar(page)).not.toHaveAttribute("data-toolbar-revealed", "");
  });
}

const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

test("(n3) for every bar button that opens a panel or menu: leaving the bar from inside it, a later fold moves no focus", async ({ page }) => {
  await open(page, "plain", WIDE);
  const triggers = await page.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(BAR + " [aria-haspopup]")}))
    .filter((el) => !el.closest(".popover") && el.getClientRects().length > 0).map(${nameOf})`) as string[];
  expect(triggers.length, "the bar has panel and menu buttons").toBeGreaterThan(3);
  const folded: string[] = [];
  for (const name of triggers) {
    await resizeAndFit(page, WIDE);
    await writing(page).click();
    await enterBar(page);
    await arrowTo(page, name);
    // Insert image opens the file picker first; its popover (alternative text) opens once a picture is chosen.
    if (name === "Insert image") page.once("filechooser", (chooser) => void chooser.setFiles({ name: "dot.png", mimeType: "image/png", buffer: PNG }));
    await page.keyboard.press("Enter");
    const inPanel = () => page.evaluate(() => !!document.activeElement?.closest(".format-bar .popover"));
    // A panel that takes the focus does so a moment after it opens; into the others Tab goes.
    await expect.poll(inPanel, { timeout: 500 }).toBe(true).catch(() => {});
    if (name !== "Insert image" && !(await inPanel())) await page.keyboard.press("Tab");
    await expect.poll(inPanel, { message: `focus inside the panel or menu of ${name}` }).toBe(true);
    await writing(page).click();
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
    const present = () => page.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(BAR + " [aria-haspopup]")}))
      .filter((el) => !el.closest(".popover")).map(${nameOf}).includes(${JSON.stringify(name)})`) as Promise<boolean>;
    let width = WIDE.width;
    while ((await present()) && width > 500) {
      width -= 80;
      await resizeAndFit(page, { width, height: WIDE.height });
    }
    if (await present()) continue;
    folded.push(name);
    await page.waitForTimeout(200);
    await expect.soft(inBar(page), `after leaving ${name}'s panel and its fold, focus stays on the page`).toHaveCount(0);
    if (name === "Insert image") {
      // The chosen picture waits in its dialog: cancel it so the next walk starts from a closed bar.
      await resizeAndFit(page, WIDE);
      await bar(page).getByRole("button", { name: "Cancel", exact: true }).click();
    }
  }
  console.log(`(n3) triggers: ${triggers.join(", ")}; folded and checked: ${folded.join(", ")}`);
  expect(folded, "at least Headings and spacing fold").toEqual(expect.arrayContaining(["Headings", "Line and paragraph spacing"]));
});

/** Controls in the bar holding tabindex 0, greyed ones included (outside open panels). */
const zeroStops = (page: Page) =>
  page.evaluate(`Array.from(document.querySelectorAll(${JSON.stringify(BAR + ' [tabindex="0"]')}))
    .filter((el) => !el.closest(".popover")).map((el) => ${nameOf}(el) + (el.disabled ? " (greyed)" : ""))`) as Promise<string[]>;

test("(o) a remembered stop that greys out (Undo, then Redo) gives up its place: one stop, and the chord still lands in the bar", async ({ page }) => {
  await open(page, "plain", USUAL);
  const undo = bar(page).getByRole("button", { name: /^Undo/ });
  const redo = bar(page).getByRole("button", { name: /^Redo/ });
  for (const [control, name, key] of [[undo, "Undo", "Meta+z"], [redo, "Redo", "Meta+Shift+z"]] as const) {
    await enterBar(page);
    await arrowTo(page, name);
    await page.keyboard.press("Tab");
    await expect(inBar(page)).toHaveCount(0);
    await writing(page).click();
    for (let i = 0; i < 30 && !(await control.isDisabled()); i++) await page.keyboard.press(key);
    await expect(control).toBeDisabled();
    expect(await zeroStops(page), `${name} greyed`).toHaveLength(1);
    await page.keyboard.press("Meta+Alt+t");
    await expect(inBar(page), `the chord after ${name} greyed`).toHaveCount(1);
    expect(await page.evaluate(() => (document.activeElement as HTMLButtonElement).disabled)).toBe(false);
    expect(await zeroStops(page)).toHaveLength(1);
    await page.keyboard.press("Escape");
    await writing(page).click();
  }
});

// Step 8 pictures, light and dark. Each state is reached by real keys before the picture is taken.
for (const scheme of ["light", "dark"] as const) {
  test(`pictures (${scheme}): the ring after the chord, Home and three Rights; Bold pressed with Italic focused; Font size by arrow, then after Enter; More at the small sizes`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.emulateMedia({ colorScheme: scheme });
    for (const size of [WIDE, USUAL]) {
      await open(page, "plain", size);
      await enterBar(page);
      await page.keyboard.press("Home");
      for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowRight");
      expect(await ringShown(page)).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`ring-${size.width}x${size.height}-${scheme}.png`) });
      if (size === USUAL) {
        await page.keyboard.press("Escape");
        await writing(page).click();
        await page.keyboard.press("Meta+a");
        await page.keyboard.press("Meta+b");
        await enterBar(page);
        await arrowTo(page, "Italic");
        expect(await ringShown(page)).toBe(true);
        await page.screenshot({ path: test.info().outputPath(`bold-italic-${size.width}x${size.height}-${scheme}.png`) });
      }
      if (size === WIDE) {
        await arrowTo(page, "Font size");
        expect(await ringShown(page)).toBe(true);
        await page.screenshot({ path: test.info().outputPath(`size-nav-${size.width}x${size.height}-${scheme}.png`) });
        await page.keyboard.press("Enter");
        await page.screenshot({ path: test.info().outputPath(`size-edit-${size.width}x${size.height}-${scheme}.png`) });
      }
    }
    for (const size of MORE_SIZES) {
      await open(page, "plain", size);
      await enterBar(page);
      await arrowTo(page, "More formatting");
      expect(await ringShown(page)).toBe(true);
      await page.screenshot({ path: test.info().outputPath(`more-${size.width}x${size.height}-${scheme}.png`) });
    }
  });
}
