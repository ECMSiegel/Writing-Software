import { test, expect, type Page } from "@playwright/test";
import { create, settle, setPageView, setZoom } from "./pages-helpers";
import { closeSettings, openSettings, showTuckedSidebar } from "./helpers/settings";

// HS-10 (0.7.0, PLAN-HS.md, ledger rows HS-l and HS-l+): a fragment's "Kept from" strip starts on the
// page's left edge (continuous view: on the text's left edge), sits on the colour around the page (the
// desk in Page view) rather than a white band, and a long section name wraps inside the page.

const SHORT = "Opening";
const LONG = "A section whose name runs on so long that the Kept from strip must wrap inside the page and start each line on its edges";
const WORDS = "Angela keeps these words for later use";

type Strip = {
  lines: { left: number; right: number; top: number }[];
  pageLeft: number;
  pageRight: number;
  pageWidth: number;
  textLeft: number;
  stripColour: string;
  besideColour: string;
  deskColour: string;
  /** Which element paints under the strip, beside it, and the desk (tag.classes), for the notes. */
  painters: string;
  /** The sidebar title row's position (tests/of2-fragment-title.spec.ts measure); -1 when there is none. */
  titleX: number;
  titleY: number;
  paged: boolean;
};

/** A project whose one section is titled `title` and holds WORDS, in Page view or not. */
async function seedProject(page: Page, title: string, paged: boolean) {
  await create(page, "HS10 origin");
  await page.evaluate(
    ({ title, words }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.entries.forEach((entry: any) => {
        if (entry.kind !== "section") return;
        entry.title = title;
        entry.content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] };
        entry.text = words;
      });
      localStorage.setItem(key, JSON.stringify(p));
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("folio.lastProject", p.id);
      localStorage.setItem("personal-word.prose-check", "false");
    },
    { title, words: WORDS },
  );
  await page.reload();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await setPageView(page, paged);
  await settle(page);
}

/** Keeps the whole section as a fragment and opens it (the fragment opens with the strip). */
async function keepAndOpen(page: Page) {
  await page.locator(".ProseMirror").first().click();
  await page.keyboard.press("ControlOrMeta+a");
  await page.getByRole("button", { name: "Move to Fragments", exact: true }).click();
  await openRow(page, WORDS);
}

/** Opens a sidebar row by its text, then moves the mouse and focus off an overlay sidebar so it hides. */
async function openRow(page: Page, text: string) {
  await showTuckedSidebar(page);
  await page.locator("aside.sidebar").getByText(text, { exact: true }).first().click();
  if ((await page.locator(".sidebar-shell.is-overlay").count()) > 0) {
    // The overlay hides when the mouse leaves it with focus outside it: focus the text, then pass the
    // mouse over the sidebar and out again.
    await page.locator(".ProseMirror").first().click();
    const { width, height } = page.viewportSize()!;
    await page.mouse.move(60, height / 2);
    await page.mouse.move(width - 40, height / 2);
    await expect(page.locator(".sidebar-shell.is-revealed")).toHaveCount(0);
  }
  await settle(page);
}

const measure = (page: Page) =>
  page.evaluate((): Strip => {
    const origin = document.querySelector<HTMLElement>(".origin");
    const paper = document.querySelector<HTMLElement>(".editor-paper");
    const firstLine = document.querySelector<HTMLElement>(".ProseMirror > p");
    const scroller = document.querySelector<HTMLElement>(".writer-scroll");
    if (!origin || !paper || !firstLine || !scroller) throw new Error("missing strip, paper, text or scroller");
    // The first painted background up the tree from a point, as tests/of2-fragment-title.spec.ts does.
    const painters: string[] = [];
    const paintedAt = (x: number, y: number) => {
      for (let el = document.elementFromPoint(x, y); el; el = el.parentElement) {
        const c = getComputedStyle(el).backgroundColor;
        if (c !== "rgba(0, 0, 0, 0)" && c !== "transparent") {
          painters.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")}`);
          return c;
        }
      }
      painters.push("none");
      return "none";
    };
    // One entry per drawn line of the strip's text: its leftmost and rightmost glyph box.
    const range = document.createRange();
    range.selectNodeContents(origin);
    const byTop = new Map<number, { left: number; right: number; top: number }>();
    for (const r of Array.from(range.getClientRects())) {
      if (r.width === 0) continue;
      const key = Math.round(r.top + r.height / 2);
      const line = [...byTop.keys()].find((k) => Math.abs(k - key) < 4);
      const at = line ?? key;
      const was = byTop.get(at);
      byTop.set(at, { left: Math.min(was?.left ?? r.left, r.left), right: Math.max(was?.right ?? r.right, r.right), top: Math.min(was?.top ?? r.top, r.top) });
    }
    const lines = [...byTop.values()].sort((a, b) => a.top - b.top);
    const box = origin.getBoundingClientRect();
    const sheet = paper.getBoundingClientRect();
    const midY = box.top + box.height / 2;
    const s = scroller.getBoundingClientRect();
    const stripColour = paintedAt(box.left + box.width / 2, midY);
    // Beside the page at the strip's height, and beside the page lower down (the desk in Page view).
    // Just left of the page (a tucked sidebar keeps a thin edge button at the window's left edge).
    const besideX = sheet.left - s.left > 12 ? sheet.left - 6 : s.left + 3;
    const besideColour = paintedAt(besideX, midY);
    const deskColour = paintedAt(besideX, Math.min(sheet.top + 120, s.bottom - 10));
    const title = document.querySelector(".sidebar-title-row")?.getBoundingClientRect();
    return {
      lines,
      pageLeft: sheet.left,
      pageRight: sheet.right,
      pageWidth: sheet.width,
      textLeft: firstLine.getBoundingClientRect().left,
      stripColour,
      besideColour,
      deskColour,
      painters: painters.join(" | "),
      titleX: title?.left ?? -1,
      titleY: title?.top ?? -1,
      paged: !!document.querySelector(".is-paged"),
    };
  });

/** The strip's lines start on the page's left edge (continuous: the text's), inside the page, on the desk. */
function expectOnPageEdge(m: Strip, what: string) {
  const edge = m.paged ? m.pageLeft : m.textLeft;
  expect(m.lines.length, `${what}: strip has text`).toBeGreaterThan(0);
  m.lines.forEach((line, i) => {
    expect(Math.abs(line.left - edge), `${what}: line ${i + 1} starts at ${line.left}, edge ${edge}`).toBeLessThanOrEqual(1);
    expect(line.right, `${what}: line ${i + 1} ends at ${line.right}, page right ${m.pageRight}`).toBeLessThanOrEqual(m.pageRight + 1);
  });
  expect(m.stripColour, `${what}: painted under the strip`).toBe(m.deskColour);
  expect(m.besideColour, `${what}: painted beside the page at the strip's height`).toBe(m.deskColour);
}

test.describe("HS-10 Kept from strip", () => {
  test.use({ viewport: { width: 1600, height: 900 } });

  test("Page view: the strip starts on the page's left edge, on the desk", async ({ page }) => {
    await seedProject(page, SHORT, true);
    await keepAndOpen(page);
    await expect(page.locator(".origin")).toContainText(`Kept from “${SHORT}”`);
    const m = await measure(page);
    console.log("HS-10 page view", JSON.stringify(m));
    expect(m.paged).toBe(true);
    expectOnPageEdge(m, "Page view 1600");
  });

  test("continuous view: the strip starts on the text's left edge", async ({ page }) => {
    await seedProject(page, SHORT, false);
    await keepAndOpen(page);
    await expect(page.locator(".origin")).toContainText(`Kept from “${SHORT}”`);
    const m = await measure(page);
    console.log("HS-10 continuous", JSON.stringify(m));
    expect(m.paged).toBe(false);
    expectOnPageEdge(m, "continuous 1600");
  });

  // The strip reads the page variables from .writer-scroll, so it follows the zoom as the page does.
  for (const [paged, zoom] of [[true, 75], [false, 125]] as const) {
    test(`${paged ? "Page view" : "continuous"} at ${zoom}%: the strip still starts on the ${paged ? "page's" : "text's"} left edge`, async ({ page }) => {
      await seedProject(page, SHORT, paged);
      await setZoom(page, zoom);
      await keepAndOpen(page);
      await expect(page.locator(".origin")).toBeVisible();
      const m = await measure(page);
      console.log(`HS-10 zoom ${zoom} ${paged ? "page" : "continuous"}`, JSON.stringify(m));
      expectOnPageEdge(m, `${paged ? "Page view" : "continuous"} ${zoom}%`);
    });
  }

  // A line length narrows the continuous paper (in the document font's ch): the strip follows its text edge.
  test("continuous with a 50-character line length: the strip starts on the text's left edge", async ({ page }) => {
    await seedProject(page, LONG, false);
    const dialog = await openSettings(page, "Writing");
    await dialog.getByRole("button", { name: "Line length", exact: true }).click();
    await page.getByRole("option", { name: "50 characters", exact: true }).click();
    await closeSettings(page);
    await keepAndOpen(page);
    await expect(page.locator(".origin")).toBeVisible();
    const m = await measure(page);
    console.log("HS-10 line length 50", JSON.stringify(m));
    expect(m.pageWidth, "the line length narrowed the paper").toBeLessThan(816);
    expect(m.lines.length, "the long name wraps").toBeGreaterThan(1);
    expectOnPageEdge(m, "continuous, 50 characters");
    // Continuous: the strip ends inside the text column (the paper less its right margin), as the text does.
    const textRight = await page.locator(".ProseMirror").first().evaluate((el) => el.getBoundingClientRect().right);
    for (const line of m.lines) expect(line.right, "strip line ends inside the text column").toBeLessThanOrEqual(textRight + 1);
  });

  // The page variables moved from .editor-viewport to .writer-scroll: each pane of a split keeps its own.
  test("split view: each pane's scroll area carries its own page scale, and its paper follows it", async ({ page }) => {
    await seedProject(page, SHORT, true);
    await keepAndOpen(page);
    await page.locator("aside.sidebar").getByText(SHORT, { exact: true }).first().click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    const divider = (await page.locator(".split-divider").boundingBox())!;
    await page.mouse.move(divider.x + divider.width / 2, divider.y + divider.height / 2);
    await page.mouse.down();
    await page.mouse.move(divider.x + divider.width / 2 - 160, divider.y + divider.height / 2, { steps: 8 });
    await page.mouse.up();
    await settle(page);
    const panes = await page.locator(".split-pane").evaluateAll((els) =>
      els.map((pane) => {
        const scroller = pane.querySelector<HTMLElement>(".writer-scroll")!;
        const paper = pane.querySelector<HTMLElement>(".editor-paper")!;
        const scale = parseFloat(scroller.style.getPropertyValue("--page-scale"));
        const zoom = parseFloat(scroller.style.getPropertyValue("--paper-zoom"));
        return { width: pane.getBoundingClientRect().width, scale, zoom, paperZoom: parseFloat(getComputedStyle(paper).zoom) };
      }),
    );
    console.log("HS-10 split panes", JSON.stringify(panes));
    expect(panes).toHaveLength(2);
    expect(Math.abs(panes[0].scale - panes[1].scale), "the two panes have different fit scales").toBeGreaterThan(0.05);
    for (const p of panes) expect(Math.abs(p.paperZoom - p.scale * p.zoom), "paper zoom = its own pane's scale").toBeLessThan(0.001);
  });

  for (const paged of [true, false]) {
    test(`850 x 600, ${paged ? "Page view" : "continuous"}: a 120-character name wraps inside the page and reopens in place`, async ({ page }) => {
      expect(LONG.length).toBe(120);
      await seedProject(page, LONG, paged);
      await keepAndOpen(page);
      await page.setViewportSize({ width: 850, height: 600 });
      await settle(page);
      const first = await measure(page);
      console.log(`HS-10 850 ${paged ? "page" : "continuous"}`, JSON.stringify(first));
      expect(first.lines.length, "the long name wraps").toBeGreaterThan(1);
      expectOnPageEdge(first, `850 ${paged ? "Page view" : "continuous"}`);
      // Close the fragment (open the section), open it again: the same positions (R6), and the sidebar's
      // title row (tests/of2-fragment-title.spec.ts measure) is where it is in the section.
      await openRow(page, LONG);
      await expect(page.locator(".origin")).toHaveCount(0);
      const section = await page.locator(".sidebar-title-row").boundingBox();
      await openRow(page, WORDS);
      await expect(page.locator(".origin")).toBeVisible();
      const again = await measure(page);
      console.log(`HS-10 850 ${paged ? "page" : "continuous"} again`, JSON.stringify(again), JSON.stringify(section));
      expect(section, "sidebar title row").not.toBeNull();
      expect(Math.abs(again.titleX - section!.x), "title x").toBeLessThanOrEqual(0.5);
      expect(Math.abs(again.titleY - section!.y), "title y").toBeLessThanOrEqual(0.5);
      expect(again.lines.length).toBe(first.lines.length);
      again.lines.forEach((line, i) => {
        expect(Math.abs(line.left - first.lines[i].left), `reopened line ${i + 1} left`).toBeLessThanOrEqual(0.5);
        expect(Math.abs(line.top - first.lines[i].top), `reopened line ${i + 1} top`).toBeLessThanOrEqual(0.5);
      });
      expect(Math.abs(again.pageLeft - first.pageLeft), "reopened page left").toBeLessThanOrEqual(0.5);
    });
  }

  // SHOTS (Decision 8): each picture asks "does Kept from start on the page's left edge, on the desk colour,
  // and does a long name wrap inside the page?" Every scene is measured as well as drawn.
  const scenes: { w: number; h: number; title: string; looks: { dark: boolean; color: boolean }[] }[] = [
    { w: 2560, h: 1415, title: SHORT, looks: [{ dark: false, color: false }, { dark: true, color: true }] },
    { w: 2560, h: 1415, title: LONG, looks: [{ dark: false, color: false }, { dark: true, color: true }] },
    { w: 1240, h: 840, title: LONG, looks: [{ dark: false, color: false }, { dark: true, color: true }] },
    { w: 850, h: 600, title: LONG, looks: [{ dark: false, color: true }, { dark: true, color: false }] },
  ];
  for (const scene of scenes)
    for (const look of scene.looks)
      for (const paged of [true, false]) {
        const name = `${scene.w}x${scene.h}-${scene.title === LONG ? "long" : "short"}-${paged ? "page" : "continuous"}-${look.dark ? "dark" : "light"}-${look.color ? "color" : "plain"}`;
        test(`picture ${name}`, async ({ page }, testInfo) => {
          await page.emulateMedia({ colorScheme: look.dark ? "dark" : "light" });
          if (look.color)
            await page.addInitScript(() =>
              localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: "color" })),
            );
          await seedProject(page, scene.title, paged);
          if (look.color) await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
          await keepAndOpen(page);
          await page.setViewportSize({ width: scene.w, height: scene.h });
          await openRow(page, WORDS);
          await expect(page.locator(".origin")).toBeVisible();
          await page.mouse.move(scene.w - 40, scene.h - 40);
          await settle(page);
          const m = await measure(page);
          console.log(`HS-10 ${name}`, JSON.stringify(m));
          await page.screenshot({ path: testInfo.outputPath(`hs10-${name}.png`) });
          expectOnPageEdge(m, name);
        });
      }
});
