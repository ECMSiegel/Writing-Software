import { expect, test, type Page } from "@playwright/test";
import { fitWorkspace } from "../src/app/workspaceFit";
import { frames } from "./pages-helpers";
import { openTwoSections, row } from "./helpers/sidebar";
import { addPdfSource, createProject, openPdfFromPanel, openResearch } from "./helpers/workspace";

// WS-1 (0.7.0): the workspace fits itself. With one writing pane the docked sidebar tucks when the
// page would be drawn under 85%, then the Research panel narrows (never below 260); with two or
// more writers nothing tucks unless a pane would fall under 112 px. A PDF beside one writer keeps
// Research only when the page still reaches 85% with it. Resizing changes no saved choice.

const LETTER = 816;

type Look = {
  row: number;
  tucked: boolean;
  docked: boolean;
  sidebarShown: boolean;
  aside: number | null;
  panes: { paper: number; scale: number; clipped: boolean }[];
};

/** What the screen shows. */
async function look(page: Page): Promise<Look> {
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
  const seen = await look(page);
  expect(seen.panes[0].paper).toBeGreaterThanOrEqual(814);
  expect(seen.panes[0].clipped).toBe(false);
  expect(seen.aside).toBe(390);
});

test("(b) at 1440 x 900 with Research open nothing tucks", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await createProject(page, "Fit b");
  await openResearch(page);
  const seen = await look(page);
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
  const seen = await look(page);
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
    await look(page);
    expect(quiet, `no change during the 10 quiet frames at ${width}`).toEqual(settled);
  }
  const total = await counts();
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
  await look(page);
  expect(await page.evaluate(() => localStorage.getItem("folio.workspace.sidebar"))).toBe(stored);
  await page.setViewportSize({ width: 1250, height: 840 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await look(page);
  expect(await page.evaluate(() => localStorage.getItem("folio.workspace.sidebar"))).toBe(stored);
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
});

test("(h) existing splits: at 1280 x 800 two writers keep the sidebar docked, with and without Research", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Fit h");
  await openTwoSections(page);
  let seen = await look(page);
  expect(seen.tucked).toBe(false);
  await openResearch(page);
  await expect(page.locator(".split-pane")).toHaveCount(2);
  seen = await look(page);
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
  await openTwoSections(page);
  await openResearch(page);
  await openPdfFromPanel(page, "Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator(".research-aside")).toBeVisible();
  let seen = await look(page);
  expect(seen.docked).toBe(false);
  await openPdfFromPanel(page, "Book of Rivers");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator('[role="region"][aria-label="PDF: book-of-rivers.pdf"]')).toBeVisible();
  await expect(page.locator(".research-aside")).toBeVisible();
  seen = await look(page);
  expect(seen.docked).toBe(false);
});

test("(h) refusal at 1240 x 840: no room for a third pane leaves the panel and the split alone", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await createProject(page, "Fit h refuse");
  await openTwoSections(page);
  await openResearch(page);
  await addPdfSource(page, "Atlas of Tides");
  const source = page.locator(".source-item").filter({ hasText: "Atlas of Tides" });
  await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await source.getByRole("button", { name: "Open beside" }).click();
  // The notice: the line under the button says the same sentence before the click (L6).
  await expect(page.getByRole("status").filter({ hasText: /A third pane needs at least 420 px/ })).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".research-aside")).toBeVisible();
  const seen = await look(page);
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
  const seen = await look(page);
  expect(seen.panes[0].scale).toBeCloseTo(0.843, 2);
});

test("(i2) a PDF replacing a pane: at 2560 the writer at a quarter keeps Research (A7)", async ({ page }) => {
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
  await look(page);
  await openPdfFromPanel(page, "Book of Rivers");
  await expect(page.locator('[role="region"][aria-label="PDF: book-of-rivers.pdf"]')).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(divider).toHaveAttribute("aria-valuenow", "25");
  await expect(page.locator(".research-aside")).toBeVisible();
  const seen = await look(page);
  const want = fitWorkspace({ rowWidth: seen.row, sidebarDocked: true, sidebarWidth: 270, panelWidth: 390, panelMin: 260, panes: [{ share: 0.25, writing: true }, { share: 0.75, writing: false }], pageWidth: LETTER, zoom: 100 });
  expect(Math.abs(seen.panes[0].paper - (want.paneWidths[0] - 32))).toBeLessThanOrEqual(2);
});

// 30 sections so that the sidebar list scrolls at 1600 x 900.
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
  expect(start.list, "the sidebar list is scrolled to the sixth row").toBeGreaterThan(0);
  await page.setViewportSize({ width: 1240, height: 840 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await look(page);
  const middle = await place();
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  const middleList = await page.locator(".sidebar-groups").evaluate((el) => el.scrollTop);
  await page.keyboard.press("Escape");
  await page.setViewportSize({ width: 1600, height: 900 });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-pinned/);
  await look(page);
  const end = await place();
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
  await look(page);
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
  const seen = await look(page);
  expect(seen.panes[0].scale).toBeLessThan(0.85);
  expect(await page.evaluate(() => localStorage.getItem("personal-word.asidePanelWidth"))).toBe("308");
  await page.setViewportSize({ width: 890, height: 700 });
  await expect(page.locator(".research-aside")).toHaveCSS("width", "260px");
  await look(page);
  expect(await page.evaluate(() => localStorage.getItem("personal-word.asidePanelWidth"))).toBe("308");
});
