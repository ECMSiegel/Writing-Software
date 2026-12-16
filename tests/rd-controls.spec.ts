import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";

// RD-5: Read and Bibliography each have one quiet controls row that starts at the page's left edge in Page view;
// Page view is a checkbox on both.

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

const WORDS = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page", "ledger"];
const long = (seed: number) =>
  `P${seed} ` + Array.from({ length: 60 + (seed % 7) * 9 }, (_, j) => WORDS[(seed + j) % 8]).join(" ") + ".";

/** Three sections of long paragraphs and a few sources. */
async function seed(page: Page) {
  await page.evaluate((texts) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const base = p.entries.find((e: { kind: string }) => e.kind === "section");
    const section = (title: string, offset: number) => {
      const paragraphs = texts.slice(offset, offset + 9);
      return {
        ...base,
        id: crypto.randomUUID(),
        title,
        content: { type: "doc", content: paragraphs.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })) },
        text: paragraphs.join("\n"),
      };
    };
    p.entries = [section("Opening", 0), section("Middle", 10), section("Ending", 20)];
    p.order = p.entries.map((e: { id: string }) => e.id);
    p.documentSettings = { ...(p.documentSettings ?? {}), bibliographyScope: "all" };
    p.research = {
      sources: Array.from({ length: 12 }, (_, i) => ({
        id: "s" + i,
        kind: "book",
        title: `Lamps and Ledgers volume ${i + 1}`,
        authors: [`Marguerite Halloway${String.fromCharCode(65 + i)}`],
        publisher: "Harbor Street Press",
        year: String(1950 + i),
      })),
      notes: [],
      footnotes: [],
      autoShortNotes: true,
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, Array.from({ length: 30 }, (_, i) => long(i)));
  await page.reload();
}

/** Clicks a sidebar row; at narrow windows the sidebar is tucked, so it is shown first and put away after. */
async function fromSidebar(page: Page, click: () => Promise<void>) {
  await showTuckedSidebar(page);
  await click();
  const overlay = page.locator(".sidebar-shell.is-overlay.is-revealed");
  if ((await overlay.count()) === 0) return;
  const size = page.viewportSize()!;
  await page.mouse.move(size.width - 8, size.height / 2);
  await expect
    .poll(async () => {
      if ((await overlay.count()) > 0) await page.keyboard.press("Escape");
      return overlay.count();
    })
    .toBe(0);
  // Escape leaves focus on the sidebar's edge button; its ring is not part of the pictures.
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}
const openRead = (page: Page) =>
  fromSidebar(page, () => page.getByRole("button", { name: "Read manuscript", exact: true }).click());
const openBibliography = (page: Page) =>
  fromSidebar(page, () =>
    page
      .locator(`.sidebar-group[data-group="research"] .entry-row`)
      .filter({ has: page.locator(".entry-main").filter({ hasText: "Bibliography" }) })
      .first()
      .locator(".entry-main")
      .click(),
  );

/** A sideways trackpad swipe over the Read pane; returns how far Read scrolled sideways (0: it cannot). */
async function scrollsSideways(page: Page) {
  const read = page.locator(".manuscript-read");
  const box = (await read.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(400, 0);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  return read.evaluate((el) => el.scrollLeft);
}

const SIZES = [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
];

for (const size of SIZES) {
  test(`Read and Bibliography: the controls row starts at the page's left edge (${size.width} x ${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await create(page, "Controls row");
    await seed(page);
    await openRead(page);
    const read = page.locator(".manuscript-read");
    await expect.poll(async () => read.locator(".page-sheet").count()).toBeGreaterThanOrEqual(1);
    const sheetLeft = async (scope: ReturnType<Page["locator"]>) => (await scope.locator(".page-sheet").first().boundingBox())!.x;
    const readFirst = read.getByRole("toolbar", { name: "Reading display" }).locator("> *").first();
    expect(Math.abs((await readFirst.boundingBox())!.x - (await sheetLeft(read)))).toBeLessThanOrEqual(1);

    await openBibliography(page);
    const bib = page.getByRole("region", { name: "Bibliography" });
    await expect.poll(async () => bib.locator(".page-sheet").count()).toBeGreaterThanOrEqual(1);
    const bibFirst = bib.locator(".bibliography-controls > *").first();
    expect(Math.abs((await bibFirst.boundingBox())!.x - (await sheetLeft(bib)))).toBeLessThanOrEqual(1);
  });
}

test("(b) Read's label, controls and Export plain text share one line, in order, at 2560 x 1415", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await create(page, "One row");
  await seed(page);
  await openRead(page);
  const read = page.locator(".manuscript-read");
  await expect(read.locator(".page-sheet").first()).toBeVisible();
  const bar = read.getByRole("toolbar", { name: "Reading display" });
  await expect(bar.locator(".eyebrow")).toHaveText("MANUSCRIPT -- READ ONLY");
  // Default 10 order: label, Font, Size, Line spacing, Page view, Section headings, Export plain text.
  await expect(bar.locator("> *")).toHaveCount(7);
  const boxes = await bar.locator("> *").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      return { left: r.left, centre: r.top + r.height / 2 };
    }),
  );
  const centres = boxes.map((b) => b.centre);
  expect(Math.max(...centres) - Math.min(...centres), `vertical centres ${centres.join(", ")}`).toBeLessThanOrEqual(2);
  const lefts = boxes.map((b) => b.left);
  expect(lefts, "left to right in order").toEqual([...lefts].sort((a, b) => a - b));
  await expect(bar.getByRole("button", { name: /Export plain text/ })).toBeVisible();
  // The row may run past the page column but never past the pane: nothing scrolls sideways.
  expect(await scrollsSideways(page), "a sideways swipe moves Read").toBe(0);
});

for (const size of [SIZES[1], { width: 862, height: 682 }, { width: 850, height: 600 }]) {
  test(`the row wraps instead of running past the pane at ${size.width} x ${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await create(page, `Narrow row ${size.width}`);
    await seed(page);
    await openRead(page);
    const read = page.locator(".manuscript-read");
    await expect(read.locator(".page-sheet").first()).toBeVisible();
    const bar = read.getByRole("toolbar", { name: "Reading display" });
    const right = await bar.evaluate(
      (el) => el.getBoundingClientRect().right - el.closest<HTMLElement>(".manuscript-read")!.getBoundingClientRect().right,
    );
    expect(await scrollsSideways(page), `a sideways swipe moves Read at ${size.width}`).toBe(0);
    expect(right, `the row ends inside the pane at ${size.width}`).toBeLessThanOrEqual(0);
  });
}

test("(c) Read's Font menu covers none of the row's other controls at 2560 x 1415", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await create(page, "Font menu");
  await seed(page);
  await openRead(page);
  const bar = page.locator(".manuscript-read").getByRole("toolbar", { name: "Reading display" });
  const font = bar.getByRole("button", { name: "Font" });
  await font.click();
  const menu = page.getByRole("listbox", { name: "Font", exact: true });
  await expect(menu).toBeVisible();
  const m = (await menu.boundingBox())!;
  const others = [
    bar.locator(".eyebrow"),
    bar.getByLabel("Reading font size"),
    bar.getByLabel("Reading line spacing"),
    bar.getByRole("checkbox", { name: "Page view" }),
    bar.getByRole("checkbox", { name: "Section headings" }),
    bar.getByRole("button", { name: /Export plain text/ }),
  ];
  for (const control of others) {
    const b = (await control.boundingBox())!;
    const overlap = !(b.x + b.width <= m.x || m.x + m.width <= b.x || b.y + b.height <= m.y || m.y + m.height <= b.y);
    expect(overlap, `the Font menu covers ${await control.evaluate((el) => el.textContent || el.getAttribute("aria-label"))}`).toBe(false);
  }
});

/** The id of the last `read-<id>` anchor at or above the top third of the Read pane. */
const sectionInView = (page: Page) =>
  page.locator(".manuscript-read").evaluate((el) => {
    const line = el.getBoundingClientRect().top + el.clientHeight / 3;
    return [...el.querySelectorAll<HTMLElement>('[id^="read-"]')].filter((a) => a.getBoundingClientRect().top <= line).at(-1)?.id ?? null;
  });
/** How far (px) the section's anchor is from the Read pane's top. */
const fromTop = (page: Page, id: string) =>
  page
    .locator(".manuscript-read")
    .evaluate((el, id) => Math.abs(document.getElementById(id)!.getBoundingClientRect().top - el.getBoundingClientRect().top), id);

test("(d) Page view is a checked checkbox on both pages; off and on again brings the row back to the sheet's edge and Read back to the same section", async ({ page }) => {
  await page.setViewportSize(SIZES[0]);
  await create(page, "Page view box");
  await seed(page);
  await openRead(page);
  const read = page.locator(".manuscript-read");
  await expect(read.locator(".page-sheet").first()).toBeVisible();
  // Bring the second section ("Middle") to the top of the pane.
  const middle = await read.locator('[id^="read-"]').nth(1).getAttribute("id");
  await read.locator(`[id="${middle}"]`).evaluate((el) => el.scrollIntoView({ block: "start" }));
  await expect.poll(() => sectionInView(page)).toBe(middle);
  const box = read.getByRole("checkbox", { name: "Page view" });
  await expect(box).toBeChecked();
  // Toggled where it stands: uncheck() would first scroll the row (at the top of the text) into view.
  const toggle = () => box.evaluate((el) => (el as HTMLInputElement).click());
  await toggle();
  await expect(box).not.toBeChecked();
  await expect(read.locator(".page-sheet")).toHaveCount(0);
  await expect.poll(() => sectionInView(page), "continuous view keeps the section").toBe(middle);
  // Same section by luck is not enough (the two layouts can line up): its title is back at the pane's top.
  await expect.poll(() => fromTop(page, middle!), "continuous view puts the section at the top").toBeLessThanOrEqual(2);
  await toggle();
  await expect(box).toBeChecked();
  await expect(read.locator(".page-sheet").first()).toBeVisible();
  await expect.poll(() => sectionInView(page), "Page view again keeps the section").toBe(middle);
  await expect.poll(() => fromTop(page, middle!), "Page view puts the section at the top").toBeLessThanOrEqual(2);
  const first = read.getByRole("toolbar", { name: "Reading display" }).locator("> *").first();
  const sheetX = (await read.locator(".page-sheet").first().boundingBox())!.x;
  expect(Math.abs((await first.boundingBox())!.x - sheetX)).toBeLessThanOrEqual(1);

  await openBibliography(page);
  const bib = page.getByRole("region", { name: "Bibliography" });
  await expect(bib.getByRole("checkbox", { name: "Page view" })).toBeChecked();
});

test("Space on the Page view checkbox toggles the view on Read and on Bibliography", async ({ page }) => {
  await page.setViewportSize(SIZES[1]);
  await create(page, "Page view keys");
  await seed(page);
  await openRead(page);
  const read = page.locator(".manuscript-read");
  const box = read.getByRole("checkbox", { name: "Page view" });
  await box.focus();
  await page.keyboard.press("Space");
  await expect(read.locator(".page-sheet")).toHaveCount(0);
  await expect(box).not.toBeChecked();
  await box.focus();
  await page.keyboard.press("Space");
  await expect(read.locator(".page-sheet").first()).toBeVisible();

  await openBibliography(page);
  const bib = page.getByRole("region", { name: "Bibliography" });
  const bibBox = bib.getByRole("checkbox", { name: "Page view" });
  await bibBox.focus();
  await page.keyboard.press("Space");
  await expect(bib.locator(".page-sheet")).toHaveCount(0);
  await bibBox.focus();
  await page.keyboard.press("Space");
  await expect(bib.locator(".page-sheet").first()).toBeVisible();
});

// SHOTS (Decision 8; question: "Does each controls row start at the page's left edge, with the page's broad side
// margins kept?"). Every size, light and dark: Read and Bibliography in Page view and continuous view, and Read's
// Font menu open. At 2560 x 1415 also: Color palette, hover on Export plain text, keyboard focus on Page view, and
// Reduce Motion.
const SHOT_SIZES = [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
];
for (const size of SHOT_SIZES) {
  for (const scheme of ["light", "dark"] as const) {
    test(`RD-5 shots ${size.width} x ${size.height} ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await create(page, `Shots ${size.width}`);
      await seed(page);
      const shot = async (name: string) => {
        await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
        await page.screenshot({ path: testInfo.outputPath(`rd5-${size.width}x${size.height}-${scheme}-${name}.png`) });
      };
      await openRead(page);
      const read = page.locator(".manuscript-read");
      await expect(read.locator(".page-sheet").first()).toBeVisible();
      await shot("read-page");
      await read.getByRole("toolbar", { name: "Reading display" }).getByRole("button", { name: "Font" }).click();
      await expect(page.getByRole("listbox", { name: "Font", exact: true })).toBeVisible();
      await shot("read-page-font-menu");
      await page.keyboard.press("Escape");
      await read.getByRole("checkbox", { name: "Page view" }).uncheck();
      await shot("read-continuous");
      await read.getByRole("checkbox", { name: "Page view" }).check();
      await openBibliography(page);
      const bib = page.getByRole("region", { name: "Bibliography" });
      await expect(bib.locator(".page-sheet").first()).toBeVisible();
      await shot("bibliography-page");
      await bib.getByRole("checkbox", { name: "Page view" }).uncheck();
      await shot("bibliography-continuous");
      await bib.getByRole("checkbox", { name: "Page view" }).check();
      if (size.width !== 2560) return;
      await openRead(page);
      await page.getByRole("button", { name: /Export plain text/ }).hover();
      await shot("read-page-hover-export");
      const box = read.getByRole("checkbox", { name: "Page view" });
      await box.focus();
      await page.keyboard.press("Shift+Tab");
      await page.keyboard.press("Tab");
      await expect(box).toBeFocused();
      await shot("read-page-focus-page-view");
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await shot("read-page-reduce-motion");
      await page.evaluate(() => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" })));
      await page.reload();
      await openRead(page);
      await expect(read.locator(".page-sheet").first()).toBeVisible();
      await shot("read-page-color");
      await openBibliography(page);
      await expect(bib.locator(".page-sheet").first()).toBeVisible();
      await shot("bibliography-page-color");
    });
  }
}

test("RD-6: Read Font menu offers Times New Roman and preserves an unknown stored font", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "RD6 fonts");
  await seed(page);
  await openRead(page);

  const fontBtn = page.getByRole("button", { name: "Font", exact: true });
  await fontBtn.click();
  const menu = page.getByRole("listbox", { name: "Font" });
  await expect(menu).toBeVisible();
  const tnr = menu.getByRole("option", { name: "Times New Roman", exact: true });
  await expect(tnr).toBeVisible();
  await tnr.click();
  await expect(fontBtn).toContainText("Times New Roman");
  const docFont = await page.locator(".manuscript-read").evaluate((el) => getComputedStyle(el).getPropertyValue("--document-font").trim());
  expect(docFont).toContain("Times New Roman");

  // Unknown stored font stays visible in the Font dropdown.
  await page.evaluate(() => {
    const raw = localStorage.getItem("personal-word.reader");
    const cur = raw ? JSON.parse(raw) : {};
    localStorage.setItem("personal-word.reader", JSON.stringify({ ...cur, font: "Palatino Custom, serif" }));
  });
  await page.reload();
  await openRead(page);
  await expect(fontBtn).toContainText("Palatino Custom, serif");
  await fontBtn.click();
  await expect(page.getByRole("listbox", { name: "Font" }).getByRole("option", { name: "Palatino Custom, serif", exact: true })).toBeVisible();
});

test("RD-6 shots: Read Font menu open at 2560 x 1415 and 1240 x 840, light and dark", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await create(page, "RD6 shots");
  await seed(page);
  await openRead(page);
  for (const size of SIZES) {
    await page.setViewportSize(size);
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      const fontBtn = page.getByRole("button", { name: "Font", exact: true });
      await fontBtn.click();
      await expect(page.getByRole("listbox", { name: "Font" })).toBeVisible();
      await page.mouse.move(0, 0);
      await page.screenshot({
        path: testInfo.outputPath(`rd6-font-menu-${size.width}x${size.height}-${scheme}.png`),
        animations: "disabled",
      });
      await page.keyboard.press("Escape");
    }
  }
});
