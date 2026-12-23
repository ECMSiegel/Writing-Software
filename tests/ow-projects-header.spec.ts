import { expect, test, type Page } from "@playwright/test";

// OW-3: the Projects page header row is one Tab stop. Left and Right move between the sort buttons and
// the column-resize handles in the order they appear, Home and End go to the ends, Tab leaves and the
// row remembers the control last used. Enter or Space on a handle starts keyboard resizing; the arrows
// then resize, Enter keeps the width, Escape puts the old one back, and leaving the handle keeps it.
// Browser preview storage only.

const seeds = ["One", "Two", "Three"].map((title, i) => ({
  id: `eeee000${i + 1}-0000-4000-8000-00000000000${i + 1}`,
  title,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-03-0" + (i + 1) + "T00:00:00.000Z",
}));

async function seed(page: Page, size = { width: 2560, height: 1415 }) {
  await page.setViewportSize(size);
  await page.goto("/");
  await page.evaluate((projects) => {
    for (const project of projects)
      localStorage.setItem(`folio.preview.project.${project.id}`, JSON.stringify({ ...project, revision: 1, order: [], entries: [] }));
  }, seeds);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(3);
}

/** The header's controls in DOM order, as "sort:Name" or "resize:Edited". */
const order = (page: Page) =>
  page.locator(".outline-header").evaluate((header) =>
    Array.from(header.querySelectorAll<HTMLElement>("button")).map((b) =>
      b.classList.contains("outline-resize")
        ? `resize:${b.getAttribute("aria-label")!.replace(/^Resize | column$/g, "")}`
        : `sort:${b.textContent!.replace(/[↑↓●]/g, "").trim()}`),
  );
const now = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || !el.closest(".outline-header")) return `outside:${el?.tagName}:${el?.getAttribute("aria-label") ?? el?.textContent?.slice(0, 20)}`;
    return el.classList.contains("outline-resize")
      ? `resize:${el.getAttribute("aria-label")!.replace(/^Resize | column$/g, "")}`
      : `sort:${el.textContent!.replace(/[↑↓●]/g, "").trim()}`;
  });
const headerStops = (page: Page) =>
  page.locator(".outline-header").evaluate((header) =>
    Array.from(header.querySelectorAll<HTMLElement>("button")).filter((b) => b.tabIndex >= 0).length);
const handle = (page: Page, name: string) => page.getByRole("separator", { name: `Resize ${name} column` });
const widthOf = async (page: Page, name: string) => Number(await handle(page, name).getAttribute("aria-valuenow"));
const focusVisible = (page: Page) => page.evaluate(() => document.activeElement?.matches(":focus-visible") ?? false);

/** Reaches a header control by real keys: the stop before the header is the sort menu button; Tab goes in. */
async function enterHeader(page: Page) {
  await page.locator(".outline-header").locator("button").first().focus();
  expect(await now(page)).toBe("sort:Name");
}
async function walkTo(page: Page, want: string) {
  await enterHeader(page);
  for (let i = 0; i < 20 && (await now(page)) !== want; i++) await page.keyboard.press("ArrowRight");
  expect(await now(page)).toBe(want);
}

test("the header row is one Tab stop; Tab and Shift+Tab leave it", async ({ page }) => {
  await seed(page);
  expect((await order(page)).length).toBeGreaterThanOrEqual(7);
  expect(await headerStops(page)).toBe(1);
  await enterHeader(page);
  await page.keyboard.press("Tab");
  expect(await now(page)).toMatch(/^outside:/);
  await page.keyboard.press("Shift+Tab");
  expect(await now(page)).toBe("sort:Name");
  await page.keyboard.press("Shift+Tab");
  expect(await now(page)).toMatch(/^outside:/);
  await page.keyboard.press("Tab");
  expect(await now(page)).toBe("sort:Name");
});

test("Right and Left walk the header in order and stop at the ends; Home and End jump", async ({ page }) => {
  await seed(page);
  const all = await order(page);
  await enterHeader(page);
  const seen = [await now(page)];
  for (let i = 1; i < all.length; i++) {
    await page.keyboard.press("ArrowRight");
    seen.push(await now(page));
    expect(await focusVisible(page)).toBe(true);
  }
  expect(seen).toEqual(all);
  // Right at the end: focus stays and nothing scrolls.
  const scroll = () => page.evaluate(() => [window.scrollX, window.scrollY, document.querySelector(".outline")!.scrollLeft]);
  const before = await scroll();
  await page.keyboard.press("ArrowRight");
  expect(await now(page)).toBe(all[all.length - 1]);
  expect(await scroll()).toEqual(before);
  for (let i = all.length - 1; i > 0; i--) await page.keyboard.press("ArrowLeft");
  expect(await now(page)).toBe(all[0]);
  await page.keyboard.press("ArrowLeft");
  expect(await now(page)).toBe(all[0]);
  await page.keyboard.press("End");
  expect(await now(page)).toBe(all[all.length - 1]);
  await page.keyboard.press("Home");
  expect(await now(page)).toBe(all[0]);
});

test("coming back lands on the control last used", async ({ page }) => {
  await seed(page);
  await walkTo(page, "sort:Words");
  await page.keyboard.press("Tab");
  expect(await now(page)).toMatch(/^outside:/);
  await page.keyboard.press("Shift+Tab");
  expect(await now(page)).toBe("sort:Words");
  expect(await focusVisible(page)).toBe(true);
  // From the stop before the header, Tab goes straight to the remembered control.
  await page.keyboard.press("Shift+Tab");
  const outside = await now(page);
  expect(outside).toMatch(/^outside:/);
  await page.keyboard.press("Tab");
  expect(await now(page)).toBe("sort:Words");
  await walkTo(page, "resize:Sections");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  expect(await now(page)).toBe("resize:Sections");
});

test("on a handle the arrows only move; Enter starts resizing, arrows resize by 8, Enter keeps", async ({ page }) => {
  await seed(page);
  await walkTo(page, "resize:Words");
  const w = await widthOf(page, "Words");
  const sortBefore = await page.locator(".outline-header [aria-sort]").count();
  await page.keyboard.press("ArrowRight");
  expect(await now(page)).toBe("sort:Sections");
  expect(await widthOf(page, "Words")).toBe(w);
  await page.keyboard.press("ArrowLeft");
  expect(await now(page)).toBe("resize:Words");
  await page.keyboard.press("Enter");
  // Starting is not sorting, and not a move.
  expect(await page.locator(".outline-header [aria-sort]").count()).toBe(sortBefore);
  expect(await now(page)).toBe("resize:Words");
  await expect(handle(page, "Words")).toHaveAccessibleDescription(/Resizing.*Enter keeps it.*Escape/);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowLeft");
  expect(await widthOf(page, "Words")).toBe(w + 8);
  expect(await now(page)).toBe("resize:Words");
  await page.keyboard.press("Enter");
  expect(await widthOf(page, "Words")).toBe(w + 8);
  await expect(handle(page, "Words")).toHaveAccessibleDescription(/Enter or Space.*arrow keys/);
  // Resizing is over: the arrows move again and the width stays.
  await page.keyboard.press("ArrowRight");
  expect(await now(page)).toBe("sort:Sections");
  expect(await widthOf(page, "Words")).toBe(w + 8);
});

test("Space starts resizing too; Escape puts the old width back", async ({ page }) => {
  await seed(page);
  await walkTo(page, "resize:Edited");
  const w = await widthOf(page, "Edited");
  await expect(handle(page, "Edited")).toHaveAccessibleDescription(/Enter or Space/);
  await page.keyboard.press("Space");
  for (let i = 0; i < 4; i++) await page.keyboard.press("ArrowRight");
  expect(await widthOf(page, "Edited")).toBe(w + 32);
  await page.keyboard.press("Escape");
  expect(await widthOf(page, "Edited")).toBe(w);
  expect(await now(page)).toBe("resize:Edited");
  // Escape ended it: an arrow moves focus now.
  await page.keyboard.press("ArrowRight");
  expect(await now(page)).toBe("sort:Words");
  expect(await widthOf(page, "Edited")).toBe(w);
});

test("leaving the handle mid-resize keeps the width and ends resizing", async ({ page }) => {
  await seed(page);
  await walkTo(page, "resize:Sections");
  const w = await widthOf(page, "Sections");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Tab");
  expect(await now(page)).toMatch(/^outside:/);
  expect(await widthOf(page, "Sections")).toBe(w + 16);
  await page.keyboard.press("Shift+Tab");
  expect(await now(page)).toBe("resize:Sections");
  await page.keyboard.press("ArrowLeft");
  expect(await now(page)).toBe("sort:Sections");
  expect(await widthOf(page, "Sections")).toBe(w + 16);
});

test("today's other keys on a sort button keep working", async ({ page }) => {
  await seed(page);
  const heading = page.locator(".outline-heading.col-words");
  await walkTo(page, "sort:Words");
  // Enter sorts.
  await page.keyboard.press("Enter");
  await expect(heading).toHaveAttribute("aria-sort", /.+/);
  expect(await now(page)).toBe("sort:Words");
  // Alt+Arrow moves the column and keeps focus on it.
  const labels = () => page.locator(".outline-heading:not(.col-name) .outline-sort-label").allTextContents();
  const first = (await labels()).map((t) => t.replace(/[↑↓]/g, "").trim()).slice(0, 2);
  expect(first).toEqual(["Edited", "Words"]);
  await page.keyboard.press("Alt+ArrowLeft");
  expect((await labels()).map((t) => t.replace(/[↑↓]/g, "").trim()).slice(0, 2)).toEqual(["Words", "Edited"]);
  await expect(page.locator(".outline-heading.col-words .outline-sort")).toBeFocused();
  // Shift+F10 opens the column menu.
  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menu", { name: "Columns" })).toBeVisible();
  await page.keyboard.press("Escape");
  // The header is still one stop afterwards.
  expect(await headerStops(page)).toBe(1);
});

test("a mouse drag of a handle still resizes and a click still sorts", async ({ page }) => {
  await seed(page);
  const heading = page.locator(".outline-heading.col-words");
  const box = (await handle(page, "Words").boundingBox())!;
  const edge = (await heading.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(edge.x + edge.width - 2, y);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width + 38, y, { steps: 6 });
  await page.mouse.up();
  expect((await heading.boundingBox())!.width).toBeCloseTo(edge.width + 40, 0);
  await page.mouse.click(edge.x + 20, edge.y + edge.height / 2);
  await expect(heading).toHaveAttribute("aria-sort", /.+/);
});

const PREFS = "folio.workspace.library";
/** The saved column widths (null when the key is absent), read straight from storage. */
const savedWidths = (page: Page) =>
  page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? "null")?.columnWidths ?? null, PREFS);

async function seedWidths(page: Page, widths: Record<string, number> | null) {
  await seed(page);
  if (widths) {
    await page.evaluate(([key, saved]) => localStorage.setItem(key as string, JSON.stringify({ columnWidths: saved })), [PREFS, widths]);
    await page.reload();
    await expect(page.locator(".project-row")).toHaveCount(3);
  }
}

for (const [label, widths] of [["no saved width", null], ["a saved width", { words: 100 }]] as const) {
  test(`Escape leaves the saved widths as they were (${label})`, async ({ page }) => {
    await seedWidths(page, widths);
    const before = await savedWidths(page);
    expect(before).toEqual(widths);
    await walkTo(page, "resize:Words");
    const w = await widthOf(page, "Words");
    // Enter, then Escape at once.
    await page.keyboard.press("Enter");
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    expect(await savedWidths(page)).toEqual(before);
    // Enter, arrows, Escape: the shown width goes back and nothing is saved.
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("ArrowRight");
    expect(await widthOf(page, "Words")).toBe(w + 16);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(150);
    expect(await widthOf(page, "Words")).toBe(w);
    expect(await savedWidths(page)).toEqual(before);
    // Keeping with Enter does save.
    await page.keyboard.press("Enter");
    await page.keyboard.press("ArrowRight");
    await page.keyboard.press("Enter");
    await expect.poll(() => savedWidths(page)).toEqual({ ...(widths ?? {}), words: w + 8 });
  });
}

test("a polite status says resizing started and whether the width was kept or put back", async ({ page }) => {
  await seed(page);
  const status = page.locator(".outline > [role=status]");
  await expect(status).toHaveAttribute("role", "status");
  await walkTo(page, "resize:Words");
  await expect(status).toHaveText("");
  await page.keyboard.press("Enter");
  await expect(status).toContainText("Resizing Words column");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Enter");
  await expect(status).toHaveText("Words column width kept.");
  await page.keyboard.press("Enter");
  await expect(status).toContainText("Resizing Words column");
  await page.keyboard.press("Escape");
  await expect(status).toHaveText("Words column width put back.");
});

test("a mouse drag while resizing by keys wins: shown and saved widths are the drag's, and later keys write nothing over it", async ({ page }) => {
  await seed(page);
  const heading = page.locator(".outline-heading.col-words");
  await walkTo(page, "resize:Words");
  const w = await widthOf(page, "Words");
  await page.keyboard.press("Enter");
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  expect(await widthOf(page, "Words")).toBe(w + 16);
  // Drag the same handle 40 px wider.
  const box = (await handle(page, "Words").boundingBox())!;
  const edge = (await heading.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(edge.x + edge.width - 2, y);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width + 38, y, { steps: 6 });
  await page.mouse.up();
  const dragged = w + 16 + 40;
  await expect.poll(() => savedWidths(page)).toEqual({ words: dragged });
  expect(await widthOf(page, "Words")).toBe(dragged);
  expect((await heading.boundingBox())!.width).toBeCloseTo(edge.width + 40, 0);
  // Enter, Escape and leaving afterwards write nothing over the drag.
  await handle(page, "Words").focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await page.waitForTimeout(150);
  expect(await savedWidths(page)).toEqual({ words: dragged });
  expect(await widthOf(page, "Words")).toBe(dragged);
});

test("every start of resizing is announced again, the same column twice too", async ({ page }) => {
  await seed(page);
  await page.evaluate(() => {
    const status = document.querySelector(".outline > [role=status]")!;
    const seen: string[] = [];
    (window as unknown as { statusWrites: string[] }).statusWrites = seen;
    new MutationObserver(() => seen.push(status.textContent ?? "")).observe(status, { childList: true, characterData: true, subtree: true });
  });
  const starts = () => page.evaluate(() =>
    (window as unknown as { statusWrites: string[] }).statusWrites.filter((t) => t.startsWith("Resizing Words column")).length);
  await walkTo(page, "resize:Words");
  await page.keyboard.press("Enter");
  await expect.poll(starts).toBe(1);
  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Tab");
  expect(await now(page)).toBe("resize:Words");
  await page.keyboard.press("Enter");
  await expect.poll(starts).toBe(2);
});

/** What the handle draws: its background lines, and its box (to prove nothing moved). */
const look = (page: Page, name: string) =>
  handle(page, name).evaluate((el) => {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return { lines: `${s.backgroundImage} | ${s.backgroundPosition} | ${s.backgroundSize}`, opacity: s.opacity, box: [r.x, r.y, r.width, r.height] };
  });

test("a handle being resized by keys looks different from one that only has focus, and the look ends with the resize", async ({ page }) => {
  await seed(page);
  const heading = page.locator(".outline-heading.col-sections");
  await walkTo(page, "resize:Words");
  const focused = await look(page, "Words");
  const neighbour = await heading.boundingBox();
  const ends: [string, () => Promise<void>][] = [
    ["Enter", () => page.keyboard.press("Enter")],
    ["Escape", () => page.keyboard.press("Escape")],
    ["leaving", async () => { await page.keyboard.press("Tab"); await page.keyboard.press("Shift+Tab"); }],
    ["a mouse press", async () => {
      const box = (await handle(page, "Words").boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await handle(page, "Words").focus();
    }],
  ];
  for (const [how, end] of ends) {
    await page.keyboard.press("Enter");
    const resizing = await look(page, "Words");
    // Told apart by shape (the lines drawn), not by colour alone; same place and size, neighbours unmoved.
    expect(resizing.lines, how).not.toBe(focused.lines);
    expect(resizing.opacity).toBe("1");
    expect(resizing.box).toEqual(focused.box);
    expect(await heading.boundingBox()).toEqual(neighbour);
    await end();
    expect(await now(page)).toBe("resize:Words");
    expect((await look(page, "Words")).lines, `after ${how}`).toBe(focused.lines);
  }
});

const SIZES: [number, number][] = [[2560, 1415], [1240, 840], [850, 600]];
for (const scheme of ["light", "dark"] as const) {
  test(`pictures, ${scheme}: a focused sort button, a focused handle, a handle while resizing`, async ({ page }, testInfo) => {
    for (const [w, h] of SIZES) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await seed(page, { width: w, height: h });
      const clip = async (name: string) => {
        const header = (await page.locator(".outline-header").boundingBox())!;
        await page.screenshot({
          path: testInfo.outputPath(`${w}x${h}-${scheme}-${name}.png`),
          clip: { x: Math.max(0, header.x - 8), y: Math.max(0, header.y - 8), width: Math.min(w, header.width + 16), height: header.height + 56 },
        });
      };
      await walkTo(page, "sort:Words");
      expect(await focusVisible(page)).toBe(true);
      await clip("sort");
      await page.keyboard.press("ArrowRight");
      expect(await now(page)).toBe("resize:Words");
      expect(await focusVisible(page)).toBe(true);
      await clip("handle");
      await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("ArrowRight");
      expect(await focusVisible(page)).toBe(true);
      await clip("resizing");
    }
  });
}

for (const lookId of ["high-contrast", "night"] as const) {
  test(`pictures, ${lookId}: a focused handle and the same handle while resizing`, async ({ page }, testInfo) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await page.addInitScript((id) => localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...({ "look.id": id }) })), lookId);
      await seed(page);
      const clip = async (name: string) => {
        const header = (await page.locator(".outline-header").boundingBox())!;
        await page.screenshot({
          path: testInfo.outputPath(`2560x1415-${lookId}-${scheme}-${name}.png`),
          clip: { x: Math.max(0, header.x - 8), y: Math.max(0, header.y - 8), width: header.width + 16, height: header.height + 56 },
        });
      };
      await walkTo(page, "resize:Words");
      await clip("handle");
      await page.keyboard.press("Enter");
      await clip("resizing");
      await page.keyboard.press("Escape");
    }
  });
}
