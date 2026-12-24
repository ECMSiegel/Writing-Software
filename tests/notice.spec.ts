import { expect, test, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { closeSettings, openSettings, showTuckedSidebar, openList } from "./helpers/settings";
import { insertAction } from "./helpers/toolbarMenus";
import { goToComments } from "./helpers/goToComments";

async function createWithNotice(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Notice test");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("A long snapshot name that widens the notice toast");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".notice")).toBeVisible();
}

type Box = { x: number; y: number; width: number; height: number };
function intersects(a: Box, b: Box) {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

async function expectClear(page: Page, scope: string, label: string, toast: Box) {
  const buttons = page.locator(scope);
  const n = await buttons.count();
  expect(n, `${label}: found buttons`).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) {
    const button = buttons.nth(i);
    if (!(await button.isVisible())) continue;
    await button.evaluate((el) => el.scrollIntoView({ block: "end" }));
    const row = await button.boundingBox();
    // The words or icon in it: the empty 4 px at the top and foot of a row may touch the notice.
    const box = row && { ...row, y: row.y + 4, height: row.height - 8 };
    if (box) expect(intersects(toast, box), `${label} button ${i} ${JSON.stringify(box)} vs toast ${JSON.stringify(toast)}`).toBe(false);
  }
}

for (const scheme of ["light", "dark"] as const) {
  test(`notice never covers the Export popover PDF row and dismisses itself (${scheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 480 });
    await page.emulateMedia({ colorScheme: scheme });
    await createWithNotice(page);
    await page.locator(".export-menu-button").click();
    const pdf = page.getByRole("menuitem", { name: "PDF", exact: true });
    await expect(pdf).toBeVisible();
    const toast = (await page.locator(".notice").boundingBox())!;
    const button = (await pdf.boundingBox())!;
    expect(intersects(toast, button), `toast ${JSON.stringify(toast)} vs button ${JSON.stringify(button)}`).toBe(false);
    await page.screenshot({ path: `${process.env.NOTICE_SHOTS ?? "node_modules/.cache/personal-word-beta/notice-shots"}/notice-${scheme}.png` });
    const download = page.waitForEvent("download");
    await pdf.click();
    expect((await download).suggestedFilename()).toMatch(/\.pdf$/);
    // "PDF exported." waits its turn behind the snapshot's notice, and leaves by itself too.
    await expect(page.locator(".notice")).toContainText("PDF exported.", { timeout: 7000 });
    await expect(page.locator(".notice")).toHaveCount(0, { timeout: 7000 });
  });
}

// WS-9 repair (coordinator, from HS-2's 850 x 600 picture): the sidebar overlay, revealed over a tucked
// sidebar, is drawn above the notice; the notice must start clear of it.
test("a revealed sidebar overlay never covers the notice at 850x600", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Notice overlay");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("A long snapshot name that widens the notice toast");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.locator(".notice")).toBeVisible();
  if (!(await page.locator(".sidebar").isVisible())) await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(page.locator(".sidebar")).toBeVisible();
  await page.waitForTimeout(400); // the sidebar's slide (--duration-base) has finished
  const sidebar = (await page.locator(".sidebar").boundingBox())!;
  const toast = (await page.locator(".notice").boundingBox())!;
  console.log(`overlay: sidebar ${JSON.stringify(sidebar)} notice ${JSON.stringify(toast)}`);
  expect(intersects(toast, sidebar), `notice ${JSON.stringify(toast)} vs sidebar ${JSON.stringify(sidebar)}`).toBe(false);
  const text = page.locator(".notice > span");
  expect(await text.evaluate((el) => el.scrollHeight <= el.clientHeight + 0.5)).toBe(true);
  const dismiss = page.getByRole("button", { name: "Dismiss notification" });
  const at = (await dismiss.boundingBox())!;
  expect(await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('[aria-label="Dismiss notification"]'), [at.x + at.width / 2, at.y + at.height / 2])).toBe(true);
  // Pictures: 850 x 600, a new project with Research open and the sidebar overlay shown after a snapshot's
  // notice; the question: does the whole notice show beside the sidebar, nothing under it?
  await page.screenshot({ path: testInfo.outputPath("ws9-overlay-850x600-light.png") });
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(page.locator(".notice")).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath("ws9-overlay-850x600-dark.png") });
});

test("notice stays clear of the comments and research panels at 1280x800", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createWithNotice(page);
  const toast = (await page.locator(".notice").boundingBox())!;
  for (const name of ["Comments", "Research"]) {
    if (name === "Comments") await goToComments(page);
    else await page.locator(".group-title").filter({ hasText: new RegExp(`^${name}$`) }).click();
    await expectClear(page, "aside button", name, toast);
  }
});

for (const size of [
  { width: 1280, height: 800 },
  { width: 1024, height: 700 },
]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`notice covers nothing in the writing view at ${size.width}x${size.height} (${scheme})`, async ({ page }) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await createWithNotice(page);
      const notice = page.locator(".notice");
      const toast = (await notice.boundingBox())!;
      const dismiss = notice.locator("button");
      await expect(dismiss).toBeVisible();
      const dismissBox = (await dismiss.boundingBox())!;
      // The dismiss button must be the topmost thing at its own centre.
      const topmost = await page.evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x, y);
          return !!el && !!el.closest(".notice button");
        },
        [dismissBox.x + dismissBox.width / 2, dismissBox.y + dismissBox.height / 2],
      );
      expect(topmost, "dismiss button is not covered").toBe(true);
      // No other visible control may sit under the toast.
      const controls = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll<HTMLElement>(
            "button, input, select, [role=textbox]",
          ),
        )
          .filter((el) => {
            const style = getComputedStyle(el);
            const box = el.getBoundingClientRect();
            return (
              style.display !== "none" &&
              style.visibility !== "hidden" &&
              box.width > 0 &&
              box.height > 0
            );
          })
          .filter((el) => !el.closest(".notice"))
          .map((el) => {
            const box = el.getBoundingClientRect();
            return {
              html: el.outerHTML.slice(0, 80),
              box: { x: box.x, y: box.y, width: box.width, height: box.height },
            };
          }),
      );
      expect(controls.length).toBeGreaterThan(5);
      for (const [i, control] of controls.entries()) {
        expect(
          intersects(toast, control.box),
          `control ${i} ${control.html} ${JSON.stringify(control.box)} vs toast ${JSON.stringify(toast)}`,
        ).toBe(false);
      }
      // With the page view scrolled to its end, the last line must stay clear too.
      await page.locator(".ProseMirror").first().click();
      for (let i = 1; i <= 60; i++) {
        await page.keyboard.insertText(`Line ${i} of the notice scroll test.`);
        await page.keyboard.press("Enter");
      }
      await page.keyboard.insertText("Last line of the notice scroll test.");
      await expect(notice, "toast still showing for the screenshot").toBeVisible();
      await page.evaluate(() => {
        document.querySelectorAll("*").forEach((el) => {
          if (el.scrollHeight > el.clientHeight + 4 && getComputedStyle(el).overflowY !== "visible") el.scrollTop = el.scrollHeight;
        });
      });
      const editor = page.locator("[role=textbox]").first();
      await editor.evaluate((el) => el.scrollIntoView({ block: "end" }));
      const editorBox = (await editor.boundingBox())!;
      const textBox = await editor.evaluate((el) => {
        const last = el.lastElementChild as HTMLElement | null;
        // Measure the glyphs of the last line, not the full-width paragraph box.
        const range = document.createRange();
        range.selectNodeContents(last ?? el);
        const r = range.getBoundingClientRect();
        return { x: r.x, y: r.y, width: r.width, height: r.height };
      });
      expect(editorBox).toBeTruthy();
      expect(intersects(toast, textBox), `last line ${JSON.stringify(textBox)} vs toast ${JSON.stringify(toast)}`).toBe(false);
      await page.screenshot({ path: `${process.env.NOTICE_SHOTS ?? "node_modules/.cache/personal-word-beta/notice-shots"}/notice-writing-${size.width}-${scheme}.png` });
    });
  }
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function deleteSidebarSection(page: Page, title: string) {
  await showTuckedSidebar(page);
  const row = page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: title }).first();
  await row.click({ button: "right" });
  const item = page.getByRole("menuitem", { name: "Delete", exact: true });
  await expect(item).toBeVisible();
  await item.click();
}

async function insertTableFromToolbar(page: Page) {
  await insertAction(page, "Insert table");
}

// WS-17 (step 4): in a narrow window WS-1 tucks the sidebar; its controls are reached by showing it first.
// Decided by the shell's class, not by visibility: a sidebar still sliding out reads as visible.
async function enableGoalsInFooter(page: Page, extraItems: string[] = []) {
  await showTuckedSidebar(page);
  const dialog = await openSettings(page, "Goals");
  await dialog.getByLabel("Daily word goal", { exact: true }).fill("10");
  await dialog.getByLabel("Total word goal", { exact: true }).fill("500");
  await dialog.getByRole("tab", { name: "Writing", exact: true }).click();
  await openList(page, "footer.items");
  const goalBox = dialog.getByLabel("Writing goal");
  await goalBox.scrollIntoViewIfNeeded();
  await expect(goalBox).toBeChecked();
  for (const label of extraItems) {
    const cb = dialog.getByLabel(label);
    await cb.scrollIntoViewIfNeeded();
    if (!(await cb.isChecked())) await cb.check();
  }
  await page.keyboard.press("Escape");
  await closeSettings(page);
}

/** MAC-1: Research's opening is over: no motion runs in the panel, and the frame after it has been drawn. */
async function researchSettled(page: Page) {
  const aside = page.locator(".research-aside").first();
  await expect.poll(() => aside.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)).toBe(0);
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
}

const LONG_SECTION_TITLE = "A second section with a title that is sixty characters long.";

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 1440, height: 900 },
  { width: 1024, height: 700 },
]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`notice clears footer and caret cell without jumping (${size.width}x${size.height}, ${scheme})`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      await page.getByRole("button", { name: "Start new project" }).click();
      await page.getByRole("button", { name: "Blank", exact: true }).click();
      await page.getByLabel("Project title").fill("Notice V3");
      await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
      await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();

      await addSection(page, LONG_SECTION_TITLE);
      await addSection(page, `${LONG_SECTION_TITLE} (2)`);
      await addSection(page, `${LONG_SECTION_TITLE} (3)`);
      await showTuckedSidebar(page);
      await page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: "Opening" }).first().click();

      await enableGoalsInFooter(page);
      await expect(page.getByLabel("Writing goals", { exact: true })).toBeVisible();

      const editor = page.getByRole("textbox", { name: "Writing editor", exact: true });
      await editor.click();
      await editorCaughtUp(editor);
      // Fill past page 1 so the trailing table sits on page 2 with scrollable page room beneath it.
      const lines = Array.from({ length: 44 }, (_, i) => `Paragraph ${i + 1} for notice clearance testing.`).join("\n");
      await page.keyboard.insertText(lines);
      await page.keyboard.press("Enter");
      await insertTableFromToolbar(page);
      const lastCell = editor.locator("table td").last();
      await expect(lastCell).toBeVisible();

      // Open Research and keep the last table cell near the bottom of the writing viewport.
      await showTuckedSidebar(page);
      await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
      await expect(page.locator(".research-aside")).toBeVisible();
      // MAC-1: Research's opening is over (its motion, and the page fitted beside it) before the cell is placed;
      // placed sooner, the page is narrowed afterwards and the cell ends on the footer's edge instead of 14 px above it.
      await researchSettled(page);

      await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const cells = document.querySelectorAll<HTMLElement>(".ProseMirror table td");
        const cell = cells[cells.length - 1];
        const footer = document.querySelector<HTMLElement>(".pane-footer");
        if (!scroller || !cell || !footer) return;
        const c = cell.getBoundingClientRect();
        const f = footer.getBoundingClientRect();
        // Position the cell's bottom ~14 px above the footer so a raised notice would cover it.
        scroller.scrollTop += c.bottom - (f.top - 14);
      });
      await lastCell.click();
      await editorCaughtUp(editor);
      // The cell is where the case puts it: about 14 px above the footer.
      const gap = await page.evaluate(() => {
        const cells = document.querySelectorAll<HTMLElement>(".ProseMirror table td");
        return document.querySelector<HTMLElement>(".pane-footer")!.getBoundingClientRect().top - cells[cells.length - 1].getBoundingClientRect().bottom;
      });
      expect(Math.abs(gap - 14), `the last cell's bottom is ${gap} px above the footer`).toBeLessThanOrEqual(1);

      // Observe the notice rect on the exact frame it enters the DOM.
      await page.evaluate(() => {
        (window as any).__firstNoticeRect = null;
        const obs = new MutationObserver(() => {
          const el = document.querySelector<HTMLElement>(".notice");
          if (el && !(window as any).__firstNoticeRect) {
            const r = el.getBoundingClientRect();
            (window as any).__firstNoticeRect = { x: r.x, y: r.y, width: r.width, height: r.height };
            obs.disconnect();
          }
        });
        obs.observe(document.body, { childList: true, subtree: true });
      });

      const before = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((p) => {
          const r = p.getBoundingClientRect();
          return { left: r.left, top: r.top, count: getComputedStyle(p).getPropertyValue("--page-count").trim() };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });

      await deleteSidebarSection(page, `${LONG_SECTION_TITLE} (3)`);
      const notice = page.locator(".notice");
      await expect(notice).toBeVisible();

      const firstRect = await page.evaluate(() => (window as any).__firstNoticeRect as Box | null);
      expect(firstRect).not.toBeNull();
      await page.waitForTimeout(500);
      const laterRect = (await notice.boundingBox())!;
      // (c) Notice rect at first paint matches 500 ms later within 0.5 px.
      expect(Math.abs(firstRect!.x - laterRect.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(firstRect!.y - laterRect.y)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(firstRect!.width - laterRect.width)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(firstRect!.height - laterRect.height)).toBeLessThanOrEqual(0.5);

      // (a) Notice box meets no visible .pane-footer span and not the caret's cell box.
      const footerSpans = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>(".pane-footer span"))
          .filter((el) => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
          })
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { text: el.innerText, box: { x: r.x, y: r.y, width: r.width, height: r.height } };
          }),
      );
      expect(footerSpans.length).toBeGreaterThan(0);
      for (const span of footerSpans) {
        expect(
          intersects(laterRect, span.box),
          `notice ${JSON.stringify(laterRect)} overlaps footer "${span.text}" ${JSON.stringify(span.box)}`,
        ).toBe(false);
      }
      const cellBox = (await lastCell.boundingBox())!;
      expect(
        intersects(laterRect, cellBox),
        `notice ${JSON.stringify(laterRect)} overlaps caret cell ${JSON.stringify(cellBox)}`,
      ).toBe(false);

      // (b) elementFromPoint at Undo button's centre returns the Undo button.
      const undoBtn = notice.getByRole("button", { name: "Undo", exact: true });
      const undoBox = (await undoBtn.boundingBox())!;
      const undoHit = await page.evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x, y);
          return !!el && (el.textContent?.trim() === "Undo" || !!el.closest("button")?.textContent?.includes("Undo"));
        },
        [undoBox.x + undoBox.width / 2, undoBox.y + undoBox.height / 2],
      );
      expect(undoHit).toBe(true);

      // (f) Notice text is not cut, wraps to at least two lines, and stays in window.
      const textMetrics = await notice.locator("span").first().evaluate((el) => {
        const r = el.getBoundingClientRect();
        const lh = parseFloat(getComputedStyle(el).lineHeight) || 14;
        return { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, height: r.height, lineHeight: lh };
      });
      expect(textMetrics.scrollHeight).toBeLessThanOrEqual(textMetrics.clientHeight + 0.5);
      expect(textMetrics.height).toBeGreaterThan(textMetrics.lineHeight * 1.4);
      expect(laterRect.x).toBeGreaterThanOrEqual(0);
      expect(laterRect.y).toBeGreaterThanOrEqual(0);
      expect(laterRect.x + laterRect.width).toBeLessThanOrEqual(size.width + 0.5);
      expect(laterRect.y + laterRect.height).toBeLessThanOrEqual(size.height + 0.5);

      // (d) Paper rects and page count stay unchanged except one bounded scroll when needed.
      const whileShowing = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((p) => {
          const r = p.getBoundingClientRect();
          return { left: r.left, top: r.top, count: getComputedStyle(p).getPropertyValue("--page-count").trim() };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });
      const scrollDelta = whileShowing.scrollTop - before.scrollTop;
      const placement = await page.evaluate(() => {
        const notice = document.querySelector<HTMLElement>(".notice")?.getBoundingClientRect();
        if (!notice) return "missing";
        const meets = (selector: string) => Array.from(document.querySelectorAll<HTMLElement>(selector)).some((el) => {
          const style = getComputedStyle(el);
          const rect = el.getBoundingClientRect();
          return style.display !== "none" && style.visibility !== "hidden" && rect.width > 0 && rect.height > 0 &&
            notice.left < rect.right && notice.right > rect.left && notice.top < rect.bottom && notice.bottom > rect.top;
        });
        return meets(".editor-paper, .pane-footer span, .research-aside, .versions, .citation-card-float") ? "scroll" : "desk";
      });
      testInfo.annotations.push({ type: "W12 placement", description: placement });
      console.info(`WS-9 W12 placement ${size.width}x${size.height} ${scheme}: ${placement}; scrollDelta=${scrollDelta}`);
      if (placement === "desk") expect(Math.abs(scrollDelta)).toBeLessThanOrEqual(0.5);
      // Over the page's margin alone it hides nothing, and nothing scrolls.
      else if (laterRect.x < cellBox.x + cellBox.width) expect(scrollDelta).toBeGreaterThan(0);
      expect(scrollDelta).toBeGreaterThanOrEqual(0);
      expect(scrollDelta).toBeLessThanOrEqual(laterRect.height + 8 + 1);
      expect(whileShowing.papers.length).toBe(before.papers.length);
      for (let i = 0; i < before.papers.length; i++) {
        expect(whileShowing.papers[i].count).toBe(before.papers[i].count);
        expect(Math.abs(whileShowing.papers[i].left - before.papers[i].left)).toBeLessThanOrEqual(0.5);
        expect(Math.abs(whileShowing.papers[i].top + scrollDelta - before.papers[i].top)).toBeLessThanOrEqual(1);
      }

      await page.screenshot({ path: testInfo.outputPath(`ws9-table-${size.width}x${size.height}-${scheme}.png`) });

      // (e) Dismissing never scrolls back or moves papers.
      await notice.getByRole("button", { name: "Dismiss notification" }).click();
      await expect(notice).toHaveCount(0);
      const afterDismiss = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((p) => {
          const r = p.getBoundingClientRect();
          return { left: r.left, top: r.top, count: getComputedStyle(p).getPropertyValue("--page-count").trim() };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });
      expect(Math.abs(afterDismiss.scrollTop - whileShowing.scrollTop)).toBeLessThanOrEqual(0.5);
      expect(afterDismiss.papers).toEqual(whileShowing.papers);

      // (e) Timing out also never scrolls back or moves papers.
      await deleteSidebarSection(page, `${LONG_SECTION_TITLE} (2)`);
      await expect(notice).toBeVisible();
      const duringSecond = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((p) => {
          const r = p.getBoundingClientRect();
          return { left: r.left, top: r.top };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });
      await expect(notice).toHaveCount(0, { timeout: 12_000 });
      const afterTimeout = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((p) => {
          const r = p.getBoundingClientRect();
          return { left: r.left, top: r.top };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });
      expect(Math.abs(afterTimeout.scrollTop - duringSecond.scrollTop)).toBeLessThanOrEqual(0.5);
      expect(afterTimeout.papers).toEqual(duringSecond.papers);

      // (b) Pressing Undo restores the deleted section.
      await deleteSidebarSection(page, LONG_SECTION_TITLE);
      await expect(notice).toBeVisible();
      await notice.getByRole("button", { name: "Undo", exact: true }).click();
      await expect(
        page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: LONG_SECTION_TITLE }),
      ).toHaveCount(1);
    });
  }
}

test("notice clears a two-line wrapped footer at narrow width with goals on", async ({ page }) => {
  // Coordinator ruling (a), WS-17: before WS-1 this window was 850 x 600 with the sidebar docked and a 390 px panel, a
  // writing pane about 187 px wide. The fit now narrows the panel to 260 and tucks the sidebar, so no footer setting
  // makes the footer this tall at 850 (notes/WS-9.md, Repair 3). 720 = 187 + 270 + 263 gives that pane back, docked,
  // with the panel at 260. Below the Mac window's 850 px minimum: browser-only geometry.
  await page.setViewportSize({ width: 720, height: 600 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Wrapped footer");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();

  await enableGoalsInFooter(page, ["Character count", "Reading time (250 words a minute)", "Words this session"]);
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-aside")).toBeVisible();
  // WS-17: the fit tucks the sidebar here (WS-1); its pin button (shown over the page now) brings it back docked for the
  // session (W3), so the writing pane is as narrow as this case had it (720 - 270 - the 260 px panel) and the footer wraps
  // as before. (The bar's "Toggle sidebar" does the same but lies under the shown sidebar here.)
  await page.locator(".sidebar").getByRole("button", { name: "Pin sidebar", exact: true }).click();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);

  const footerBox = (await page.locator(".pane-footer").boundingBox())!;
  const footerText = await page.locator(".pane-footer").innerText();
  console.log(`WS-9 wrapped footer ${JSON.stringify(footerBox)} ${JSON.stringify(footerText)}`);
  expect(footerBox.height).toBeGreaterThan(44);

  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill("Snapshot over a wrapped footer");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  const notice = page.locator(".notice");
  await expect(notice).toBeVisible();

  const toast = (await notice.boundingBox())!;
  const footerSpans = await page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>(".pane-footer span"))
      .filter((el) => {
        const s = getComputedStyle(el);
        const r = el.getBoundingClientRect();
        return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
      })
      .map((el) => {
        const r = el.getBoundingClientRect();
        return { text: el.innerText, box: { x: r.x, y: r.y, width: r.width, height: r.height } };
      }),
  );
  for (const span of footerSpans) {
    expect(intersects(toast, span.box), `wrapped footer "${span.text}" vs toast`).toBe(false);
  }
  expect(toast.x).toBeGreaterThanOrEqual(0);
  expect(toast.y).toBeGreaterThanOrEqual(0);
});

for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`notice after deleting a section at ${size.width}x${size.height} (${scheme})`, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto("/");
      await page.getByRole("button", { name: "Start new project" }).click();
      await page.getByRole("button", { name: "Blank", exact: true }).click();
      await page.getByLabel("Project title").fill(`Shots ${size.width}`);
      await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
      await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();

      await addSection(page, LONG_SECTION_TITLE);
      await page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: "Opening" }).first().click();
      await enableGoalsInFooter(page);

      const beforeNotice = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((paper) => {
          const rect = paper.getBoundingClientRect();
          return { left: rect.left, top: rect.top, count: getComputedStyle(paper).getPropertyValue("--page-count").trim() };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });
      await deleteSidebarSection(page, LONG_SECTION_TITLE);
      const notice = page.locator(".notice");
      await expect(notice).toBeVisible();
      const toast = (await notice.boundingBox())!;
      const footerSpans = await page.evaluate(() =>
        Array.from(document.querySelectorAll<HTMLElement>(".pane-footer span"))
          .filter((el) => {
            const s = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            return s.display !== "none" && s.visibility !== "hidden" && r.width > 0 && r.height > 0;
          })
          .map((el) => {
            const r = el.getBoundingClientRect();
            return { text: el.innerText, box: { x: r.x, y: r.y, width: r.width, height: r.height } };
          }),
      );
      for (const span of footerSpans) {
        expect(intersects(toast, span.box)).toBe(false);
      }
      const whileShowing = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((paper) => {
          const rect = paper.getBoundingClientRect();
          return { left: rect.left, top: rect.top, count: getComputedStyle(paper).getPropertyValue("--page-count").trim() };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });
      const placementDelta = whileShowing.scrollTop - beforeNotice.scrollTop;
      testInfo.annotations.push({ type: "W12 placement", description: "desk" });
      console.info(`WS-9 W12 placement ${size.width}x${size.height} ${scheme}: desk; scrollDelta=${placementDelta}`);
      expect(Math.abs(placementDelta)).toBeLessThanOrEqual(0.5);
      expect(whileShowing.papers.length).toBe(beforeNotice.papers.length);
      for (let i = 0; i < beforeNotice.papers.length; i++) {
        expect(whileShowing.papers[i].left).toBeCloseTo(beforeNotice.papers[i].left, 1);
        expect(whileShowing.papers[i].top).toBeCloseTo(beforeNotice.papers[i].top, 1);
        expect(whileShowing.papers[i].count).toBe(beforeNotice.papers[i].count);
      }
      await page.screenshot({ path: testInfo.outputPath(`ws9-delete-${size.width}x${size.height}-${scheme}.png`) });
      await notice.getByRole("button", { name: "Dismiss notification" }).click();
      await expect(notice).toHaveCount(0);
      const afterDismiss = await page.evaluate(() => {
        const scroller = document.querySelector<HTMLElement>(".writer-scroll");
        const papers = Array.from(document.querySelectorAll<HTMLElement>(".editor-paper")).map((paper) => {
          const rect = paper.getBoundingClientRect();
          return { left: rect.left, top: rect.top, count: getComputedStyle(paper).getPropertyValue("--page-count").trim() };
        });
        return { scrollTop: scroller?.scrollTop ?? 0, papers };
      });
      expect(Math.abs(afterDismiss.scrollTop - whileShowing.scrollTop)).toBeLessThanOrEqual(0.5);
      expect(afterDismiss.papers).toEqual(whileShowing.papers);
    });
  }
}

// MAC-1 (INT-1 fault 1, CS-4): while a menu is open the notice sits in its corner, lower than its raised place over
// the footer, and goes back up when the menu closes. The press on its Undo closes the menu (the Popover closes on
// pointerdown): one click must still restore the section, with the mouse (a quick click and a slow press) and the
// keyboard. More formatting at 850 x 600 and 1240 x 840; at 2560 x 1415 the formatting bar has no More, so the
// Export popover is the open menu there. Light runs with motion, dark with Reduce Motion.
for (const [width, height] of [[2560, 1415], [1240, 840], [850, 600]] as const) {
  for (const scheme of ["light", "dark"] as const) {
    test(`one click on Undo restores the section while a menu is open (${width}x${height}, ${scheme})`, async ({ page }, testInfo) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: scheme === "dark" ? "reduce" : "no-preference" });
      await page.goto("/");
      await page.getByRole("button", { name: "Start new project" }).click();
      await page.getByRole("button", { name: "Blank", exact: true }).click();
      await page.getByLabel("Project title").fill("Undo with a menu open");
      await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
      await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
      await showTuckedSidebar(page);
      await addSection(page, "Temporary section");
      const temporary = page.locator('.sidebar-groups [data-group="manuscript"] .entry-row').filter({ hasText: "Temporary section" });
      await expect(temporary).toHaveCount(1);
      const more = page.getByRole("button", { name: "More formatting", exact: true });
      const menuName = width === 2560 ? "Export" : "More formatting";
      const notice = page.locator(".notice");
      const undo = notice.getByRole("button", { name: "Undo", exact: true });

      for (const how of ["click", "slow press", "keyboard"] as const) {
        await deleteSidebarSection(page, "Temporary section");
        await expect(notice).toBeVisible();
        await expect(temporary).toHaveCount(0);
        // The shown sidebar is put away (the pointer leaves it, then Escape, as tests/ws-topbar.spec.ts does); the notice stays.
        const overlay = page.locator(".sidebar-shell.is-overlay.is-revealed");
        await page.mouse.move(width / 2, height / 3);
        await expect
          .poll(async () => {
            if ((await overlay.count()) > 0) await page.keyboard.press("Escape");
            return overlay.count();
          })
          .toBe(0);
        await expect(undo).toBeVisible();
        const raised = (await notice.boundingBox())!;
        if (width === 2560) {
          await expect(more).toHaveCount(0);
          await page.getByRole("button", { name: "Export", exact: true }).click();
        } else await more.click();
        const menu = page.locator(".popover:not([data-state='closing'])").first();
        await expect(menu).toBeVisible();
        const lowered = (await notice.boundingBox())!;
        testInfo.annotations.push({ type: `${how}: notice`, description: `raised y ${raised.y}, with ${menuName} open y ${lowered.y}` });
        const shot = `${menuName === "Export" ? "export" : "more"}-${width}x${height}-${scheme}`;
        if (how === "click") {
          // The picture once the menu's opening motion is over (light runs with motion).
          await expect.poll(() => menu.evaluate((el) => el.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length)).toBe(0);
          await page.screenshot({ path: testInfo.outputPath(`mac1-undo-open-${shot}.png`) });
        }
        if (how === "keyboard") {
          // The menu takes the keyboard a frame after it opens; focus moved before that would go back to it.
          await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
          await undo.focus();
          await page.keyboard.press("Enter");
        } else if (how === "click") {
          await undo.click();
        } else {
          const box = (await undo.boundingBox())!;
          await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await page.mouse.down();
          // The press closes the menu: it is gone before the button is released.
          await expect(page.locator(".popover")).toHaveCount(0);
          await page.mouse.up();
        }
        await expect(temporary, `${how}: one ${how} on Undo restores the section`).toHaveCount(1);
        await expect(notice).toHaveCount(0);
        if (how === "click") await page.screenshot({ path: testInfo.outputPath(`mac1-undo-restored-${shot}.png`) });
      }
    });
  }
}
