import { expect, test, type Locator, type Page } from "@playwright/test";
import { CARD_NEED, CARD_SLIM, fitWorkspace } from "../src/app/workspaceFit";
import { textPdf } from "../src/research/pdf/testPdfs";
import { seedComments } from "./helpers/commentFixtures";
import { goToComments } from "./helpers/goToComments";
import { showTuckedSidebar } from "./helpers/settings";

// A7, the room rule on screen: a panel, the sidebar and comment cards give way only when the real widths do not fit,
// and a panel the writer asked for is never closed to show something else. Widths are compared with fitWorkspace on
// the row's own width; where the page stands is worked out here from its answer.

type Paper = "letter" | "a4" | "legal";
type Setup = {
  size?: [number, number]; zoom?: number; paper?: Paper; view?: "pages" | "continuous"; sidebar?: number; aside?: number;
  floating?: boolean; bar?: boolean;
};
const PAGE_WIDTH = { letter: 816, a4: 210 / 25.4 * 96, legal: 816 };
const NOTE = "00000000-0000-4000-9000-000000000077";

async function start(page: Page, { size = [1600, 900], zoom = 100, paper = "letter", view = "pages", sidebar = 270, aside = 390, floating = false, bar = false }: Setup = {}) {
  await page.setViewportSize({ width: size[0], height: size[1] });
  await page.addInitScript((a) => {
    if (sessionStorage.getItem("a7")) return;
    sessionStorage.setItem("a7", "1");
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ width: a.sidebar, pinned: true, floating: a.floating }));
    localStorage.setItem("personal-word.asidePanelWidth", String(a.aside));
  }, { sidebar, aside, floating });
  if (bar)
    await page.addInitScript(() => addEventListener("DOMContentLoaded", () => {
      const css = document.createElement("style");
      css.textContent = ".writer-scroll::-webkit-scrollbar { width: 15px; } .writer-scroll::-webkit-scrollbar-thumb { background: #888; }";
      document.head.append(css);
    }));
  await seedComments(page, ["attached", "lost"]);
  await page.evaluate((a) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.pageLayout = { mode: a.view, paper: a.paper, margin: 96, zoom: a.zoom };
    // Past the words a comment keeps as its surroundings, or the comment counts as detached.
    p.entries[0].content.content[1].content.push({ type: "footnoteReference", attrs: { id: a.note } });
    p.research = { sources: [{ id: "00000000-0000-4000-9000-000000000078", kind: "book", title: "Atlas of Tides", authors: ["Ana Brook"], year: "2019" }], notes: [], footnotes: [{ id: a.note, text: "A note." }] };
    const id = "00000000-0000-4000-9000-000000000001";
    p.entries.push({ id, kind: "fragment", title: "A fragment", text: "Kept words.", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Kept words." }] }] }, updatedAt: new Date().toISOString(), origin: { sectionId: p.entries[0].id, sectionTitle: "Section 1", from: 1, to: 1, context: "", removedAt: "2026-12-16T00:00:00.000Z" } });
    localStorage.setItem(key, JSON.stringify(p));
  }, { zoom, paper, view, note: NOTE });
  await page.reload();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator(".format-bar").first()).toBeVisible();
}

const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true });
const aside = (page: Page) => page.locator(".research-aside:not(.fragment-aside)");
const library = (page: Page) => page.locator(".fragment-aside");
const heading = (page: Page, id: string) => page.locator(`.sidebar .group-title[data-row-id="${id}"]`);
const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
const setComments = (page: Page, on: boolean) =>
  page.evaluate((v) => (window as unknown as { __commentView: { setOn(on: boolean): void } }).__commentView.setOn(v), on);

async function open(page: Page, id: "research" | "fragments" | "history") {
  await showTuckedSidebar(page);
  await heading(page, id).click();
  await expect(id === "research" ? aside(page) : id === "fragments" ? library(page) : page.locator(".versions")).toBeVisible();
}
async function close(page: Page, id: "research" | "fragments" | "history") {
  if (id === "history") await page.locator(".versions").getByRole("button", { name: /close/i }).first().click();
  else await page.getByRole("button", { name: id === "research" ? "Close research" : "Close fragment library" }).click();
  await expect(id === "research" ? aside(page) : id === "fragments" ? library(page) : page.locator(".versions")).toHaveCount(0);
}

type Seen = Awaited<ReturnType<typeof measure>>;
/** What stands where, once nothing has moved for four frames; `rest` is false when that never came. */
function measure(page: Page) {
  return page.evaluate(async () => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    const own = probe.getBoundingClientRect().width > 75;
    probe.remove();
    const zoomOf = (el: Element | null) => { let z = 1; for (let n = el; n; n = n.parentElement) z *= parseFloat(getComputedStyle(n).zoom) || 1; return z; };
    const box = (el: Element | null | undefined) => {
      if (!el || !(el as HTMLElement).offsetWidth) return null;
      const r = el.getBoundingClientRect();
      const k = own ? zoomOf(el) : 1;
      return { left: r.left * k, right: r.right * k, width: r.width * k };
    };
    const q = (selector: string) => document.querySelector(selector);
    const read = () => {
      const scroller = q(".writer-scroll") as HTMLElement | null;
      const viewport = q(".editor-viewport");
      const bars = [...document.querySelectorAll<HTMLElement>(".topbar, .writer > .format-bar, .find-bar > .bar, .pane-footer")].map((bar) => {
        const cs = getComputedStyle(bar);
        const r = bar.getBoundingClientRect();
        const start = parseFloat(cs.paddingLeft), end = parseFloat(cs.paddingRight);
        return { name: bar.className, left: r.left, width: r.width, content: r.width - start - end, centre: r.left + start + (r.width - start - end) / 2 };
      });
      return {
        row: q(".app")!.getBoundingClientRect().width,
        tucked: !!q(".sidebar-shell.is-overlay"),
        floating: !!q(".sidebar-shell.is-floating"),
        sidebar: box(q("aside.sidebar")),
        workspace: box(q("main.workspace"))!,
        scroller: box(scroller)!,
        bar: scroller ? scroller.offsetWidth - scroller.clientWidth : 0,
        paper: box(q(".editor-paper"))!,
        ruler: box(q(".is-paged .ruler-strip .document-ruler")),
        aside: box([...document.querySelectorAll<HTMLElement>(".research-aside")].find((a) => a.offsetWidth && !a.matches(".out-of-flow"))),
        history: box(q(".versions")),
        card: box(q(".citation-card")),
        panes: [...document.querySelectorAll(".split-pane")].map((p) => p.getBoundingClientRect().width),
        inset: viewport ? parseFloat(getComputedStyle(viewport).paddingLeft) : 0,
        cards: (window as unknown as { __commentView?: { get(): { cardsMode: string } } }).__commentView?.get().cardsMode,
        bars,
      };
    };
    const frame = () => new Promise((done) => requestAnimationFrame(done));
    await frame();
    await frame();
    let last = JSON.stringify(read());
    let same = 0;
    for (let i = 0; i < 90 && same < 4; i++) {
      await frame();
      const now = JSON.stringify(read());
      same = now === last ? same + 1 : 0;
      last = now;
    }
    return { ...(JSON.parse(last) as ReturnType<typeof read>), rest: same >= 4 };
  });
}

type Asked = { zoom?: number; paper?: Paper; sidebar?: number; docked?: boolean; panel: number | null; comments: boolean };
const near = (a: number, b: number, tol: number, what: string) => expect(Math.abs(a - b), `${what}: ${a.toFixed(1)}, not ${b.toFixed(1)}`).toBeLessThanOrEqual(tol);

/** The whole drawing against the sums, for one writing pane. */
function expectRoom(seen: Seen, { zoom = 100, paper = "letter", sidebar = 270, docked = true, panel, comments }: Asked, what: string) {
  const history = seen.history?.width ?? 0;
  const fit = fitWorkspace({
    rowWidth: seen.row, sidebarDocked: docked, sidebarWidth: sidebar, panelWidth: panel, panelMin: 260, panes: [{ share: 1, writing: true }],
    pageWidth: PAGE_WIDTH[paper], zoom, cards: comments ? CARD_NEED : null, historyRoom: history, sidebarFirst: true,
  });
  expect(seen.rest, `${what}: comes to rest`).toBe(true);
  expect(seen.tucked, `${what}: tucked`).toBe(docked && fit.tuckSidebar);
  if (seen.cards !== undefined) expect(seen.cards, `${what}: cards`).toBe(fit.cards);
  if (panel === null) expect(seen.aside, `${what}: no panel`).toBeNull();
  else near(seen.aside!.width, fit.panelWidth!, 0.5, `${what}: panel`);
  const left = docked && !fit.tuckSidebar ? sidebar : 0;
  const pane = seen.row - history - left - (fit.panelWidth === null ? 0 : fit.panelWidth + 3);
  const page = fit.fitScale * PAGE_WIDTH[paper] * zoom / 100;
  const inset = 16 * Math.max(1, zoom / 100);
  const clipped = page + 2 * inset > pane + 1;
  near(seen.paper.width, page, 1.3, `${what}: page width`);
  near(seen.paper.left, left + (clipped ? inset : fit.pagePad ? inset + fit.pagePad.start : (pane - page) / 2), 1.3, `${what}: page left`);
  if (seen.ruler) {
    near(seen.ruler.left, seen.paper.left, 1, `${what}: ruler's left edge`);
    near(seen.ruler.right, seen.paper.right, 1, `${what}: ruler's right edge`);
  }
  if (!clipped) {
    expect(seen.paper.left, `${what}: clear of the sidebar`).toBeGreaterThanOrEqual(left - 0.5);
    expect(seen.paper.right, `${what}: clear of the panel`).toBeLessThanOrEqual((seen.aside?.left ?? seen.row - history) + 0.5);
  }
}

/** Every bar's content stands over the page, as far as the bar's own edges let it. */
function expectCentres(seen: Seen, what: string) {
  expect(seen.bars.length).toBeGreaterThanOrEqual(3);
  const page = (seen.paper.left + seen.paper.right) / 2 + seen.bar / 2;
  for (const { name, left, width, content, centre } of seen.bars) {
    const want = Math.max(left + 24 + content / 2, Math.min(left + width - 24 - content / 2, page));
    near(centre, want, 1, `${what}: ${name}`);
  }
}

// ---------------------------------------------------------------- what keeps a panel, and what ends it

test("Research stays through every way of showing something else", async ({ page }) => {
  await start(page);
  await open(page, "research");
  const stays = async (what: string) => {
    await expect(aside(page), what).toBeVisible();
    await expect(aside(page), what).not.toHaveAttribute("aria-hidden", "true");
  };
  await row(page, "Section 2").click();
  await expect(editor(page)).toContainText("Another section");
  await stays("a section's row");

  await row(page, "Section 1").focus();
  await page.keyboard.press("Enter");
  await expect(editor(page)).toContainText("The attached words");
  await stays("Enter on a row");

  await page.keyboard.press("ControlOrMeta+Shift+p");
  const palette = page.getByRole("dialog", { name: "Command palette" });
  await expect(palette).toBeVisible();
  await page.keyboard.type("Section 2");
  await palette.getByRole("option").filter({ hasText: "Section 2" }).first().click();
  await expect(editor(page)).toContainText("Another section");
  await stays("the command palette");

  await page.getByRole("textbox", { name: "Search project" }).fill("attached words");
  await page.locator(".sidebar").getByRole("button", { name: /^Section 1.*1 match/ }).click();
  await expect(editor(page)).toContainText("The attached words");
  await stays("a search result");
  await page.getByRole("textbox", { name: "Search project" }).fill("");

  await editor(page).locator(".footnote-reference").first().click();
  await stays("a footnote number");

  await row(page, "Bibliography").click();
  await expect(page.locator(".bibliography-page")).toBeVisible();
  await expect(aside(page)).toHaveCount(0);
  await row(page, "Section 1").click();
  await stays("Bibliography and back");

  await goToComments(page);
  const comment = page.locator("article.feature-item");
  await comment.filter({ hasText: "Comment attached" }).getByRole("button", { name: "Go to passage" }).click();
  await expect(editor(page)).toBeVisible();
  await stays("a comment's Go to passage");
  await goToComments(page);
  await comment.filter({ hasText: "Comment lost" }).getByRole("button", { name: "Reattach to selection" }).click();
  await expect(editor(page)).toBeVisible();
  await stays("attaching a comment by hand");
  await page.getByRole("button", { name: "Cancel" }).click(); // back to the Comments page
  await row(page, "Section 1").click();
  await stays("and leaving that");

  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await stays("Open beside");
});

test("Research stays through History and a restored version, and comes back with its project", async ({ page }) => {
  await start(page);
  const words = "Old wording of this section.";
  await editor(page).fill(words);
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Keep this");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await editor(page).fill("New wording of this section.");
  await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  await open(page, "research");
  await open(page, "history");
  await expect(aside(page)).toBeVisible();
  for (const restore of ["Restore paragraph from snapshot", "Restore this version"]) {
    if (!(await page.locator(".versions").count())) await open(page, "history");
    await page.locator(".versions").getByRole("button", { name: /Keep this/ }).click();
    await page.locator(".version-pages").getByRole("button", { name: restore }).click();
    await expect(editor(page)).toContainText("Old wording");
    await expect(aside(page), restore).toBeVisible();
    await editor(page).fill("New wording of this section.");
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
  }
  // Another project has no panel of this one's, and this one has its own again.
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Another");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editor(page)).toBeVisible();
  await expect(aside(page)).toHaveCount(0);
  await page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name: "Scroll trial", exact: true }).click();
  await expect(aside(page)).toBeVisible();
});

test("a fragment opened from the library leaves the library; the X and the other panel end one", async ({ page }) => {
  await start(page);
  await open(page, "fragments");
  await library(page).locator(".fragment-title").first().click();
  await library(page).getByRole("button", { name: "Open in editor" }).click();
  await expect(editor(page)).toContainText("Kept words");
  await expect(library(page)).toBeVisible();
  await open(page, "research");
  await expect(library(page)).toHaveCount(0);
  await close(page, "research");
  await row(page, "Section 1").click();
  await expect(page.locator(".research-aside")).toHaveCount(0);
  // The Bibliography row is listed under Research and asks for no panel.
  await row(page, "Bibliography").click();
  await row(page, "Section 1").click();
  await expect(editor(page)).toBeVisible();
  await expect(page.locator(".research-aside")).toHaveCount(0);
});

// ---------------------------------------------------------------- the drawing against the sums

const WIDTHS = [850, 960, 1020, 1240, 1342, 1388, 1440, 1600, 1800, 2060, 2560];
for (const [zoom, paper, sidebar, wide, view] of [
  [100, "letter", 270, 390, "pages"], [75, "a4", 190, 260, "pages"], [125, "legal", 270, 260, "pages"], [150, "letter", 190, 390, "pages"], [100, "a4", 270, 390, "pages"],
] as const) {
  for (const comments of [false, true])
    test(`the page, the panel and the sidebar stand as the sums say: ${paper} at ${zoom}%, sidebar ${sidebar}, panel ${wide}, comments ${comments ? "on" : "off"}`, async ({ page }) => {
      await start(page, { zoom, paper, sidebar, aside: wide, view });
      await setComments(page, comments);
      const sweep = async (panel: number | null, what: string) => {
        for (const width of WIDTHS) {
          await page.setViewportSize({ width, height: 900 });
          const seen = await measure(page);
          expectRoom(seen, { zoom, paper, sidebar, panel, comments }, `${width} ${what}`);
          expectCentres(seen, `${width} ${what}`);
        }
      };
      await sweep(null, "alone");
      await open(page, "research");
      await sweep(wide, "Research");
      await open(page, "history");
      await sweep(wide, "Research, then History");
      await close(page, "research");
      await sweep(null, "History");
      await open(page, "fragments");
      await sweep(wide, "History, then Fragments");
    });
}

test("the order of opening changes nothing, and Zoom 150 gives the same place twice", async ({ page }) => {
  await start(page, { size: [2060, 1000], zoom: 150 });
  await open(page, "research");
  await open(page, "history");
  const one = await measure(page);
  await close(page, "research");
  await open(page, "research");
  const other = await measure(page);
  expect({ ...other, bars: 0 }).toEqual({ ...one, bars: 0 });
  await page.setViewportSize({ width: 1500, height: 1000 });
  await measure(page);
  await page.setViewportSize({ width: 2060, height: 1000 });
  expect({ ...(await measure(page)), bars: 0 }).toEqual({ ...one, bars: 0 });
});

test("Continuous: the text column keeps the row's centre beside Research", async ({ page }) => {
  await start(page, { view: "continuous", size: [2560, 1000] });
  await open(page, "research");
  const seen = await measure(page);
  near((seen.paper.left + seen.paper.right) / 2, 270 + (2560 - 270) / 2, 1, "the column's centre");
  expectCentres(seen, "Continuous");
  await page.setViewportSize({ width: 1440, height: 900 });
  const small = await measure(page);
  expect(small.paper.right).toBeLessThanOrEqual(small.aside!.left - 1);
});

for (const view of ["pages", "continuous"] as const)
  test(`the line over a fragment stands with the page: ${view}`, async ({ page }) => {
    await start(page, { size: [2560, 1000], view });
    await row(page, "A fragment").click();
    await expect(editor(page)).toContainText("Kept words");
    const lefts = () => page.evaluate(() => {
      const paged = !!document.querySelector(".is-paged");
      const line = document.querySelector<HTMLElement>(".writer-slot")!;
      return { line: line.getBoundingClientRect().left + parseFloat(getComputedStyle(line).paddingLeft), page: document.querySelector(paged ? ".editor-paper" : ".ProseMirror")!.getBoundingClientRect().left };
    });
    const apart: number[] = [];
    for (const step of ["alone", "Research", "Research and comments"]) {
      if (step === "Research") await open(page, "research");
      if (step.endsWith("comments")) await setComments(page, true);
      await measure(page);
      const at = await lefts();
      apart.push(at.line - at.page);
    }
    // Whatever stood between them with the page in the middle stands there still.
    near(apart[0], 0, 2, "alone");
    near(apart[1], apart[0], 1, "beside Research");
    near(apart[2], apart[0], 1, "with comments");
  });

test("the Find rows stand over the page too", async ({ page }) => {
  await start(page, { size: [2560, 1000] });
  await open(page, "research");
  await setComments(page, true);
  await editor(page).click();
  await page.keyboard.press("ControlOrMeta+f");
  await expect(page.locator(".find-bar")).toBeVisible();
  const seen = await measure(page);
  expect(seen.bars.some((b) => !/topbar|format-bar|pane-footer/.test(b.name))).toBe(true);
  expectCentres(seen, "Find");
});

test("splits: the panes share what is left, the page does not slide, and one card shows at a time", async ({ page }) => {
  await start(page, { size: [1600, 900] });
  await setComments(page, true);
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await open(page, "research");
  for (const width of [850, 960, 1240, 1600, 2560]) {
    await page.setViewportSize({ width, height: 900 });
    const seen = await measure(page);
    const fit = fitWorkspace({ rowWidth: width, sidebarDocked: true, sidebarWidth: 270, panelWidth: 390, panelMin: 260, panes: [{ share: 0.5, writing: true }, { share: 0.5, writing: true }], pageWidth: 816, zoom: 100, cards: CARD_NEED, sidebarFirst: true });
    expect([seen.tucked, seen.cards], String(width)).toEqual([fit.tuckSidebar, "single"]);
    near(seen.aside!.width, fit.panelWidth!, 0.5, `${width}: panel`);
    seen.panes.forEach((pane, i) => near(pane, fit.paneWidths[i], 4, `${width}: pane ${i + 1}`));
    expect(await page.locator("main.workspace").evaluate((el) => (el as HTMLElement).style.getPropertyValue("--page-pad-start"))).toBe("");
  }
});

// ---------------------------------------------------------------- floating

test("Floating: History leaves the sidebar floating at 2560 and docks it where it takes its margin", async ({ page }) => {
  await start(page, { size: [2560, 1000], floating: true });
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
  await open(page, "history");
  let seen = await measure(page);
  expect([seen.floating, seen.rest]).toEqual([true, true]);
  expectRoom(seen, { docked: false, panel: null, comments: false }, "2560 floating, History");
  await page.setViewportSize({ width: 1440, height: 1000 });
  seen = await measure(page);
  expect([seen.floating, seen.rest]).toEqual([false, true]);
  expect(seen.sidebar!.right).toBeLessThanOrEqual(seen.paper.left);
  await close(page, "history");
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-floating/);
});

for (const [name, floating, panel] of [
  ["docked, with Research and comments", false, "research"], ["floating, with comments", true, null], ["floating, with Research", true, "research"],
  ["floating, with Fragments and comments", true, "fragments"], ["floating, with Research and comments", true, "research"],
] as const)
  test(`nothing swings between two states at any width: ${name}`, async ({ page }) => {
    await start(page, { size: [1600, 900], floating });
    await setComments(page, name.endsWith("comments"));
    if (panel) {
      await showTuckedSidebar(page);
      await heading(page, panel).click();
    }
    const seenAt = new Map<number, string>();
    const at = async (width: number) => {
      await page.setViewportSize({ width, height: 900 });
      const seen = await measure(page);
      expect(seen.rest, `${width}: comes to rest`).toBe(true);
      if (seen.floating && seen.sidebar) expect(seen.sidebar.right, `${width}: sidebar clear of the page`).toBeLessThanOrEqual(seen.paper.left - 15.5);
      if (seen.card) expect(seen.card.left, `${width}: card clear of the page`).toBeGreaterThanOrEqual(seen.paper.right + 15.5);
      return JSON.stringify([seen.floating, seen.tucked, seen.cards, Math.round(seen.paper.left), !!seen.card, Math.round(seen.aside?.width ?? 0)]);
    };
    const widths = [...Array.from({ length: 44 }, (_, i) => 850 + i * 25), 1342, 1360, 1381, 2240, 2560].sort((a, b) => a - b);
    for (const width of widths) seenAt.set(width, await at(width));
    // The same from the other side: what is drawn before leaves no trace.
    for (const width of widths.reverse()) expect(await at(width), `${width} from above`).toBe(seenAt.get(width));
  });

// ---------------------------------------------------------------- dragging

/** Takes hold of a divider; what it returns moves the pointer `dx` from the press. */
async function grab(page: Page, name: string) {
  const box = (await page.getByRole("separator", { name }).boundingBox())!;
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  return (dx: number) => page.mouse.move(x + dx, y, { steps: 6 });
}

test("dragging Research's edge moves the page only; the rule runs at the release, and Escape puts the size back", async ({ page }) => {
  await start(page, { size: [1440, 900] });
  await open(page, "research");
  const before = await measure(page);
  expect(before.tucked).toBe(false);
  let to = await grab(page, "Resize side panel");
  await to(-200);
  let seen = await measure(page);
  near(seen.aside!.width, 590, 1, "the panel follows the pointer");
  expect(seen.tucked, "the sidebar waits").toBe(false);
  expect(seen.sidebar).toEqual(before.sidebar);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect({ ...(await measure(page)), bars: 0 }).toEqual({ ...before, bars: 0 });
  to = await grab(page, "Resize side panel");
  await to(-200);
  await page.mouse.up();
  seen = await measure(page);
  expect(seen.tucked, "let go, the sidebar tucks").toBe(true);
  near(seen.aside!.width, 590, 1, "the size just set is kept");
});

test("dragging the sidebar across the tuck width tucks it only at the release; Escape puts it back", async ({ page }) => {
  await start(page, { size: [1400, 900], sidebar: 250 });
  await open(page, "research");
  const before = await measure(page);
  expect(before.tucked).toBe(false);
  let to = await grab(page, "Sidebar width");
  await to(120);
  let seen = await measure(page);
  expect(seen.tucked, "it stays while it is held").toBe(false);
  near(seen.sidebar!.width, 370, 1, "it follows the pointer");
  near(seen.aside!.width, 390, 0.5, "Research does not move");
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect({ ...(await measure(page)), bars: 0 }).toEqual({ ...before, bars: 0 });
  to = await grab(page, "Sidebar width");
  await to(120);
  await page.mouse.up();
  seen = await measure(page);
  expect(seen.tucked).toBe(true);
});

test("dragging the split divider moves nothing but the panes, and Escape puts it back", async ({ page }) => {
  await start(page, { size: [1100, 900] });
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await open(page, "research");
  const before = await measure(page);
  const to = await grab(page, "Resize split view");
  await to(-150);
  const seen = await measure(page);
  expect([seen.tucked, seen.aside, seen.sidebar]).toEqual([before.tucked, before.aside, before.sidebar]);
  expect(seen.panes[0]).toBeLessThan(before.panes[0] - 20);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect((await measure(page)).panes).toEqual(before.panes);
});

test("in a split the panel's edge stops where a pane would be under 112 px", async ({ page }) => {
  await start(page, { size: [1100, 900] });
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await open(page, "research");
  const to = await grab(page, "Resize side panel");
  await to(-600);
  const held = await measure(page);
  expect(Math.min(...held.panes)).toBeGreaterThanOrEqual(108);
  await page.mouse.up();
  const after = await measure(page);
  expect([after.tucked, after.aside!.width]).toEqual([held.tucked, held.aside!.width]);
});

test("a panel closed by a key in the middle of its drag leaves no drag behind", async ({ page }) => {
  await start(page, { size: [1440, 900] });
  await open(page, "research");
  const to = await grab(page, "Resize side panel");
  await to(-100);
  await page.getByRole("button", { name: "Close research" }).focus();
  await page.keyboard.press("Enter");
  await expect(aside(page)).toHaveCount(0);
  await page.mouse.up();
  await page.setViewportSize({ width: 960, height: 900 });
  expectRoom(await measure(page), { panel: null, comments: false }, "960 after the drag");
});

for (const width of [850, 1000])
  test(`a panel dragged wide leaves the smallest page its room, with History too, and gets its width back: ${width}`, async ({ page }) => {
    const floor = 0.25 * 816 + 2 * 16; // a quarter of a Letter page, and its room on each side
    await start(page, { size: [width, 800] });
    await open(page, "research");
    let to = await grab(page, "Resize side panel");
    await to(-500);
    const held = await measure(page);
    await page.mouse.up();
    const wide = Math.min(720, width - 3 - floor);
    for (const seen of [held, await measure(page)]) near(seen.aside!.width, wide, 1, "as wide as the page allows");
    await open(page, "history");
    let seen = await measure(page);
    expect(seen.workspace?.width ?? 0, "the page keeps its room beside History").toBeGreaterThanOrEqual(floor - 1);
    expect(seen.history!.width, "and History its width").toBe(290);
    await close(page, "history");
    near((await measure(page)).aside!.width, wide, 1, "the width set comes back");
    await open(page, "history");
    to = await grab(page, "Resize side panel");
    await to(-300);
    seen = await measure(page);
    expect(seen.workspace?.width ?? 0, "also while the edge is dragged beside it").toBeGreaterThanOrEqual(floor - 1);
    await page.mouse.up();
  });

for (const [name, dx] of [["Resize side panel", -330], ["Sidebar width", 250]] as const)
  test(`a window made smaller ends the drag, and no pane is squeezed away: ${name}`, async ({ page }) => {
    await start(page, { size: [1600, 900] });
    await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
    await open(page, "research");
    const to = await grab(page, name);
    await to(dx / 10);
    await page.setViewportSize({ width: 900, height: 900 });
    await to(dx);
    expect(Math.min(...(await measure(page)).panes)).toBeGreaterThanOrEqual(108);
    await page.mouse.up();
    expect(Math.min(...(await measure(page)).panes)).toBeGreaterThanOrEqual(108);
  });

for (const view of ["pages", "continuous"] as const)
  test(`a panel dragged wide never pushes the words under a floating sidebar: ${view}`, async ({ page }) => {
    await start(page, { size: [1600, 900], floating: true, view });
    await open(page, "fragments");
    const before = await measure(page);
    expect(before.floating).toBe(true);
    const words = () => page.locator(view === "pages" ? ".editor-paper" : ".writing-surface").first().boundingBox();
    const at = (await words())!.x;
    const to = await grab(page, "Resize side panel");
    for (const dx of [-1, -120, -240, -330]) {
      await to(dx);
      const seen = await measure(page);
      expect(seen.floating, "it floats until the release").toBe(true);
      expect(seen.sidebar).toEqual(before.sidebar);
      expect((await words())!.x, `${dx} px`).toBeGreaterThanOrEqual(seen.sidebar!.right + 15);
      if (dx === -1) near((await words())!.x, at, 1.5, "and nothing jumps at the first move");
    }
    await page.mouse.up();
    const seen = await measure(page);
    expect(seen.rest).toBe(true);
    near(seen.aside!.width, 720, 1, "the width just set is kept");
    if (seen.floating) expect((await words())!.x).toBeGreaterThanOrEqual(seen.sidebar!.right + 15);
  });

test("only the pointer that took the edge moves it, and the first move counts wherever it lands", async ({ page }) => {
  await start(page, { size: [1440, 900] });
  await setComments(page, true);
  await open(page, "research");
  const drawn = (await measure(page)).aside!.width;
  expect(drawn).toBeLessThan(380);
  const edge = (await page.getByRole("separator", { name: "Resize side panel" }).boundingBox())!;
  const x = edge.x + edge.width / 2;
  await page.mouse.move(x, 400);
  await page.mouse.down();
  await page.mouse.move(x - (390 - drawn), 400); // one move, right onto the width that is stored
  near((await measure(page)).aside!.width, 390, 0.5, "the first move");
  await page.evaluate(() => { for (const type of ["pointermove", "pointerup"]) window.dispatchEvent(new PointerEvent(type, { pointerId: 77, clientX: 700, bubbles: true })); });
  near((await measure(page)).aside!.width, 390, 0.5, "another pointer moves nothing");
  await page.mouse.move(x - 150, 400);
  near((await measure(page)).aside!.width, drawn + 150, 1, "nor ends the drag");
  await page.mouse.up();
});

test("Research dragged wide over slim cards: page, card and panel never cross, and the card can be scrolled to", async ({ page }) => {
  await start(page, { size: [1400, 900] });
  await setComments(page, true);
  await open(page, "research");
  expect((await measure(page)).cards).toBe("slim");
  // C8 draws the cards; here a box as wide as a slim one stands where a card will: 16 px right of the page.
  await page.locator(".writer-scroll").evaluate((el, width) => {
    const card = document.createElement("div");
    card.id = "stand-in";
    card.style.cssText = `position:absolute;width:${width}px;height:80px;top:120px;background:tomato`;
    (el as HTMLElement).style.position = "relative";
    el.append(card);
    const place = () => {
      const paper = el.querySelector(".editor-viewport")!.getBoundingClientRect();
      const cs = getComputedStyle(el.querySelector(".editor-viewport")!);
      const sheet = [...el.querySelectorAll<HTMLElement>(".editor-paper")][0].getBoundingClientRect();
      card.style.left = Math.max(sheet.right, paper.left + parseFloat(cs.paddingLeft)) - el.getBoundingClientRect().left + el.scrollLeft + 16 + "px";
      requestAnimationFrame(place);
    };
    place();
  }, CARD_SLIM);
  const to = await grab(page, "Resize side panel");
  await to(-460);
  const seen = await measure(page);
  const card = await page.locator("#stand-in").boundingBox();
  const edge = seen.scroller.right;
  expect(edge, "the pane ends where the panel starts").toBeLessThanOrEqual(seen.aside!.left + 0.5);
  expect(card!.x).toBeGreaterThanOrEqual(seen.paper.right + 15);
  const scrolled = await page.locator(".writer-scroll").evaluate((el) => {
    el.scrollLeft = el.scrollWidth;
    return document.querySelector("#stand-in")!.getBoundingClientRect().right - el.getBoundingClientRect().right;
  });
  expect(scrolled, "the whole card can be scrolled into view").toBeLessThanOrEqual(0.5);
  await page.mouse.up();
  expect((await measure(page)).rest).toBe(true);
});

// ---------------------------------------------------------------- three panes

async function threePanes(page: Page, size: [number, number], press = (openBeside: Locator) => openBeside.click()) {
  await start(page, { size });
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await open(page, "research");
  const source = page.locator(".source-item").filter({ hasText: "Atlas of Tides" });
  const toggle = source.locator("button.source-toggle");
  if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "atlas.pdf", mimeType: "application/pdf", buffer: Buffer.from(await textPdf([["A page of the atlas"]])) });
  await expect(source.locator(".source-pdf-field")).toContainText(".pdf");
  await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
  await page.evaluate(() => {
    const moved = ((window as unknown as { __moved: string[] }).__moved = []) as string[];
    const watch = () => {
      for (const a of document.getAnimations()) {
        const el = (a.effect as KeyframeEffect).target;
        if (a.playState === "running" && el?.matches(".research-aside, .aside-resizer")) moved.push(`${el.className} ${(a as CSSTransition).transitionProperty ?? (a as CSSAnimation).animationName}`);
      }
      requestAnimationFrame(watch);
    };
    watch();
  });
  await press(source.getByRole("button", { name: "Open beside" }));
  await expect(page.locator(".split-pane")).toHaveCount(3);
}

test("a third pane without 420 px each sets Research aside; it returns when it fits, or on its row", async ({ page }) => {
  await threePanes(page, [1600, 1000]);
  await expect(aside(page)).toBeHidden();
  await expect(aside(page), "still there, out of sight").toHaveCount(1);
  await expect(page.locator(".aside-resizer")).toHaveCount(0);
  let seen = await measure(page);
  expect(Math.min(...seen.panes)).toBeGreaterThanOrEqual(416);
  expect(await page.evaluate(() => (window as unknown as { __moved: string[] }).__moved), "no animation on it").toEqual([]);
  // Its row says why, to the mouse and to the keyboard, and is not lit.
  await heading(page, "research").hover();
  const tip = page.getByRole("tooltip");
  await expect(tip).toHaveText("Research steps aside while three panes need the room. Click to bring it back.");
  await expect(heading(page, "research")).not.toHaveClass(/selected/);
  // A wider window gives it back by itself.
  await page.setViewportSize({ width: 2560, height: 1000 });
  await expect(aside(page)).toBeVisible();
  await page.setViewportSize({ width: 1600, height: 1000 });
  await expect(aside(page), "it is not set aside again: only a new pane asks for that").toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __moved: string[] }).__moved)).toEqual([]);
});

test("a click on the row of a panel that stepped aside brings it back at once", async ({ page }) => {
  await threePanes(page, [1600, 1000]);
  await expect(aside(page)).toBeHidden();
  await heading(page, "research").click();
  await expect(aside(page)).toBeVisible();
  await expect(aside(page).locator(".source-item").first()).toBeVisible();
  const seen = await measure(page);
  expect(Math.min(...seen.panes)).toBeGreaterThanOrEqual(108);
  await expect(page.getByRole("tooltip").filter({ hasText: "steps aside" })).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { __moved: string[] }).__moved)).toEqual([]);
});

test("Research set aside comes back when one of the three panes closes, also past Bibliography", async ({ page }) => {
  await threePanes(page, [1600, 1000]);
  await expect(aside(page)).toBeHidden();
  await row(page, "Bibliography").click();
  await expect(page.locator(".bibliography-page")).toBeVisible();
  await page.getByRole("textbox", { name: "Search project" }).focus();
  await heading(page, "manuscript").click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(aside(page)).toBeHidden();
  await page.locator(".split-pane").last().getByRole("button", { name: /^Close/ }).first().click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(aside(page)).toBeVisible();
});

test("Research set aside stays so past Comments and the Projects page, and only its own row says why", async ({ page }) => {
  await threePanes(page, [1600, 1000]);
  await expect(aside(page)).toBeHidden();
  await goToComments(page);
  await expect(page.locator("article.feature-item").first()).toBeVisible();
  await expect(heading(page, "comments")).toHaveClass(/selected/);
  await page.mouse.move(900, 900);
  await heading(page, "comments").hover();
  await page.waitForTimeout(700);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name: "Scroll trial", exact: true }).click();
  await row(page, "Section 1").click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(aside(page)).toBeHidden();
  expect(Math.min(...(await measure(page)).panes)).toBeGreaterThanOrEqual(416);
});

test("a PDF selection that runs on into Research is no quote; one that only touches its start is", async ({ page }) => {
  await threePanes(page, [2560, 1000]);
  await expect(aside(page)).toBeVisible();
  const words = page.locator(".textLayer span").filter({ hasText: "A page of the atlas" });
  await expect(words).toHaveCount(1, { timeout: 20_000 });
  const capture = page.locator(".pdf-viewer").getByRole("button", { name: "Capture quote" });
  const select = (end: string) => words.evaluate((from, to) => getSelection()!.setBaseAndExtent(from.firstChild!, 0, document.querySelector(to)!.firstChild!, 0), end);
  await select(".research-aside .research-help");
  await page.waitForTimeout(200);
  await expect(capture).toBeDisabled();
  await select(".research-aside .panel-title");
  await expect(capture).toBeEnabled();
  await capture.click();
  await expect(page.getByLabel("Quotation")).toHaveValue("A page of the atlas");
});

test("Research's heading is lit again once History beside it is closed", async ({ page }) => {
  await start(page, { size: [2000, 900] });
  await open(page, "research");
  await open(page, "history");
  await close(page, "history");
  await expect(heading(page, "research")).toHaveClass(/selected/);
  await expect(heading(page, "history")).not.toHaveClass(/selected/);
});

test("Escape gives equal thirds back exactly", async ({ page }) => {
  await threePanes(page, [1600, 1000]);
  await expect(aside(page)).toBeHidden();
  await page.setViewportSize({ width: 1652, height: 1000 }); // one px short of 420 each beside Research
  const thirds = await measure(page);
  const to = await grab(page, "Resize split view, left divider");
  await to(80);
  await page.keyboard.press("Escape");
  await page.mouse.up();
  expect((await measure(page)).panes).toEqual(thirds.panes);
  await page.setViewportSize({ width: 1653, height: 1000 });
  await expect(aside(page), "thirds as exact as they were").toBeVisible();
});

test("a panel set aside waits for a divider's release", async ({ page }) => {
  await threePanes(page, [1600, 1000]);
  let to = await grab(page, "Resize split view, left divider");
  await to(-50);
  await page.mouse.up();
  await page.setViewportSize({ width: 1700, height: 1000 }); // room for thirds beside Research, not for these three
  await expect(aside(page)).toBeHidden();
  const before = await measure(page);
  to = await grab(page, "Resize split view, left divider");
  await to(50);
  await page.waitForTimeout(100);
  await expect(aside(page), "not while it is held").toBeHidden();
  await page.keyboard.press("Escape");
  await page.mouse.up();
  await expect(aside(page)).toBeHidden();
  expect((await measure(page)).panes).toEqual(before.panes);
  to = await grab(page, "Resize split view, left divider");
  await to(50);
  await page.mouse.up();
  await expect(aside(page), "let go, it fits").toBeVisible();
});

test("a sidebar brought back by hand counts when a third pane asks for room", async ({ page }) => {
  await threePanes(page, [1702, 1000]);
  // One writer and the PDF, half and half.
  await page.locator(".split-pane").last().getByRole("button", { name: /^Close/ }).first().click();
  await page.locator(".split-pane").last().getByRole("button", { name: /^Close/ }).first().click();
  await expect(page.locator(".split-pane-header")).toHaveCount(0);
  await aside(page).getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Pin sidebar" }).click();
  await page.mouse.move(900, 600);
  let seen = await measure(page);
  expect(seen.tucked).toBe(false);
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(3);
  seen = await measure(page);
  expect(seen.tucked, "the sidebar stays where the writer put it").toBe(false);
  expect(Math.min(...seen.panes)).toBeGreaterThanOrEqual(416);
});

test("Enter on Open beside leaves the focus on the new pane when Research steps aside for it", async ({ page }) => {
  await threePanes(page, [1600, 1000], async (openBeside) => {
    await openBeside.focus();
    await page.keyboard.press("Enter");
  });
  await expect(aside(page)).toBeHidden();
  await expect(page.locator(".split-pane").last().getByRole("button", { name: /^Close/ }).first()).toBeFocused();
});

test("a PDF opened beside leaves a version's pages", async ({ page }) => {
  await threePanes(page, [2560, 1000], async (openBeside) => {
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    await page.getByLabel("Snapshot name").fill("Keep this");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await open(page, "history");
    await page.locator(".versions").getByRole("button", { name: /Keep this/ }).click();
    await expect(page.locator(".version-pages")).toBeVisible();
    await openBeside.click();
  });
  await expect(page.locator(".version-pages")).toHaveCount(0);
});

test("Research still waits when History opens beside Read, and comes back with a section", async ({ page }) => {
  await start(page);
  await open(page, "research");
  await page.locator(".sidebar .group-title").filter({ hasText: /^Read manuscript$/ }).click();
  await expect(page.locator(".manuscript-read")).toBeVisible();
  await expect(aside(page)).toHaveCount(0);
  await open(page, "history");
  await expect(page.locator(".manuscript-read")).toBeVisible();
  await expect(aside(page)).toHaveCount(0);
  await showTuckedSidebar(page);
  await row(page, "Section 1").click();
  await expect(aside(page)).toBeVisible();
});

// ---------------------------------------------------------------- nothing written is lost

for (const caret of ["in the main editor", "in the library"] as const)
  test(`a restored version keeps its own fragment while the library stays open: the fragment was ${caret}`, async ({ page }) => {
    await start(page);
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    await page.getByLabel("Snapshot name").fill("Keep this");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await open(page, "fragments");
    await library(page).locator(".fragment-title").first().click();
    const words = library(page).locator(".fragment-text");
    await words.click();
    await words.fill("Newer words.");
    if (caret === "in the main editor") {
      await library(page).getByRole("button", { name: "Open in editor" }).click();
      await expect(editor(page)).toContainText("Newer words");
    }
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
    await heading(page, "history").click();
    await page.locator(".versions").getByRole("button", { name: /Keep this/ }).click();
    await page.locator(".version-pages").getByRole("button", { name: "Restore this version" }).click();
    await expect(page.locator(".version-pages")).toHaveCount(0);
    await expect(library(page)).toBeVisible();
    await expect(words).toHaveText("Kept words.");
    await page.waitForTimeout(600);
    await expect(page.locator(".save-status")).toHaveText("Saved", { timeout: 10_000 });
    const stored = () => page.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!)!).entries.find((e: { kind: string }) => e.kind === "fragment").text);
    expect(await stored()).toBe("Kept words.");
    await page.reload();
    await expect(editor(page)).toBeVisible();
    expect(await stored()).toBe("Kept words.");
  });

test("a quotation half written stays when the window grows wide enough for the citation card", async ({ page }) => {
  await start(page, { size: [1200, 900], floating: true });
  await open(page, "research");
  await aside(page).getByRole("button", { name: "Capture quote" }).click();
  const quote = page.getByLabel("Quotation");
  await quote.fill("The tide went out twice.");
  await page.setViewportSize({ width: 1600, height: 900 });
  expect((await measure(page)).card).toBeNull();
  await expect(quote).toHaveValue("The tide went out twice.");
  await page.getByRole("dialog", { name: "Capture quote" }).getByRole("button", { name: "Cancel" }).click();
  await expect(aside(page)).toBeVisible();
  // Its own X, and its heading, still lead to the card.
  await close(page, "research");
  await showTuckedSidebar(page);
  await heading(page, "research").click();
  await expect(page.locator(".citation-card")).toBeVisible();
});

for (const card of [false, true])
  test(`words typed in one project's ${card ? "citation card" : "Research panel"} are not there in another`, async ({ page }) => {
    await start(page, { size: [1600, 900], floating: card });
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill("Another");
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(editor(page)).toBeVisible();
    const box = page.getByLabel(/^DOI, ISBN,? or web address/).first();
    const project = (name: string) => page.getByRole("navigation", { name: "Open projects" }).getByRole("button", { name, exact: true }).click();
    await showTuckedSidebar(page);
    await heading(page, "research").click();
    await expect(box).toBeVisible();
    await project("Scroll trial");
    await expect(editor(page)).toContainText("The attached words");
    await showTuckedSidebar(page);
    await heading(page, "research").click();
    await box.fill("10.1000/for-this-one");
    await project("Another");
    await expect(editor(page)).not.toContainText("The attached words");
    await expect(box).toBeVisible();
    await expect(box).toHaveValue("");
  });

// ---------------------------------------------------------------- scroll bars that take room

test("with scroll bars that take room the page keeps one size at every height", async ({ playwright, browserName, baseURL }) => {
  // Playwright hides Chromium's scroll bars unless told not to.
  const browser = await playwright[browserName].launch({ ignoreDefaultArgs: ["--hide-scrollbars"] });
  const page = await browser.newPage({ baseURL });
  await start(page, { bar: true, size: [1400, 1100] });
  await open(page, "research");
  // The heights where the one page only just fits: a bar that shrinks it would not be needed for the smaller page.
  for (const width of [1400, 1440])
    for (let height = 1000; height <= 1240; height += 8) {
      await page.setViewportSize({ width, height });
      const seen = await measure(page);
      expect(seen.rest, `${width} x ${height}: comes to rest`).toBe(true);
    }
  for (const width of [1240, 1300, 1400, 1440, 1600]) {
    await page.setViewportSize({ width, height: 900 });
    const seen = await measure(page);
    expect(seen.rest, `${width}: comes to rest`).toBe(true);
    expect(seen.bar, "the bar takes room here").toBe(15);
    expect(seen.paper.right, `${width}: clear of the bar`).toBeLessThanOrEqual(seen.scroller.right - 15);
    expectCentres(seen, `${width} with a bar`);
  }
  await browser.close();
});

// ---------------------------------------------------------------- pictures

for (const scheme of ["light", "dark"] as const)
  for (const [width, height] of [[1440, 900], [2560, 1440]] as const)
    test(`pictures: ${width}, ${scheme}`, async ({ page }, info) => {
      await page.emulateMedia({ colorScheme: scheme });
      await start(page, { size: [width, height] });
      for (const id of ["research", "fragments", "history"] as const) {
        await open(page, id);
        if (id === "history") await close(page, "fragments");
        for (const on of [false, true]) {
          await setComments(page, on);
          await page.mouse.move(width / 2, height - 5);
          await measure(page);
          await page.screenshot({ path: info.outputPath(`${id}-${width}-${scheme}${on ? "-comments" : ""}.png`) });
        }
        await setComments(page, false);
      }
    });
