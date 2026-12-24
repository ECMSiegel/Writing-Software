import { expect, test, type Locator, type Page } from "@playwright/test";
import { setPageView, setZoom } from "./pages-helpers";

// WS-3 (0.7.0): when the page is drawn smaller than the zoom says, the zoom control reads "Fit n%" for the pane
// you are writing in (W7: shown under 0.995; n = round(zoom x drawn scale)). The menu still ticks the chosen zoom
// and the control's name stays "Editor zoom". Every reading logs the drawn scale and whether the sheet is clipped,
// and the expected number comes from the focused pane's drawn .editor-paper width over 816 x zoom / 100 (Letter).

const LETTER = 816;

async function frames(page: Page, n: number) {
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

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await expect(page.locator(".editor-paper").first()).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

async function openResearch(page: Page) {
  if (await page.locator(".sidebar-shell.is-overlay").count()) {
    await page.getByRole("button", { name: "Show sidebar" }).click();
    await expect(page.locator(".sidebar")).toBeVisible();
  }
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
}

/** Writing panes for the sections named, opened from the sidebar (the first is "Opening", the project's own). */
async function writers(page: Page, titles: string[], add = true) {
  if (add) for (const title of titles.slice(1)) await addSection(page, title);
  await row(page, titles[0]).click();
  for (const title of titles.slice(1)) await row(page, title).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(titles.length);
}

/** Puts the caret in a split pane's editor, which makes that pane the focused one. */
async function focusPane(page: Page, side: "left" | "middle" | "right") {
  await page.locator(`.split-pane[data-side="${side}"] .ProseMirror`).click();
  await expect(page.locator(`.split-pane[data-side="${side}"]`)).toHaveAttribute("data-focused", "");
}

/** The zoom trigger on the bar, or (when zoom is folded) inside More formatting, which this opens. */
async function trigger(page: Page): Promise<{ button: Locator; inMore: boolean }> {
  const bar = page.locator(".format-bar");
  const onBar = bar.getByRole("button", { name: "Editor zoom", exact: true });
  if (await onBar.count()) return { button: onBar, inMore: false };
  await bar.getByRole("button", { name: "More formatting", exact: true }).click();
  const inMore = page.getByRole("dialog", { name: "More formatting" }).getByRole("button", { name: "Editor zoom", exact: true });
  await expect(inMore).toBeVisible();
  return { button: inMore, inMore: true };
}

type Reading = { text: string; cut: boolean; need: number; room: number; paper: number; scale: number; clipped: boolean; inMore: boolean };

/** What the zoom control says and what the focused pane draws, logged under `label`. Closes More if it opened it. */
async function reading(page: Page, label: string, zoom = 100): Promise<Reading> {
  await frames(page, 2);
  const { button, inMore } = await trigger(page);
  const seen = await button.evaluate((el, z) => {
    const value = el.querySelector<HTMLElement>(".dropdown-value")!;
    const paper = (document.querySelector(".split-pane[data-focused] .editor-paper") ?? document.querySelector(".editor-paper")) as HTMLElement;
    const scroller = paper.closest(".writer-scroll") as HTMLElement;
    const rect = paper.getBoundingClientRect();
    return {
      text: (value.textContent ?? "").trim(),
      cut: value.scrollWidth > value.clientWidth,
      need: value.scrollWidth,
      room: value.clientWidth,
      paper: Math.round(rect.width * 100) / 100,
      scale: rect.width / ((816 * z) / 100),
      clipped: rect.right > scroller.getBoundingClientRect().right + 0.5,
    };
  }, zoom);
  console.log(`WS-3 ${label}: ${JSON.stringify({ ...seen, scale: Math.round(seen.scale * 1000) / 1000, inMore, zoom })}`);
  if (inMore) {
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog", { name: "More formatting" })).toHaveCount(0);
  }
  return { ...seen, inMore };
}

/** The text the control must show for this drawn page: "Fit n%" under 0.995 of the zoom, else the zoom. */
function expectReading(r: Reading, zoom: number, what: string) {
  if (r.scale < 0.995) {
    expect(r.text, `${what}: Fit and a number`).toMatch(/^Fit \d+%$/);
    const n = Number.parseInt(r.text.slice(4), 10);
    expect(Math.abs(n - (r.paper * 100) / LETTER), `${what}: ${r.text} vs drawn ${r.paper} px`).toBeLessThanOrEqual(0.6);
  } else {
    expect(r.text, `${what}: the zoom alone`).toBe(`${zoom}%`);
  }
  expect(r.cut, `${what}: the trigger's text is whole`).toBe(false);
}

test("(a) at 1440 x 900 with Research open the trigger reads Fit 91% and its menu still ticks 100%", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label a");
  await openResearch(page);
  const r = await reading(page, "(a) 1440 Research");
  expect(r.scale, "the page is drawn under its zoom here").toBeLessThan(0.995);
  expectReading(r, 100, "(a)");
  expect(r.text).toBe("Fit 91%");
  const button = page.locator(".format-bar").getByRole("button", { name: "Editor zoom", exact: true });
  await expect(button).toHaveAccessibleName("Editor zoom");
  // Nothing is saved by looking (Decision 17): a resize there and back and the menu opened and closed.
  const stored = () =>
    page.evaluate(() => JSON.stringify(Object.entries(localStorage).filter(([k]) => !k.startsWith("folio.preview.project") && !k.startsWith("folio.recovery")).sort()));
  const before = await stored();
  await button.click();
  const menu = page.getByRole("listbox", { name: "Editor zoom" });
  await expect(menu).toBeVisible();
  await expect(button).toHaveText("Fit 91%");
  await expect(menu.locator('[role="option"][aria-selected="true"]')).toHaveText("100%");
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await page.setViewportSize({ width: 1600, height: 900 });
  await frames(page, 2);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(button).toHaveText("Fit 91%");
  expect(await stored(), "no saved value changed").toBe(before);
});

test("(b) at 1280 x 800 with two writing panes the sidebar stays and the trigger reads Fit 58%", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Fit label b");
  await writers(page, ["Opening", "Two"]);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  const r = await reading(page, "(b) 1280 two writers");
  expectReading(r, 100, "(b)");
  expect(r.text).toBe("Fit 58%");
});

test("(b2) two panes at 1440 x 900 with the divider at 0.25 / 0.75: the trigger reads the focused pane's own number", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label b2");
  await writers(page, ["Opening", "Two"]);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  await divider.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await focusPane(page, "left");
  const narrow = await reading(page, "(b2) 1440 focus in the narrow pane");
  expectReading(narrow, 100, "(b2) narrow");
  expect(narrow.scale).toBeLessThan(0.995);
  await focusPane(page, "right");
  const wide = await reading(page, "(b2) 1440 focus in the wide pane");
  expectReading(wide, 100, "(b2) wide");
  expect(wide.text, "the two panes read different numbers").not.toBe(narrow.text);
  await focusPane(page, "left");
  expect((await reading(page, "(b2) 1440 back in the narrow pane")).text).toBe(narrow.text);
});

test("(b3) closing one of two panes returns the trigger to the single pane's number (no stale fit)", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Fit label b3");
  await writers(page, ["Opening", "Two"]);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  await divider.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await focusPane(page, "left");
  const split = await reading(page, "(b3) 2560 narrow pane before close");
  expectReading(split, 100, "(b3) 2560 split");
  expect(split.text).toMatch(/^Fit /);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  const single = await reading(page, "(b3) 2560 after close");
  expectReading(single, 100, "(b3) 2560 single");
  expect(single.text).toBe("100%");

  await page.setViewportSize({ width: 1440, height: 900 });
  await writers(page, ["Opening", "Two"], false);
  // The quarter divider above became the saved ratio: even it out (12 steps of 2% = 0.49).
  await divider.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowRight");
  await expect(divider).toHaveAttribute("aria-valuenow", "49");
  await focusPane(page, "left");
  const even = await reading(page, "(b3) 1440 even split");
  expectReading(even, 100, "(b3) 1440 split");
  expect(even.text).toMatch(/^Fit /);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator('.split-pane[data-side="right"]')).toHaveCount(0);
  expectReading(await reading(page, "(b3) 1440 after close"), 100, "(b3) 1440 single");
});

test("(c) at 2560 x 1415 the trigger reads 100%", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Fit label c");
  await openResearch(page);
  const r = await reading(page, "(c) 2560 Research");
  expectReading(r, 100, "(c)");
  expect(r.text).toBe("100%");
});

test("(d) where zoom sits in More, the More row shows the same Fit n%", async ({ page }) => {
  // At 460 px with the sidebar docked zoom has folded into More (tests/editor-toolbar.spec.ts measures it from 520 down).
  await page.setViewportSize({ width: 460, height: 800 });
  await createProject(page, "Fit label d");
  await expect(page.locator(".sidebar-shell.is-overlay:not(.is-revealed)")).toHaveCount(1);
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
  await expect(page.locator(".format-bar").getByRole("button", { name: "Editor zoom", exact: true })).toHaveCount(0);
  const r = await reading(page, "(d) 460 zoom in More");
  expect(r.inMore).toBe(true);
  expectReading(r, 100, "(d)");
  expect(r.text).toMatch(/^Fit /);
});

test("(e) in Continuous view the trigger reads the zoom only", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label e");
  await openResearch(page);
  await frames(page, 2); // the bar folds Page view into More in the frame after the panel opens
  await setPageView(page, false);
  await frames(page, 2);
  const { button, inMore } = await trigger(page);
  const text = ((await button.textContent()) ?? "").trim();
  console.log(`WS-3 (e) 1440 Research, continuous: ${JSON.stringify({ text, inMore })}`);
  expect(text).toBe("100%");
  if (inMore) await page.keyboard.press("Escape");
  await setPageView(page, true);
  expectReading(await reading(page, "(e) back in Page view"), 100, "(e) Page view again");
});

test("(f) the trigger's text is never cut, at every zoom from 50 to 150, with and without Research", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label f");
  // The room "Fit n%" needs, in the trigger's own font and in Futura (Settings can choose it), for the reviewer.
  const widths = await page.locator(".format-bar .dropdown-value").first().evaluate((el) => {
    const style = getComputedStyle(el);
    const ctx = document.createElement("canvas").getContext("2d")!;
    const out: Record<string, number> = {};
    for (const family of [style.fontFamily, "Futura"])
      for (const text of ["100%", "Fit 25%", "Fit 91%", "Fit 138%", "Fit 149%"]) {
        ctx.font = `${style.fontWeight} ${style.fontSize} ${family}`;
        out[`${family === "Futura" ? "Futura" : "UI"} ${text}`] = Math.ceil(ctx.measureText(text).width);
      }
    return { room: el.clientWidth, font: style.fontFamily, size: style.fontSize, ...out };
  });
  console.log(`WS-3 (f) text widths: ${JSON.stringify(widths)}`);
  for (const research of [false, true]) {
    if (research) await openResearch(page);
    for (const zoom of [50, 75, 100, 125, 150]) {
      await setZoom(page, zoom);
      expectReading(await reading(page, `(f) 1440 ${research ? "Research" : "sidebar only"} zoom ${zoom}`, zoom), zoom, `(f) zoom ${zoom}`);
    }
    await setZoom(page, 100);
  }
});

test("(g) three panes at 1700 x 1000: the trigger reads its own drawn page's Fit number", async ({ page }) => {
  await page.setViewportSize({ width: 1700, height: 1000 });
  await createProject(page, "Fit label g");
  await writers(page, ["Opening", "Two", "Three"]);
  for (const side of ["left", "middle", "right"] as const) {
    await focusPane(page, side);
    const r = await reading(page, `(g) 1700 three panes, focus ${side}`);
    expectReading(r, 100, `(g) ${side}`);
    expect(r.text).toMatch(/^Fit 5\d%$/);
  }
});

test("(h) a pane below the 25% floor reads Fit 25% and its sheet is clipped", async ({ page }) => {
  // A7: in a split the sidebar gives way before the panel, so only a panel wider than 390 still leaves a pane too narrow.
  await page.addInitScript(() => localStorage.setItem("personal-word.asidePanelWidth", "430"));
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit label h");
  await writers(page, ["Opening", "Two"]);
  await openResearch(page);
  await page.setViewportSize({ width: 850, height: 600 });
  await expect.poll(async () => (await reading(page, "(h) 850 two writers + Research")).clipped).toBe(true);
  const r = await reading(page, "(h) 850 settled");
  expectReading(r, 100, "(h)");
  expect(r.text).toBe("Fit 25%");
});

// SHOTS (Decision 8): 2560 x 1415 first, then 1440 x 900, 862 x 682 and 850 x 600; light and dark.
for (const scheme of ["light", "dark"] as const) {
  test(`SHOTS ${scheme}: the zoom control at rest, focused, with its menu, and per pane`, async ({ page }, testInfo) => {
    await page.emulateMedia({ colorScheme: scheme });
    const shot = (name: string) => page.screenshot({ path: testInfo.outputPath(`${name}-${scheme}.png`) });
    await page.setViewportSize({ width: 2560, height: 1415 });
    await createProject(page, `Fit shots ${scheme}`);
    await page.getByRole("textbox", { name: "Writing editor", exact: true }).fill("Some words to show where the page is.");
    await frames(page, 2);
    await shot("2560-rest");

    await page.setViewportSize({ width: 1440, height: 900 });
    await openResearch(page);
    const button = page.locator(".format-bar").getByRole("button", { name: "Editor zoom", exact: true });
    await expect(button).toHaveText(/^Fit /);
    await frames(page, 2);
    await shot("1440-research-rest");
    await button.focus();
    await page.keyboard.press("Enter");
    await expect(page.getByRole("listbox", { name: "Editor zoom" }).locator('[aria-selected="true"]')).toHaveText("100%");
    await page.waitForTimeout(400); // the menu's opening motion ends before the picture
    await shot("1440-research-menu-by-key");
    await page.keyboard.press("Escape");
    await expect(button).toBeFocused();
    await shot("1440-research-focus");

    for (const size of [{ width: 862, height: 682 }, { width: 850, height: 600 }]) {
      await page.setViewportSize(size);
      await frames(page, 3);
      await shot(`${size.width}x${size.height}-research-rest`);
      const { inMore } = await trigger(page);
      await shot(`${size.width}x${size.height}-research-zoom-control`);
      if (inMore) await page.keyboard.press("Escape");
    }

    await page.getByRole("button", { name: "Close research" }).click();
    await page.setViewportSize({ width: 1440, height: 900 });
    await writers(page, ["Opening", "Two"]);
    const divider = page.getByRole("separator", { name: "Resize split view" });
    await divider.focus();
    for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowLeft");
    await expect(divider).toHaveAttribute("aria-valuenow", "25");
    for (const size of [{ width: 2560, height: 1415 }, { width: 1440, height: 900 }, { width: 862, height: 682 }, { width: 850, height: 600 }]) {
      await page.setViewportSize(size);
      for (const side of ["left", "right"] as const) {
        await focusPane(page, side);
        await frames(page, 2);
        const { inMore } = await trigger(page);
        await shot(`${size.width}x${size.height}-split-quarter-focus-${side}`);
        if (inMore) await page.keyboard.press("Escape");
      }
    }
  });
}
