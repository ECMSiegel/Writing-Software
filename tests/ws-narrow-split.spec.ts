import { expect, test, type Locator, type Page } from "@playwright/test";
import { textPdf } from "../src/research/pdf/testPdfs";
import { editorCaughtUp } from "./editor-sync";
import { closeSettings, openSettings, showTuckedSidebar } from "./helpers/settings";

// WS-19 (0.7.0, review S2, W20): a writing pane narrower than the page at its 25% floor scrolls sideways, so both
// edges of the text, the last table column, the footnotes and the caret stay reachable; when the page fits again the
// sideways scroll goes back to 0. Nothing saved changes, no divider moves, the text is never drawn smaller.
// Each case logs, for every writing pane, the drawn scale (.editor-paper width / 816), the pane's room and whether the
// sheet is clipped. Rects inside the zoomed paper are put in drawn pixels the way src/components/floating.ts does
// (WebKit reports them unzoomed).

const LETTER = 816;
const PARAGRAPH =
  "This long paragraph runs on across the page so that every line reaches the right margin of the sheet, and the words at the end of each line sit far to the right of a narrow pane.";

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

// The left pane's editor is "Writing editor", the others "Writing editor, right pane" and so on.
const editorIn = (pane: Locator) => pane.getByRole("textbox", { name: /^Writing editor/ });
const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title + "$") });

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function openResearch(page: Page, heading: "Research" | "Fragments" = "Research") {
  // WS-26: the tuck lands a frame after a resize, so the shared helper waits two frames before it looks.
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: new RegExp("^" + heading + "$") }).click();
  const aside = page.locator(heading === "Research" ? ".research-aside:not(.fragment-aside)" : ".fragment-aside");
  await expect(aside).toBeVisible();
  // MAC-1: the panel's opening is over (its motion, and the panes and pages fitted beside it) before anything is
  // read: read sooner, a pane's sheet has not reached its new size and a sideways scroll has nothing to scroll.
  await expect.poll(() => aside.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)).toBe(0);
  await frames(page, 2);
}

/** Fills the open section: a long paragraph, a four-column table, and a footnote at the paragraph's end. */
async function fill(page: Page, name: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor", exact: true }).first();
  await editor.click();
  await page.keyboard.insertText(`${name}: ${PARAGRAPH}`);
  await editor.evaluate((el: any, label: string) => {
    const cells = (tag: string, words: string[]) => words.map((w) => `<${tag}><p>${w}</p></${tag}>`).join("");
    el.editor
      .chain()
      .focus("end")
      .insertContent(
        `<table><tr>${cells("th", ["Alpha", "Beta", "Gamma", `Last ${label}`])}</tr><tr>${cells("td", ["one", "two", "three", "fourcol"])}</tr></table><p>After the table.</p>`,
      )
      .run();
  }, name);
  // The footnote: through the Research panel's Notes tab, at the end of the first paragraph.
  await editor.evaluate((el: any) => {
    const doc = el.editor.state.doc;
    el.editor.chain().focus().setTextSelection(doc.firstChild.nodeSize - 1).run();
  });
  await openResearch(page);
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
  await page.getByLabel("Footnote text", { exact: true }).last().fill(`A footnote for ${name} whose final word is endword`);
  await page.locator(".research-tabs").getByRole("button", { name: "Sources", exact: true }).click(); // Research reopens on the tab it was closed on
  await page.getByRole("button", { name: "Close research", exact: true }).click();
  await expect(editor.locator("[data-footnote-id]:not(.cite-inline)")).toHaveCount(1);
}

/** A project with two filled sections, Opening and Two, built at 1440 x 900 (one pane), then the window set to `size`. */
async function twoSections(page: Page, title: string) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".editor-paper").first()).toBeVisible();
  await fill(page, "Opening");
  await addSection(page, "Two");
  await fill(page, "Two");
  await expect(page.locator(".save-status")).toHaveText("Saved");
}

type PaneLook = {
  scale: number;
  room: number;
  clipped: boolean;
  flagged: boolean;
  scrollLeft: number;
  canScroll: boolean;
};

/** Per writing pane: drawn scale, room (the scroller's width), clipped (sheet past the scroller), data-clipped. */
async function look(page: Page, label: string): Promise<PaneLook[]> {
  await frames(page, 2);
  const panes = await page.evaluate((letter) =>
    [...document.querySelectorAll<HTMLElement>(".writer-scroll")]
      .filter((s) => s.querySelector(".editor-paper"))
      .map((scroller) => {
        const paper = scroller.querySelector<HTMLElement>(".editor-paper")!.getBoundingClientRect();
        const box = scroller.getBoundingClientRect();
        return {
          scale: Math.round((paper.width / letter) * 1000) / 1000,
          room: Math.round(box.width * 10) / 10,
          clipped: paper.right > box.right + 0.5,
          flagged: !!scroller.querySelector(".is-paged[data-clipped]"),
          scrollLeft: scroller.scrollLeft,
          canScroll: scroller.scrollWidth > scroller.clientWidth,
        };
      }),
  LETTER);
  console.log(`${label}: ${JSON.stringify(panes)}`);
  return panes;
}

/**
 * In drawn pixels, relative to the pane's scroller: the paper's edges, the table's last column, the footnote's last
 * word, a paragraph line's right end (as a point inside the text) and the caret.
 */
async function edges(scroller: Locator) {
  return scroller.evaluate((s: HTMLElement) => {
    const probe = document.createElement("div");
    probe.style.cssText = "position:absolute;visibility:hidden;width:100px;height:1px;zoom:0.5";
    document.body.appendChild(probe);
    const unzoomed = probe.getBoundingClientRect().width > 75;
    probe.remove();
    const zoomOf = (el: Element | null) => {
      let z = 1;
      for (let n = el; n; n = n.parentElement) z *= parseFloat(getComputedStyle(n).zoom) || 1;
      return z;
    };
    const drawn = (r: DOMRect, el: Element | null) => {
      const k = unzoomed ? zoomOf(el) : 1;
      return { left: r.left * k, right: r.right * k, top: r.top * k, bottom: r.bottom * k };
    };
    const box = s.getBoundingClientRect();
    const paperEl = s.querySelector(".editor-paper")!;
    const paper = paperEl.getBoundingClientRect();
    const cell = s.querySelector(".ProseMirror table tr:first-child > :last-child");
    const note = [...s.querySelectorAll(".page-footnotes, .footnote-area")].find((n) => /endword/.test(n.textContent ?? ""));
    const noteWord = (() => {
      if (!note) return null;
      const walker = document.createTreeWalker(note, NodeFilter.SHOW_TEXT);
      for (let t = walker.nextNode() as Text | null; t; t = walker.nextNode() as Text | null) {
        const at = t.data.indexOf("endword");
        if (at < 0) continue;
        const range = document.createRange();
        range.setStart(t, at);
        range.setEnd(t, at + 7);
        return drawn(range.getBoundingClientRect(), t.parentElement);
      }
      return null;
    })();
    // The first paragraph's first line: its last character on that line.
    const para = s.querySelector(".ProseMirror > p");
    const lineEnd = (() => {
      const text = para?.firstChild as Text | null;
      if (!text) return null;
      const first = document.createRange();
      first.setStart(text, 0);
      first.setEnd(text, 1);
      const top = first.getBoundingClientRect().top;
      let end = 1;
      for (let i = 1; i < text.data.length; i++) {
        const r = document.createRange();
        r.setStart(text, i);
        r.setEnd(text, i + 1);
        if (Math.abs(r.getBoundingClientRect().top - top) > 2) break;
        end = i;
      }
      const r = document.createRange();
      r.setStart(text, end - 1);
      r.setEnd(text, end);
      const d = drawn(r.getBoundingClientRect(), para);
      return { x: (d.left + d.right) / 2, y: (d.top + d.bottom) / 2 };
    })();
    const sel = getSelection();
    const caret = sel && sel.rangeCount && s.contains(sel.anchorNode) ? drawn(sel.getRangeAt(0).getBoundingClientRect(), sel.anchorNode!.parentElement) : null;
    return {
      box: { left: box.left, right: box.right, top: box.top, bottom: box.bottom },
      paper: drawn(paper, paperEl.parentElement),
      cell: cell ? drawn(cell.getBoundingClientRect(), cell.parentElement) : null,
      noteWord,
      lineEnd,
      caret,
    };
  });
}

type Box = { left: number; right: number; top?: number; bottom?: number };
const inside = (r: Box | null, box: Box, what: string) => {
  expect(r, `${what}: found`).not.toBeNull();
  expect(r!.left, `${what}: left inside the pane`).toBeGreaterThanOrEqual(box.left - 0.5);
  expect(r!.right, `${what}: right inside the pane`).toBeLessThanOrEqual(box.right + 0.5);
};

/** (a), (b) and (c) for one writing pane (its index among the writing panes). */
async function reachable(page: Page, index: number, label: string, hasExtras = true) {
  const scroller = page.locator(".writer-scroll").filter({ has: page.locator(".editor-paper") }).nth(index);
  const editor = editorIn(scroller);
  // A pane whose sheet, at scrollLeft 0, reaches past the pane must scroll sideways. A pane flagged data-clipped whose
  // sheet still fits (the flag also counts the sheet's right padding) has nothing to scroll: seen at 0.4 of 850.
  const spills = await scroller.evaluate((s) => {
    s.scrollLeft = 0;
    return s.querySelector(".editor-paper")!.getBoundingClientRect().right > s.getBoundingClientRect().right + 0.5;
  });
  // (a) the sheet's right edge, the table's last column and the footnote's last word can be brought into view.
  await scroller.evaluate((s) => (s.scrollLeft = s.scrollWidth));
  await frames(page, 2);
  let at = await edges(scroller);
  console.log(`${label} scrolled to its end: ${JSON.stringify(at)}`);
  if (spills) expect.soft(await scroller.evaluate((s) => s.scrollWidth > s.clientWidth), `${label} (a) the pane scrolls sideways`).toBe(true);
  expect.soft(at.paper.right, `${label} (a) the sheet's right edge is inside the pane`).toBeLessThanOrEqual(at.box.right + 0.5);
  // The section "Three" (three-pane case) has only a paragraph: no table or footnote to check there.
  if (hasExtras) {
    expect.soft(at.cell && at.cell.right, `${label} (a) the table's last column is inside the pane`).toBeLessThanOrEqual(at.box.right + 0.5);
    expect.soft(at.noteWord && at.noteWord.right, `${label} (a) the footnote's last word is inside the pane`).toBeLessThanOrEqual(at.box.right + 0.5);
  }
  // (b) a click at the right end of a paragraph line, then "Q": the caret stays inside the pane, "Q" is in the text.
  expect(at.lineEnd, `${label} (b) the line's end found`).not.toBeNull();
  const point = at.lineEnd!;
  const reach = point.x >= at.box.left && point.x <= at.box.right;
  expect(reach, `${label} (b) the right end of the line is inside this pane (x ${point.x}, pane ${at.box.left} to ${at.box.right})`).toBe(true);
  if (reach) {
    await page.mouse.click(point.x, point.y);
    await editorCaughtUp(editor);
    await page.keyboard.type("Q");
    await frames(page, 2);
    at = await edges(scroller);
    inside(at.caret, at.box, `${label} (b) caret after typing`);
    await expect(editor).toContainText("Q");
    // Step 4: back at scrollLeft 0, typing brings the caret back into view sideways (ProseMirror's own scrolling).
    await scroller.evaluate((s) => (s.scrollLeft = 0));
    await frames(page, 2);
    await page.keyboard.type("R");
    await frames(page, 2);
    at = await edges(scroller);
    inside(at.caret, at.box, `${label} (step 4) caret after typing from scrollLeft 0`);
  }
  // (c) back at scrollLeft 0 the sheet's left edge is inside.
  await scroller.evaluate((s) => (s.scrollLeft = 0));
  await frames(page, 2);
  at = await edges(scroller);
  expect(at.paper.left, `${label} (c) the sheet's left edge is inside the pane`).toBeGreaterThanOrEqual(at.box.left - 0.5);
}

test("850 x 600, two even writers and Research: each pane's page edges, table, footnote and caret are reachable", async ({ page }) => {
  test.setTimeout(120_000);
  await twoWritersAt850(page, "Narrow even");
  const sidebar = await page.locator(".sidebar-shell").getAttribute("class");
  console.log(`even 850: sidebar-shell class "${sidebar}"`);
  const seen = await look(page, "even 850 x 600");
  expect(seen).toHaveLength(2);
  await panesUsable(page, "even 850");
  await closeByTab(page, "even 850");
  for (let i = 0; i < 2; i++) await reachable(page, i, `even 850 pane ${i}`);
});

/** The saved split, sidebar and panel choices (R6: narrowing and widening the window changes none of them). */
async function savedChoices(page: Page) {
  return page.evaluate(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter((k) => /split|sidebar|aside|workspace|ratio/i.test(k))
        .sort()
        .map((k) => [k, localStorage.getItem(k)]),
    ),
  );
}

/** Every writing pane's title row: at least 112 px wide (W25), its Close button reachable by pointer and focusable. */
async function panesUsable(page: Page, label: string) {
  const panes = await page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".split-pane")].map((pane) => {
      const r = pane.getBoundingClientRect();
      const close = pane.querySelector<HTMLButtonElement>(".split-pane-header button[aria-label^='Close']");
      const c = close?.getBoundingClientRect();
      const hit = c ? document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2) : null;
      return {
        width: Math.round(r.width * 10) / 10,
        close: !!close,
        closeHit: !!close && !!hit && close.contains(hit),
        closeInPane: !!c && c.right <= r.right + 0.5 && c.left >= r.left - 0.5,
        tabbable: !!close && close.tabIndex >= 0 && !close.disabled,
      };
    }),
  );
  console.log(`${label} panes: ${JSON.stringify(panes)}`);
  for (const [i, p] of panes.entries()) {
    expect(p.width, `${label} pane ${i} is at least 112 px (W25)`).toBeGreaterThanOrEqual(111.5);
    expect(p.close && p.closeHit && p.closeInPane && p.tabbable, `${label} pane ${i} Close is reachable`).toBe(true);
  }
  await activeTitle(page, label);
}

/** The focused pane's title is bold in the text colour; every other pane's is regular and not that colour (WS-6). */
async function activeTitle(page: Page, label: string) {
  const titles = await page.evaluate(() => {
    const probe = document.createElement("span");
    probe.style.color = "var(--text)";
    document.body.appendChild(probe);
    const text = getComputedStyle(probe).color;
    probe.remove();
    return {
      text,
      panes: [...document.querySelectorAll<HTMLElement>(".split-pane")].map((pane) => {
        const title = pane.querySelector<HTMLElement>(".split-pane-title")!;
        const cs = getComputedStyle(title);
        return { focused: pane.hasAttribute("data-focused"), weight: Number(cs.fontWeight), colour: cs.color };
      }),
    };
  });
  console.log(`${label} titles: ${JSON.stringify(titles)}`);
  const focused = titles.panes.filter((p) => p.focused);
  expect(focused, `${label}: exactly one focused pane`).toHaveLength(1);
  expect(focused[0].weight, `${label}: the focused title is bold`).toBeGreaterThanOrEqual(600);
  expect(focused[0].colour, `${label}: the focused title is in the text colour`).toBe(titles.text);
  for (const [i, p] of titles.panes.entries()) {
    if (p.focused) continue;
    expect(p.weight, `${label} pane ${i}: an unfocused title is not bold`).toBeLessThan(600);
    expect(p.colour, `${label} pane ${i}: an unfocused title is not in the text colour`).not.toBe(titles.text);
  }
}

/**
 * Tab reaches every pane's Close button and gives it focus. The editors take Tab inside tables and lists, so each
 * press starts on the control just before that Close in the page's own Tab order (the one a real Tab would leave).
 */
async function closeByTab(page: Page, label: string) {
  // WebKit (Safari and the Mac web view) leaves buttons out of the Tab order unless "full keyboard access" is on, so a
  // real Tab never lands on Close there: the Chromium run asserts it, and here the button's tabIndex (panesUsable) stands.
  if (page.context().browser()?.browserType().name() === "webkit") {
    console.log(`${label}: WebKit does not Tab to buttons by default; Close is checked by tabIndex in panesUsable only`);
    return;
  }
  const closes = await page.locator(".split-pane-header button[aria-label^='Close']").count();
  const reached: string[] = [];
  for (let i = 0; i < closes; i++) {
    const before = await page.evaluate((n) => {
      const sel = 'a[href], button:not([disabled]), input:not([disabled]), select, textarea, [tabindex]:not([tabindex="-1"]), [contenteditable="true"]';
      const tabbable = [...document.querySelectorAll<HTMLElement>(sel)].filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0);
      const close = [...document.querySelectorAll<HTMLElement>(".split-pane-header button[aria-label^='Close']")][n];
      const at = tabbable.indexOf(close);
      const prev = at > 0 ? tabbable[at - 1] : null;
      prev?.focus();
      return prev ? `${prev.tagName.toLowerCase()} ${prev.getAttribute("aria-label") ?? prev.className}`.slice(0, 80) : null;
    }, i);
    expect(before, `${label}: a control comes before Close ${i}`).not.toBeNull();
    await page.keyboard.press("Tab");
    const name = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      return el && el.matches(".split-pane-header button[aria-label^='Close']") ? el.getAttribute("aria-label") : null;
    });
    console.log(`${label}: from "${before}" Tab gives focus to ${JSON.stringify(name)}`);
    if (name) reached.push(name);
  }
  expect(reached.length, `${label}: Tab gives every pane's Close focus`).toBe(closes);
  expect(new Set(reached).size, `${label}: each Close is a different button`).toBe(closes);
}

/** data-clipped changes over `n` quiet frames (no flapping). */
async function quietChanges(page: Page, n: number) {
  return page.evaluate(
    (count) =>
      new Promise<number>((resolve) => {
        let changes = 0;
        const observer = new MutationObserver((list) => (changes += list.length));
        document.querySelectorAll(".editor-viewport").forEach((v) => observer.observe(v, { attributes: true, attributeFilter: ["data-clipped"] }));
        let left = count;
        const step = () => {
          if (--left <= 0) {
            observer.disconnect();
            resolve(changes);
          } else requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
      }),
    n,
  );
}

/**
 * Two even writers opened at 1440 x 900 (two writers do not tuck), then the window set to 850 x 600 and Research
 * opened. Opening them at 850 itself, through the tucked overlay sidebar (the card's literal setup), left the overlay's
 * row "not stable" for a whole test three times in four runs (WS-19 notes), so every case splits before narrowing.
 */
async function twoWritersAt850(page: Page, title: string, panel: "Research" | "Fragments" = "Research") {
  await twoSections(page, title);
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.setViewportSize({ width: 850, height: 600 });
  await openResearch(page, panel);
}

test("850 x 600, divider at each extreme (0.25 and 0.75): both panes stay reachable", async ({ page }) => {
  test.setTimeout(150_000);
  await twoWritersAt850(page, "Narrow extremes");
  const divider = page.getByRole("separator", { name: "Resize split view" });
  for (const [key, want] of [["ArrowLeft", "25"], ["ArrowRight", "75"]] as const) {
    await divider.focus();
    for (let i = 0; i < 30 && (await divider.getAttribute("aria-valuenow")) !== want; i++) await page.keyboard.press(key);
    await expect(divider).toHaveAttribute("aria-valuenow", want);
    const seen = await look(page, `extreme ${want}`);
    await panesUsable(page, `extreme ${want}`);
    for (let i = 0; i < seen.length; i++) await reachable(page, i, `extreme ${want} pane ${i}`);
  }
});

test("a PDF replacing a pane (opened full at 1702 x 1000), then 850 x 600: both writers stay and are reachable", async ({ page }) => {
  test.setTimeout(180_000);
  await twoSections(page, "Narrow PDF");
  await page.setViewportSize({ width: 1702, height: 1000 });
  await openResearch(page);
  for (const name of ["Atlas of Tides", "Book of Rivers"]) {
    await page.getByRole("button", { name: "Enter manually" }).click();
    await page.getByLabel("Title", { exact: true }).fill(name);
    await page.getByLabel("Authors", { exact: true }).fill("Ana Brook");
    await page.getByLabel("Year", { exact: true }).fill("2019");
    const source = page.locator(".source-item").filter({ hasText: name });
    await source.locator('.source-pdf-field input[type="file"]').setInputFiles({
      name: name.toLowerCase().replace(/\W+/g, "-") + ".pdf",
      mimeType: "application/pdf",
      buffer: Buffer.from(await textPdf([["A page of " + name]])),
    });
    await expect(source.locator(".source-pdf-field")).toContainText(".pdf");
  }
  await page.getByRole("button", { name: "Close research" }).click();
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const openPdf = async (name: string) => {
    await openResearch(page);
    const source = page.locator(".source-item").filter({ hasText: name });
    const toggle = source.locator("button.source-toggle");
    if ((await toggle.getAttribute("aria-expanded")) !== "true") await toggle.click();
    await source.locator("details.source-more").evaluate((el) => ((el as HTMLDetailsElement).open = true));
    await source.getByRole("button", { name: "Open beside" }).click();
  };
  await openPdf("Atlas of Tides");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await openPdf("Book of Rivers");
  await expect(page.locator('[role="region"][aria-label="PDF: book-of-rivers.pdf"]')).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await page.setViewportSize({ width: 850, height: 600 });
  await expect(page.locator(".split-pane")).toHaveCount(3);
  const seen = await look(page, "PDF replaced, 850");
  expect(seen, "both writers stay").toHaveLength(2);
  await panesUsable(page, "PDF replaced, 850");
  for (let i = 0; i < seen.length; i++) await reachable(page, i, `PDF replaced 850 writer ${i}`);
});

test("three writing panes (opened at 1702 x 1000, shares 0.2 / 0.4 / 0.4), then Research and 850 x 600: every pane is reachable", async ({ page }) => {
  test.setTimeout(180_000);
  await twoSections(page, "Narrow three");
  await addSection(page, "Three");
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).first().click();
  await page.keyboard.insertText(`Three: ${PARAGRAPH}`);
  await page.setViewportSize({ width: 1702, height: 1000 });
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await row(page, "Three").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(3);
  const first = page.getByRole("separator", { name: /^Resize split view, .* divider$/ }).first();
  await first.focus();
  for (let i = 0; i < 20 && (await first.getAttribute("aria-valuenow")) !== "20"; i++) await page.keyboard.press("ArrowLeft");
  await expect(first).toHaveAttribute("aria-valuenow", "20");
  const second = page.getByRole("separator", { name: /^Resize split view, .* divider$/ }).nth(1);
  await second.focus();
  for (let i = 0; i < 60 && Math.abs(Number(await second.getAttribute("aria-valuenow")) - 60) > 1; i++)
    await page.keyboard.press(Number(await second.getAttribute("aria-valuenow")) > 60 ? "ArrowLeft" : "ArrowRight");
  console.log(`three writers: dividers at ${await first.getAttribute("aria-valuenow")} and ${await second.getAttribute("aria-valuenow")}`);
  const sharesAt = () =>
    page.locator(".split-pane").evaluateAll((all) => all.map((el) => Math.round(parseFloat((el as HTMLElement).style.getPropertyValue("--pane-share") || "0") * 100) / 100));
  const before = await sharesAt();
  console.log(`three writers shares at 1702: ${JSON.stringify(before)}`);
  // The first two panes carry their saved share (0.2 and about 0.4); the right pane takes the rest (about 0.4).
  expect(before[0]).toBeCloseTo(0.2, 2);
  expect(Math.abs(before[1] - 0.4)).toBeLessThanOrEqual(0.02);
  await openResearch(page);
  await page.setViewportSize({ width: 850, height: 600 });
  await expect(page.locator(".split-pane")).toHaveCount(3);
  const seen = await look(page, "three writers 0.2/0.4/0.4, 850");
  expect(seen).toHaveLength(3);
  expect(await sharesAt(), "narrowing rewrites no share").toEqual(before);
  await panesUsable(page, "three writers 0.2/0.4/0.4, 850");
  await closeByTab(page, "three writers 850");
  for (let i = 0; i < seen.length; i++) await reachable(page, i, `three writers 850 pane ${i}`, i < 2);
});

// Step 1a / R6: saved panel widths 390, 577 and 720; narrowing to 850 and back to 2560 crosses every threshold both
// ways, flaps nothing, keeps every pane usable, and changes no saved choice; back at 2560 nothing scrolls sideways.
for (const panel of [390, 577, 720]) {
  test(`return journey with the panel saved at ${panel} px: 2560 to 850 and back, two writers then three`, async ({ page }) => {
    test.setTimeout(240_000);
    await page.addInitScript((w) => localStorage.setItem("personal-word.asidePanelWidth", String(w)), panel);
    await twoSections(page, `Narrow return ${panel}`);
    await page.setViewportSize({ width: 2560, height: 1415 });
    await row(page, "Opening").click();
    await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await openResearch(page);
    for (const count of [2, 3]) {
      if (count === 3) {
        await addSection(page, "Three");
        await row(page, "Opening").click();
        await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
        await row(page, "Three").click({ modifiers: ["ControlOrMeta"] });
        await expect(page.locator(".split-pane")).toHaveCount(3);
        const first = page.getByRole("separator", { name: /^Resize split view, .* divider$/ }).first();
        await first.focus();
        for (let i = 0; i < 20 && (await first.getAttribute("aria-valuenow")) !== "20"; i++) await page.keyboard.press("ArrowLeft");
        await expect(first).toHaveAttribute("aria-valuenow", "20");
        await openResearch(page);
      }
      const wide = await look(page, `${panel} ${count} panes 2560 before`);
      const saved = await savedChoices(page);
      for (const width of [1702, 1440, 1240, 1000, 900, 850, 900, 1000, 1240, 1440, 1702, 2560]) {
        await page.setViewportSize({ width, height: width >= 2560 ? 1415 : 600 });
        // Let the fit settle (the panel and the panes take a few frames), then nothing may change for 10 frames.
        await frames(page, 6);
        expect(await quietChanges(page, 10), `${panel} ${count} panes at ${width}: no flapping over 10 quiet frames`).toBe(0);
        await panesUsable(page, `${panel} ${count} panes ${width}`);
        if (width === 850) {
          const narrow = await look(page, `${panel} ${count} panes 850`);
          for (let i = 0; i < narrow.length; i++) {
            if (narrow[i].clipped) expect(narrow[i].flagged && narrow[i].canScroll, `${panel} 850 pane ${i} scrolls sideways`).toBe(true);
          }
          // Scroll each clipped pane sideways, so the way back must reset it.
          await page.evaluate(() => document.querySelectorAll<HTMLElement>(".writer-scroll").forEach((s) => (s.scrollLeft = s.scrollWidth)));
        }
      }
      const back = await look(page, `${panel} ${count} panes 2560 after`);
      for (const [i, p] of back.entries()) {
        expect(p.scrollLeft, `${panel} back at 2560 pane ${i}: scrollLeft 0`).toBe(0);
        expect(p.flagged, `${panel} back at 2560 pane ${i}: no data-clipped`).toBe(false);
        expect(p.canScroll, `${panel} back at 2560 pane ${i}: no sideways scroll`).toBe(false);
        expect(p.scale, `${panel} back at 2560 pane ${i}: the wide scale`).toBe(wide[i].scale);
      }
      expect(await savedChoices(page), `${panel} ${count} panes: saved choices unchanged`).toEqual(saved);
    }
  });
}

test("rulers on: while a pane is clipped and scrolled down and sideways, the ruler strip stays at the top of its scroller", async ({ page }) => {
  test.setTimeout(120_000);
  // A7: in a split the sidebar gives way before the panel, so only a panel wider than 390 still leaves a pane too narrow.
  await page.addInitScript(() => localStorage.setItem("personal-word.asidePanelWidth", "430"));
  await page.addInitScript(() => {
    localStorage.setItem("folio.workspace.ruler", "true");
    localStorage.setItem("folio.workspace.side-ruler", "true");
  });
  await twoSections(page, "Narrow rulers");
  // Several pages, so the pane scrolls down as well as sideways.
  await page.getByRole("textbox", { name: "Writing editor", exact: true }).evaluate((el: any, text: string) => {
    el.editor.chain().focus("end").insertContent(Array.from({ length: 30 }, () => `<p>${text}</p>`).join("")).run();
  }, PARAGRAPH);
  // Split at 1440 first, then narrow (see twoWritersAt850: the tucked overlay's row can stay "not stable").
  await row(page, "Opening").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.setViewportSize({ width: 850, height: 600 });
  await openResearch(page);
  const seen = await look(page, "rulers 850");
  expect(seen[0].flagged).toBe(true);
  const scroller = page.locator(".writer-scroll").filter({ has: page.locator(".editor-paper") }).first();
  await scroller.evaluate((s) => {
    s.scrollTop = 150;
    s.scrollLeft = s.scrollWidth;
  });
  await frames(page, 2);
  const ruler = await scroller.evaluate((s) => {
    const strip = s.querySelector(".ruler-strip")!.getBoundingClientRect();
    const side = s.querySelector(".side-ruler");
    return { scrollTop: s.scrollTop, scrollLeft: s.scrollLeft, scroller: s.getBoundingClientRect().top, strip: strip.top, stripHeight: strip.height, side: !!side };
  });
  console.log(`rulers 850 scrolled: ${JSON.stringify(ruler)}`);
  expect(ruler.scrollTop, "the pane scrolled down").toBeGreaterThan(0);
  expect(ruler.scrollLeft, "the pane scrolled sideways").toBeGreaterThan(0);
  expect(ruler.stripHeight, "the ruler strip is drawn").toBeGreaterThan(0);
  expect(Math.abs(ruler.strip - ruler.scroller), "the ruler strip sticks to the scroller's top").toBeLessThanOrEqual(0.5);
  expect(ruler.side, "the side ruler is drawn").toBe(true);
});

// Step 1a: the System and the Futura interface font (Settings > Appearance), both read at 850 x 600.
for (const font of ["System", "Futura"] as const) {
  test(`850 x 600, two even writers and Research, interface font ${font}: rooms, scales, Close by Tab and every edge are reachable`, async ({ page }) => {
    test.setTimeout(150_000);
    await twoWritersAt850(page, `Narrow font ${font}`);
    const dialog = await openSettings(page, "Appearance");
    await dialog.getByLabel("Interface font", { exact: true }).click();
    await page.getByRole("option", { name: font, exact: true }).click();
    await closeSettings(page);
    // A7: the sidebar is tucked here and was shown to reach Settings: put it away again.
    if (await page.locator(".sidebar-shell.is-overlay.is-revealed").count()) await page.keyboard.press("Escape");
    const family = await page.locator(".sidebar-groups .entry-row").first().evaluate((el) => getComputedStyle(el).fontFamily);
    console.log(`${font} 850: sidebar row font-family ${family}`);
    expect(family).toMatch(font === "Futura" ? /^Futura/ : /^-apple-system/);
    const seen = await look(page, `${font} 850 x 600`);
    expect(seen).toHaveLength(2);
    await panesUsable(page, `${font} 850`);
    await closeByTab(page, `${font} 850`);
    for (let i = 0; i < 2; i++) await reachable(page, i, `${font} 850 pane ${i}`);
  });
}

/** Each writing editor's own selection (Tiptap's state, not the page's). */
const carets = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>('[role="textbox"][aria-label^="Writing editor"]')].map((el) => {
      const sel = (el as any).editor.state.selection;
      return { anchor: sel.anchor as number, head: sel.head as number };
    }),
  );

test("850 x 600, a caret in each pane: the sidebar is revealed and dismissed by keyboard and neither caret moves", async ({ page }) => {
  test.setTimeout(120_000);
  await twoWritersAt850(page, "Narrow keyboard");
  // A distinct caret in each pane, set on each editor's own state.
  await page.locator('[role="textbox"][aria-label^="Writing editor"]').evaluateAll((all) =>
    all.forEach((el: any, i) => el.editor.commands.setTextSelection(12 + 9 * i)),
  );
  const before = await carets(page);
  console.log(`keyboard reveal: carets before ${JSON.stringify(before)}`);
  expect(before.map((c) => c.anchor)).toEqual([12, 21]);
  // The pointer rests over the pane area, never over the sidebar: a pointer on the sidebar's strip reveals it by hover,
  // which would make this a pointer test (the earlier runs' "shown" without a keyboard reveal).
  await page.mouse.move(430, 330);
  // The sidebar is tucked beside Research (A7): reveal it by keyboard (Show sidebar) and dismiss it (Escape).
  // A tuck lands a few frames after the resize (WS-26); let it settle first.
  await frames(page, 10);
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await page.getByRole("button", { name: "Show sidebar" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".sidebar")).toBeVisible();
  // Escape is the sidebar's own key and needs focus inside it: the reveal itself moves it there (WS-27).
  const focusInSidebar = () => page.evaluate(() => !!document.activeElement?.closest(".sidebar"));
  await expect.poll(focusInSidebar, { message: "Show sidebar by keyboard moves focus into the sidebar" }).toBe(true);
  console.log(`keyboard reveal: focus is on ${await page.evaluate(() => { const a = document.activeElement as HTMLElement | null; return a ? `${a.tagName} ${a.getAttribute("aria-label") ?? a.className} inside sidebar ${!!a.closest(".sidebar")}` : "nothing"; })}`);
  console.log(`keyboard reveal: shown, carets ${JSON.stringify(await carets(page))}`);
  await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar")).toBeHidden();
  await frames(page, 6);
  expect(await carets(page), "neither editor's own caret moved").toEqual(before);
  await panesUsable(page, "after the keyboard reveal");
});

test("850 x 600 with Research: a keyboard and a pointer resize start from the displayed width and save only the request", async ({ page }) => {
  test.setTimeout(120_000);
  await twoWritersAt850(page, "Narrow panel");
  const aside = page.locator(".research-aside:not(.fragment-aside)");
  const width = () => aside.evaluate((el) => Math.round(el.getBoundingClientRect().width));
  const saved = () => page.evaluate(() => localStorage.getItem("personal-word.asidePanelWidth"));
  const clamp = (n: number) => Math.max(260, Math.min(720, Math.round(n)));
  await frames(page, 6);
  const shown0 = await width();
  const saved0 = await saved();
  console.log(`panel resize: displayed ${shown0}, saved before ${saved0}`);
  // Keyboard: one ArrowLeft widens by 16 px from the displayed width.
  const resizer = page.getByRole("separator", { name: "Resize side panel" });
  await expect(resizer).toHaveAttribute("aria-valuenow", String(shown0));
  await resizer.focus();
  await page.keyboard.press("ArrowLeft");
  await expect.poll(saved).toBe(String(clamp(shown0 + 16)));
  console.log(`panel resize: after one ArrowLeft displayed ${await width()}, saved ${await saved()}`);
  // Pointer: a 40 px drag to the left widens by 40 px from the width displayed when the drag starts.
  await frames(page, 6);
  const shown1 = await width();
  const box = (await resizer.boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 40, y, { steps: 4 });
  await page.mouse.up();
  await expect.poll(saved).toBe(String(clamp(shown1 + 40)));
  console.log(`panel resize: after a 40 px drag displayed ${await width()}, saved ${await saved()}`);
  // The window alone changes nothing that was saved.
  const request = await saved();
  for (const w of [900, 1000, 850]) {
    await page.setViewportSize({ width: w, height: 600 });
    await frames(page, 8);
    expect(await saved(), `saved panel width after the window is ${w} wide`).toBe(request);
  }
  await panesUsable(page, "after the panel resizes");
});

test("850 x 600, two even writers and the Fragments panel: every writing pane is reachable", async ({ page }) => {
  test.setTimeout(120_000);
  await twoWritersAt850(page, "Narrow fragments", "Fragments");
  const seen = await look(page, "fragments 850 x 600");
  expect(seen).toHaveLength(2);
  await panesUsable(page, "fragments 850");
  await closeByTab(page, "fragments 850");
  for (let i = 0; i < 2; i++) await reachable(page, i, `fragments 850 pane ${i}`);
});

// SHOTS (card step 6 and step 1a), light and dark: before narrowing, narrowest, recovered, with the same section and
// the same caret (the end of the right pane's first paragraph, after "QR" was typed there).
test("WS-19 shots: 2560 x 1415 before, 850 x 600 (caret, then the right edge), and 2560 x 1415 recovered", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  // A7: in a split the sidebar gives way before the panel, so only a panel wider than 390 still leaves a pane too narrow.
  await page.addInitScript(() => localStorage.setItem("personal-word.asidePanelWidth", "430"));
  await twoSections(page, "Narrow shots");
  await row(page, "Opening").click();
  await row(page, "Two").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await openResearch(page);
  const right = page.getByRole("textbox", { name: "Writing editor, right pane" });
  await right.evaluate((el: any) => {
    el.editor.chain().focus().setTextSelection(el.editor.state.doc.firstChild.nodeSize - 1).run();
  });
  await editorCaughtUp(right);
  await page.keyboard.insertText("QR");
  const caretAt = () =>
    right.evaluate((el: any) => ({ head: el.editor.state.selection.head as number, end: el.editor.state.doc.firstChild.textContent.slice(-12) }));
  const start = await caretAt();
  console.log(`shots: caret ${JSON.stringify(start)}`);
  expect(start.end.endsWith("QR")).toBe(true);
  const shoot = async (name: string) => {
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await frames(page, 3);
      await page.screenshot({ path: testInfo.outputPath(`ws19-${name}-${scheme}.png`) });
    }
  };
  await shoot("1-before-2560x1415");
  await page.setViewportSize({ width: 850, height: 600 });
  const narrow = await look(page, "shots 850");
  expect(narrow.some((p) => p.clipped)).toBe(true);
  const scroller = page.locator(".writer-scroll").filter({ has: page.locator(".editor-paper") }).nth(1);
  await right.evaluate((el: any) => el.editor.commands.scrollIntoView());
  await frames(page, 3);
  const at = await edges(scroller);
  if (at.caret && (at.caret.right > at.box.right || at.caret.left < at.box.left))
    await scroller.evaluate((s, x) => (s.scrollLeft += x - s.getBoundingClientRect().right + 40), at.caret.right);
  await shoot("2-narrowest-850x600-caret-right-pane");
  await scroller.evaluate((s) => (s.scrollLeft = s.scrollWidth));
  await shoot("2-narrowest-850x600-right-edge");
  await page.setViewportSize({ width: 2560, height: 1415 });
  const back = await look(page, "shots 2560 after");
  for (const p of back) expect(p.canScroll || p.flagged || p.scrollLeft !== 0).toBe(false);
  expect(await caretAt(), "the same caret in the same section after the way back").toEqual(start);
  await shoot("3-recovered-2560x1415");
});

// An enlarged crop (2x) of the caret at the right end of a line, because at the page's 25% the caret is a few pixels.
test.describe("WS-19 enlarged caret crop", () => {
  test.use({ deviceScaleFactor: 2 });
  test("850 x 600: the caret and the typed letters at the line's right end, cropped and drawn at 2x", async ({ page }, testInfo) => {
    test.setTimeout(150_000);
    await twoWritersAt850(page, "Narrow crop");
    await reachable(page, 1, "crop pane 1");
    const scroller = page.locator(".writer-scroll").filter({ has: page.locator(".editor-paper") }).nth(1);
    const at = await edges(scroller);
    expect(at.caret, "the caret is drawn").not.toBeNull();
    await scroller.evaluate((s, x) => (s.scrollLeft += x - s.getBoundingClientRect().right + 60), at.caret!.right);
    await frames(page, 3);
    const c = (await edges(scroller)).caret!;
    const clip = { x: Math.max(0, c.left - 70), y: Math.max(0, c.top - 25), width: 150, height: 70 };
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await frames(page, 3);
      await page.screenshot({ path: testInfo.outputPath(`ws19-850x600-caret-crop-2x-${scheme}.png`), clip });
    }
  });
});
