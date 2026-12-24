import { expect, test, type Page, type TestInfo } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { fitWorkspace } from "../src/app/workspaceFit";

// WS-1 (0.7.0): the workspace fits itself. With one writing pane the docked sidebar tucks when the
// page would be drawn under 85%, then the Research panel narrows (never below 260); with two or
// more writers nothing tucks unless a pane would fall under 112 px. A PDF beside one writer keeps
// Research only when the page still reaches 85% with it. Resizing changes no saved choice.
// Every case logs the drawn scale (.editor-paper width / 816 at zoom 100) and whether the sheet is
// clipped (its right edge past its .writer-scroll box), so scale and clipping are told apart.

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
  await page.getByRole("dialog").getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });

async function openResearch(page: Page) {
  // A tucked sidebar (narrow windows) is shown from its edge first, as a writer would.
  if (await page.locator(".sidebar-shell.is-overlay").count()) {
    await page.getByRole("button", { name: "Show sidebar" }).click();
    await expect(page.locator(".sidebar")).toBeVisible();
  }
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
}

/** A source with a one-page PDF, added in the open Research panel. */
async function addPdfSource(page: Page, title: string) {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByLabel("Authors", { exact: true }).fill("Ana Brook");
  await page.getByLabel("Year", { exact: true }).fill("2019");
  const source = page.locator(".source-item").filter({ hasText: title });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
    name: title.toLowerCase().replace(/\W+/g, "-") + ".pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(await textPdf([["A page of " + title]])),
  });
  await expect(source.locator(".source-pdf-field")).toContainText(".pdf");
}

/** "Open beside" on a source's PDF in the Research panel. */
async function openPdfFromPanel(page: Page, title: string) {
  const source = page.locator(".source-item").filter({ hasText: title });
  // Only one source's form is open at a time: open this one first.
  const toggle = source.locator("button.source-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator(`[role="region"][aria-label^="PDF: "]`).first()).toBeVisible();
}

/** Two writing panes, Opening and Two, at the saved (even) divider. */
async function twoWriters(page: Page) {
  await addSection(page, "Two");
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
}

type Look = {
  row: number;
  tucked: boolean;
  docked: boolean;
  sidebarShown: boolean;
  aside: number | null;
  panes: { paper: number; scale: number; clipped: boolean }[];
};

/** What the screen shows, written to the test's log under `label`. */
async function look(page: Page, label: string): Promise<Look> {
  await frames(page, 2);
  const seen = await page.evaluate((letter) => {
    const shell = document.querySelector(".sidebar-shell");
    const sidebar = document.querySelector<HTMLElement>(".sidebar");
    const aside = document.querySelector<HTMLElement>(".research-aside, .fragment-aside");
    const panes = [...document.querySelectorAll<HTMLElement>(".writer-scroll")].map((scroller) => {
      const paper = scroller.querySelector<HTMLElement>(".editor-paper")?.getBoundingClientRect();
      const box = scroller.getBoundingClientRect();
      const width = paper?.width ?? 0;
      return { paper: Math.round(width * 10) / 10, scale: Math.round((width / letter) * 1000) / 1000, clipped: !!paper && paper.right > box.right + 0.5 };
    });
    return {
      row: document.querySelector(".app")!.getBoundingClientRect().width,
      tucked: !!shell?.classList.contains("is-overlay"),
      docked: !!shell?.classList.contains("is-pinned"),
      sidebarShown: !!sidebar && getComputedStyle(sidebar).visibility === "visible",
      aside: aside ? Math.round(aside.getBoundingClientRect().width * 10) / 10 : null,
      panes,
    };
  }, LETTER);
  console.log(`${label}: ${JSON.stringify(seen)}`);
  return seen;
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("(a) at 1240 x 840 with Research open the sidebar tucks and the page is drawn full size", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await createProject(page, "Fit a");
  await openResearch(page);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await expect(page.locator(".sidebar")).toBeHidden();
  const seen = await look(page, "(a) 1240 Research");
  expect(seen.panes[0].paper).toBeGreaterThanOrEqual(814);
  expect(seen.panes[0].clipped).toBe(false);
  expect(seen.aside).toBe(390);
});

test("(b) at 1440 x 900 with Research open nothing tucks", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit b");
  await openResearch(page);
  const seen = await look(page, "(b) 1440 Research");
  expect(seen.tucked).toBe(false);
  expect(seen.docked).toBe(true);
  expect(seen.sidebarShown).toBe(true);
  expect(seen.aside).toBe(390);
});

test("(c) at 900 x 700 the panel narrows to 260 and the page is at least 600 px", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await createProject(page, "Fit c");
  await openResearch(page);
  await expect(page.locator(".research-aside")).toHaveCSS("width", "260px");
  const seen = await look(page, "(c) 900 Research");
  expect(seen.tucked).toBe(true);
  expect(seen.panes[0].paper).toBeGreaterThanOrEqual(600);
});

test("(d, e) resizing through the sizes and back flaps nothing and changes no saved value", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 840 });
  await createProject(page, "Fit d");
  await openResearch(page);
  await frames(page, 10);
  const before = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
  await page.evaluate(() => {
    const w = window as unknown as { __fit: { tuck: number; panel: number } };
    w.__fit = { tuck: 0, panel: 0 };
    const shell = document.querySelector(".sidebar-shell")!;
    const aside = document.querySelector<HTMLElement>(".research-aside")!;
    let tucked = shell.classList.contains("is-overlay");
    let width = aside.style.width;
    new MutationObserver(() => {
      const now = shell.classList.contains("is-overlay");
      if (now !== tucked) w.__fit.tuck++;
      tucked = now;
    }).observe(shell, { attributes: true, attributeFilter: ["class"] });
    new MutationObserver(() => {
      if (aside.style.width !== width) w.__fit.panel++;
      width = aside.style.width;
    }).observe(aside, { attributes: true, attributeFilter: ["style"] });
  });
  const counts = () => page.evaluate(() => ({ ...(window as unknown as { __fit: { tuck: number; panel: number } }).__fit }));
  for (const width of [1600, 1280, 1240, 900, 850, 900, 1240, 1280, 1600]) {
    await page.setViewportSize({ width, height: 840 });
    await frames(page, 2);
    const settled = await counts();
    await frames(page, 10);
    const quiet = await counts();
    await look(page, `(d) ${width}`);
    expect(quiet, `no change during the 10 quiet frames at ${width}`).toEqual(settled);
  }
  const total = await counts();
  console.log(`(d) changes: ${JSON.stringify(total)}`);
  expect(total).toEqual({ tuck: 2, panel: 2 });
  const after = await page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
  expect(after).toEqual(before);
});

test("(f) while tucked, Toggle sidebar docks the sidebar for the session and saves nothing; a resize tucks it again", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await createProject(page, "Fit f");
  await openResearch(page);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  const stored = await page.evaluate(() => localStorage.getItem("folio.workspace.sidebar"));
  await page.getByRole("button", { name: "Toggle sidebar" }).click();
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  await expect(page.locator(".sidebar")).toBeVisible();
  await look(page, "(f) after Toggle sidebar");
  expect(await page.evaluate(() => localStorage.getItem("folio.workspace.sidebar"))).toBe(stored);
  await page.setViewportSize({ width: 1250, height: 840 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await look(page, "(f) after a resize to 1250");
  expect(await page.evaluate(() => localStorage.getItem("folio.workspace.sidebar"))).toBe(stored);
});

test("(g) at 2560 x 1415 Open beside on a PDF with an even divider keeps the Research panel", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Fit g");
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  await openPdfFromPanel(page, "Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".research-aside")).toBeVisible();
  await look(page, "(g) 2560 writer + PDF, Research");
});

test("(g2) at 2560 x 1415 with the writer at a quarter, Open beside on a PDF keeps Research (A7)", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("personal-word.splitRatio", "0.25"));
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Fit g2");
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  await openPdfFromPanel(page, "Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".research-aside")).toBeVisible();
  await look(page, "(g2) 2560 writer at 0.25 + PDF");
});

test("(h) existing splits: at 1280 x 800 two writers keep the sidebar docked, with and without Research", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Fit h");
  await twoWriters(page);
  let seen = await look(page, "(h) 1280 two writers");
  expect(seen.tucked).toBe(false);
  await openResearch(page);
  await expect(page.locator(".split-pane")).toHaveCount(2);
  seen = await look(page, "(h) 1280 two writers + Research");
  expect(seen.tucked).toBe(false);
  expect(seen.docked).toBe(true);
  expect(seen.aside).toBe(390);
});

test("(h) admission and replacement: at 1702 x 1000 a PDF added to two writers keeps Research and tucks the sidebar (A7); so does a PDF replacing it", async ({ page }) => {
  await page.setViewportSize({ width: 1702, height: 1000 });
  await createProject(page, "Fit h admit");
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  await addPdfSource(page, "Book of Rivers");
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0); // it takes 120 ms to leave
  await twoWriters(page);
  await openResearch(page);
  await openPdfFromPanel(page, "Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator(".research-aside")).toBeVisible();
  let seen = await look(page, "(h) 1702 admitted third pane");
  expect(seen.docked).toBe(false);
  await openPdfFromPanel(page, "Book of Rivers");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator('[role="region"][aria-label="PDF: book-of-rivers.pdf"]')).toBeVisible();
  await expect(page.locator(".research-aside")).toBeVisible();
  seen = await look(page, "(h) 1702 PDF replaced");
  expect(seen.docked).toBe(false);
});

test("(h) admission at 2560 x 1415: a PDF added to two writers keeps Research", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Fit h wide");
  await twoWriters(page);
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  await openPdfFromPanel(page, "Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator(".research-aside")).toBeVisible();
  await look(page, "(h) 2560 admitted third pane");
});

test("(h) refusal at 1240 x 840: no room for a third pane leaves the panel and the split alone", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await createProject(page, "Fit h refuse");
  await twoWriters(page);
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  const source = page.locator(".source-item").filter({ hasText: "Atlas of Tides" });
  await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await source.getByRole("button", { name: "Open beside" }).click();
  // The notice: the line under the button says the same sentence before the click (L6).
  await expect(page.getByRole("status").filter({ hasText: /A third pane needs at least 420 px/ })).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".research-aside")).toBeVisible();
  const seen = await look(page, "(h) 1240 refused");
  expect(seen.aside).toBe(390);
});

test("(i) at 1440 x 900 a PDF beside the text tucks the sidebar and the page is drawn at 84.3%", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit i");
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  await page.getByRole("button", { name: "Close research" }).click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  // The PDF's own row in the sidebar (under its source) carries the Open beside button.
  await page.locator(".sidebar .entry-main").filter({ hasText: "atlas-of-tides.pdf" }).hover();
  await page.getByRole("button", { name: "Open atlas-of-tides.pdf beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  const seen = await look(page, "(i) 1440 writer + PDF");
  const want = fitWorkspace({ rowWidth: seen.row, sidebarDocked: true, sidebarWidth: 270, panelWidth: null, panelMin: 260, panes: [{ share: 0.5, writing: true }, { share: 0.5, writing: false }], pageWidth: LETTER, zoom: 100 });
  console.log(`(i) predicted: ${JSON.stringify(want)}`);
  expect(Math.abs(seen.panes[0].paper - want.fitScale * LETTER)).toBeLessThanOrEqual(2);
  expect(seen.panes[0].scale).toBeCloseTo(0.843, 2);
});

test("(i2) a PDF replacing a pane: at 2560 the writer at a quarter keeps Research; at 1702 three panes keep it and the sidebar tucks (A7)", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await createProject(page, "Fit i2");
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  await addPdfSource(page, "Book of Rivers");
  await openPdfFromPanel(page, "Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const divider = page.getByRole("separator", { name: "Resize split view" });
  await divider.focus();
  for (let i = 0; i < 15; i++) await page.keyboard.press("ArrowLeft");
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await expect(page.locator(".research-aside")).toBeVisible();
  await look(page, "(i2) 2560 writer at 0.25 + PDF, Research");
  await openPdfFromPanel(page, "Book of Rivers");
  await expect(page.locator('[role="region"][aria-label="PDF: book-of-rivers.pdf"]')).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await expect(page.locator(".research-aside")).toBeVisible();
  const seen = await look(page, "(i2) 2560 PDF replaced");
  const want = fitWorkspace({ rowWidth: seen.row, sidebarDocked: true, sidebarWidth: 270, panelWidth: 390, panelMin: 260, panes: [{ share: 0.25, writing: true }, { share: 0.75, writing: false }], pageWidth: LETTER, zoom: 100 });
  console.log(`(i2) predicted: ${JSON.stringify(want)}`);
  expect(Math.abs(seen.panes[0].paper - (want.paneWidths[0] - 32))).toBeLessThanOrEqual(2);

  // Three panes full at 1702 (two writers and a PDF): another PDF replaces the PDF pane.
  await page.getByRole("button", { name: "Close right pane" }).click();
  await page.setViewportSize({ width: 1702, height: 1000 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  await twoWriters(page);
  // The quarter divider above became the saved ratio, so this split opened at 0.25 / 0.75, where a
  // third pane is refused (a sixth of 1432 px is under 420). Even it out first: 12 steps of 2% = 0.49.
  await divider.focus();
  for (let i = 0; i < 12; i++) await page.keyboard.press("ArrowRight");
  await expect(divider).toHaveAttribute("aria-valuenow", "49");
  await openResearch(page);
  await openPdfFromPanel(page, "Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await openPdfFromPanel(page, "Book of Rivers");
  await expect(page.locator('[role="region"][aria-label="PDF: book-of-rivers.pdf"]')).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  const three = await look(page, "(i2) 1702 three panes, PDF replaced");
  expect(three.tucked).toBe(true);
});

// The card names a 12-section project, but 12 rows do not fill the sidebar at 1600 x 900, so its list
// cannot scroll and "the sixth row at its top" cannot be set up. 30 sections make the list scroll.
test("(j) return journey: 1600 to 1240 and back keeps the section, the caret's line and the sidebar list", async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 900 });
  await createProject(page, "Fit j");
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const first = p.entries[0];
    const sections = Array.from({ length: 30 }, (_, n) => ({ ...first, id: n ? crypto.randomUUID() : first.id, title: "Part " + (n + 1) }));
    sections.forEach((entry: { title: string; content: unknown; text: string }) => {
      const lines = Array.from({ length: 60 }, (_, i) => `${entry.title}, line ${i + 1} of the return journey.`);
      entry.content = { type: "doc", content: lines.map((text) => ({ type: "paragraph", content: [{ type: "text", text }] })) };
      entry.text = lines.join("\n");
    });
    p.entries = sections;
    p.order = sections.map((entry: { id: string }) => entry.id);
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await row(page, "Part 6").click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Part 6");
  await openResearch(page);
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await editor.getByText("Part 6, line 30 of", { exact: false }).click();
  // The caret's line in the middle of the view; the sixth section row at the top of the list.
  await page.evaluate(() => {
    const scroller = document.querySelector<HTMLElement>(".writer-scroll")!;
    const caret = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    const box = scroller.getBoundingClientRect();
    scroller.scrollTop += caret.top - (box.top + box.height / 2);
    const list = document.querySelector<HTMLElement>(".sidebar-groups")!;
    const sixth = [...list.querySelectorAll<HTMLElement>(".entry-main")].find((el) => el.textContent?.startsWith("Part 6"))!;
    list.scrollTop += sixth.getBoundingClientRect().top - list.getBoundingClientRect().top;
  });
  await frames(page, 4);
  const place = () =>
    page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>(".writer-scroll")!;
      const caret = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
      return {
        section: document.querySelector('[aria-label="Rename section"]')?.textContent,
        caretTop: Math.round((caret.top - scroller.getBoundingClientRect().top) * 10) / 10,
        text: (window.getSelection()!.anchorNode?.textContent ?? "").slice(0, 40),
        list: document.querySelector<HTMLElement>(".sidebar-groups")!.scrollTop,
      };
    });
  const start = await place();
  console.log(`(j) start 1600: ${JSON.stringify(start)}`);
  expect(start.list, "the sidebar list is scrolled to the sixth row").toBeGreaterThan(0);
  await page.setViewportSize({ width: 1240, height: 840 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await look(page, "(j) 1240");
  const middle = await place();
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  const middleList = await page.locator(".sidebar-groups").evaluate((el) => el.scrollTop);
  console.log(`(j) middle 1240: ${JSON.stringify({ ...middle, listShown: middleList })}`);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  await look(page, "(j) back at 1600");
  const end = await place();
  console.log(`(j) end 1600: ${JSON.stringify(end)}`);
  for (const at of [middle, end]) {
    expect(at.section).toBe(start.section);
    expect(at.text).toBe(start.text);
    expect(Math.abs(at.caretTop - start.caretTop)).toBeLessThanOrEqual(2);
  }
  expect(middleList).toBe(start.list);
  expect(end.list).toBe(start.list);
});

test("(m) a tuck while a sidebar control has keyboard focus keeps the sidebar shown and the focus where it is", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await createProject(page, "Fit m");
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  const heading = page.locator(".group-title").filter({ hasText: /^Research$/ });
  await heading.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".research-aside")).toBeVisible();
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await frames(page, 10);
  await expect(page.locator(".sidebar")).toBeVisible();
  expect(await heading.evaluate((el) => el === document.activeElement)).toBe(true);
  await look(page, "(m) 1240 Research opened by keyboard");
  // Escape hides it as for an unpinned sidebar.
  await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar")).toBeHidden();
});

test("(k) after a tuck and Toggle sidebar, Tab reaches the Sidebar width separator and its ring is drawn", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await createProject(page, "Fit k");
  await openResearch(page);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  const toggle = page.getByRole("button", { name: "Toggle sidebar" });
  await toggle.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  const separator = page.getByRole("separator", { name: "Sidebar width" });
  let reached = false;
  for (let i = 0; i < 80 && !reached; i++) {
    await page.keyboard.press("Shift+Tab");
    reached = await separator.evaluate((el) => el === document.activeElement);
  }
  expect(reached).toBe(true);
  const ring = await separator.evaluate((el) => {
    const cs = getComputedStyle(el);
    return { outline: `${cs.outlineStyle} ${cs.outlineWidth}`, shadow: cs.boxShadow, focusVisible: el.matches(":focus-visible") };
  });
  console.log(`(k) separator focus: ${JSON.stringify(ring)}`);
  expect(ring.focusVisible).toBe(true);
  expect(ring.outline.startsWith("none") && ring.shadow === "none").toBe(false);
});

test("(l) at 900 x 700 a deliberate resize of the narrowed panel holds until the next window resize", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 700 });
  await createProject(page, "Fit l");
  await openResearch(page);
  await expect(page.locator(".research-aside")).toHaveCSS("width", "260px");
  const resizer = page.getByRole("separator", { name: "Resize side panel" });
  await resizer.focus();
  for (let i = 0; i < 3; i++) await page.keyboard.press("ArrowLeft");
  await expect(page.locator(".research-aside")).toHaveCSS("width", "308px");
  await frames(page, 10);
  await expect(page.locator(".research-aside")).toHaveCSS("width", "308px");
  const seen = await look(page, "(l) 900 after three ArrowLeft");
  expect(seen.panes[0].scale).toBeLessThan(0.85);
  expect(await page.evaluate(() => localStorage.getItem("personal-word.asidePanelWidth"))).toBe("308");
  await page.setViewportSize({ width: 890, height: 700 });
  await expect(page.locator(".research-aside")).toHaveCSS("width", "260px");
  await look(page, "(l) 890 after a window resize");
  expect(await page.evaluate(() => localStorage.getItem("personal-word.asidePanelWidth"))).toBe("308");
});

// Step 8 pictures, light and dark. Each file name says the scene; the questions are in notes/WS-1.md.
async function shot(page: Page, info: TestInfo, name: string) {
  await frames(page, 4);
  await page.screenshot({ path: info.outputPath(`ws1-${name}.png`) });
}

for (const scheme of ["light", "dark"] as const) {
  test(`pictures (${scheme}): Research at 2560, 1240 after 1600, Toggle sidebar, 862 and 850`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 2560, height: 1415 });
    await createProject(page, "Fit pictures");
    await openResearch(page);
    await shot(page, info, `2560x1415-research-${scheme}`);
    await page.setViewportSize({ width: 1600, height: 900 });
    await frames(page, 4);
    await page.setViewportSize({ width: 1240, height: 840 });
    await expect(page.locator(".sidebar")).toBeHidden(); // the tuck's slide has finished
    await shot(page, info, `1240x840-research-after-1600-${scheme}`);
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await shot(page, info, `1240x840-toggle-sidebar-${scheme}`);
    await page.setViewportSize({ width: 862, height: 682 });
    await shot(page, info, `862x682-research-${scheme}`);
    await page.setViewportSize({ width: 850, height: 600 });
    await shot(page, info, `850x600-research-${scheme}`);
  });

  test(`pictures (${scheme}): 1440 x 900 with a PDF beside`, async ({ page }, info) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.setViewportSize({ width: 1440, height: 900 });
    await createProject(page, "Fit pictures PDF");
    await openResearch(page);
    await addPdfSource(page, "Atlas of Tides");
    await page.getByRole("button", { name: "Close research" }).click();
    await page.locator(".sidebar .entry-main").filter({ hasText: "atlas-of-tides.pdf" }).hover();
    await page.getByRole("button", { name: "Open atlas-of-tides.pdf beside" }).click();
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await expect(page.locator(".pdf-page").first()).toBeVisible();
    await expect(page.locator(".sidebar")).toBeHidden();
    await shot(page, info, `1440x900-pdf-beside-${scheme}`);
  });
}
