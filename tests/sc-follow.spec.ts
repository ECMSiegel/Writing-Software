import { expect, test, type Page } from "@playwright/test";
import { besidePdf, ruleSection, scrollToSix, seedSections, waitForSave, watchWrites, writeMark, writesSince } from "./helpers/sectionScroll";
import { togglePageView } from "./pages-helpers";

function blocks(i: number) {
  const count = i === 5 ? 28 : 2 + (i % 4);
  return Array.from({ length: count }, (_, j) => ({
    type: "paragraph",
    content: [{ type: "text", ...(i === 1 ? { marks: [{ type: "bold" }] } : {}), text: `Section ${i + 1}, paragraph ${j + 1}. ` + "The quiet river runs past the old town. ".repeat(5) }],
  }));
}

async function checkSix(page: Page, pages: boolean, split: boolean) {
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 6");
  await expect(page.locator('.sidebar .entry-row.selected')).toContainText("Section 6");
  await expect(page.locator('.sidebar .spy-line[data-state="active"]')).toHaveAttribute("data-row-id", expect.stringMatching(/000000000006$/));
  await expect(page.locator(".pane-footer-words")).toHaveText(`${blocks(5).reduce((n, b) => n + b.content[0].text.trim().split(/\s+/).length, 0).toLocaleString()} words`);
  if (pages) {
    const sheets = await page.locator('.section-slot[data-entry$="000000000006"] .page-sheet').count();
    expect(sheets).toBeGreaterThan(1);
    // The middle is in Section 7, so Section 6's reading clamps to its last sheet.
    await expect(page.getByLabel("Page count")).toHaveText(`Section page ${sheets} of ${sheets}`);
  } else await expect(page.getByLabel("Page count")).toHaveCount(0);
  if (split) await expect(page.locator('.split-pane[data-side="left"] .split-pane-title')).toHaveText("Section 6");
  await expect(page.locator(".format-bar").getByRole("button", { name: /^Bold/ })).toHaveAttribute("aria-pressed", "true");
}

async function focusTwo(page: Page) {
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2$/ }).click();
  const editor = page.getByRole("textbox", { name: "Writing editor, Section 2" });
  await editor.locator("p").first().click();
  await expect(page.locator(".format-bar").getByRole("button", { name: /^Bold/ })).toHaveAttribute("aria-pressed", "true");
}

for (const layout of ["pages", "continuous"] as const) {
  test(`view, caret and page stay separate in ${layout} view`, async ({ page }) => {
    test.setTimeout(180_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    await watchWrites(page);
    await seedSections(page, { count: 12, scroll: true, blocks });
    if (layout === "continuous") {
      await togglePageView(page);
    }
    await focusTwo(page);
    await waitForSave(page);
    const mark = await writeMark(page);
    await scrollToSix(page);
    await checkSix(page, layout === "pages", false);
    expect(await writesSince(page, mark)).toEqual([]);
    if (layout === "pages") {
      for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
        await page.setViewportSize(size);
        await scrollToSix(page);
        await checkSix(page, true, false);
      }
      expect(await writesSince(page, mark)).toEqual([]);
      await page.setViewportSize({ width: 2560, height: 1415 });
      await besidePdf(page);
      await focusTwo(page);
      await waitForSave(page);
      const splitMark = await writeMark(page);
      await scrollToSix(page);
      await checkSix(page, true, true);
      expect(await writesSince(page, splitMark)).toEqual([]);
      for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }]) {
        await page.setViewportSize(size);
        await scrollToSix(page);
        await checkSix(page, true, true);
      }
    }
    await page.keyboard.type("z");
    await expect(page.locator(".breadcrumb-title")).toHaveText("Section 2");
    // R6: every reading names Section 2 again once the caret is back in view.
    await expect(page.locator('.sidebar .entry-row.selected')).toContainText("Section 2");
    await expect(page.locator('.sidebar .spy-line[data-state="active"]')).toHaveAttribute("data-row-id", expect.stringMatching(/000000000002$/));
    if (layout === "pages") {
      const sheets = await page.locator('.section-slot[data-entry$="000000000002"] .page-sheet').count();
      await expect(page.getByLabel("Page count")).toHaveText(new RegExp(`^Section page \\d+ of ${sheets}$`));
    }
    await expect(page.getByRole("textbox", { name: "Writing editor, Section 2" })).toContainText("z");
    await expect.poll(() => page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."));
      return key ? JSON.parse(localStorage.getItem(key)!).entries[1].text.includes("z") : false;
    }), { timeout: 30000 }).toBe(true);
    const texts: string[] = await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      return JSON.parse(localStorage.getItem(key)!).entries.map((e: { text: string }) => e.text);
    });
    for (let i = 0; i < 12; i++) {
      const original = blocks(i).map((b) => b.content[0].text).join("\n");
      if (i === 1) expect(texts[i].replace("z", "").replace(/\s+/g, " ").trim()).toBe(original.replace(/\s+/g, " ").trim());
      else expect(texts[i]).toBe(original);
    }
  });
}

for (const layout of ["pages", "continuous"] as const) {
  test(`typing with the caret on screen in another section than the viewed one does not move the view (${layout})`, async ({ page }) => {
    test.setTimeout(120_000);
    await page.setViewportSize({ width: 2560, height: 1415 });
    await seedSections(page, { count: 12, scroll: true, blocks });
    if (layout === "continuous") await togglePageView(page);
    await focusTwo(page);
    await scrollToSix(page);
    await expect(page.locator(".breadcrumb-title")).toHaveText("Section 6");
    // Section 7 covers the view's middle: put the caret there, on screen, while Section 6 is the viewed one.
    await page.getByRole("textbox", { name: "Writing editor, Section 7" }).locator("p").first().click({ position: { x: 20, y: 5 } });
    await page.waitForTimeout(300);
    const scroller = page.locator(".writer-scroll");
    const before = await scroller.evaluate((el) => el.scrollTop);
    await page.keyboard.type("q");
    await expect(page.getByRole("textbox", { name: "Writing editor, Section 7" })).toContainText("q");
    await page.waitForTimeout(500);
    const after = await scroller.evaluate((el) => el.scrollTop);
    expect(Math.abs(after - before), "typing with the caret on screen moved the view").toBeLessThanOrEqual(2);
    await expect(page.locator(".breadcrumb-title")).toHaveText("Section 6");
  });
}

test("the whole manuscript fits the window: the view names the caret's section", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 12, scroll: true });
  await togglePageView(page);
  await expect(page.locator(".is-continuous").first()).toBeVisible();
  const scroller = page.locator(".writer-scroll");
  await expect.poll(() => scroller.evaluate((el) => el.scrollHeight <= el.clientHeight), { timeout: 15000 }).toBe(true);
  for (const n of [2, 5]) {
    // The caret alone moves (no scroll, no typing): the readings follow it.
    await page.getByRole("textbox", { name: `Writing editor, Section ${n}` }).locator("p").first().click();
    await expect(page.locator(".breadcrumb-title")).toHaveText(`Section ${n}`);
    await expect(page.locator('.sidebar .entry-row.selected')).toContainText(`Section ${n}`);
    await expect(page.locator('.sidebar .spy-line[data-state="active"]')).toHaveAttribute("data-row-id", expect.stringMatching(new RegExp(`${n}$`)));
  }
  const before = await scroller.evaluate((el) => el.scrollTop);
  await page.keyboard.type("x");
  await expect(page.getByRole("textbox", { name: "Writing editor, Section 5" })).toContainText("x");
  await page.waitForTimeout(300);
  expect(await scroller.evaluate((el) => el.scrollTop)).toBe(before);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 5");
});

test("a Shift-click range in the sidebar starts from the lit row", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 12, scroll: true, blocks });
  // A plain click on Section 2's row, then the view moves to Section 6: Section 6's row is the lit one.
  await focusTwo(page);
  await scrollToSix(page);
  await expect(page.locator('.sidebar .entry-row.selected')).toContainText("Section 6");
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 9$/ }).click({ modifiers: ["Shift"] });
  for (let n = 1; n <= 12; n++) {
    const row = page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^Section ${n}$`) });
    await expect(row, `Section ${n}`).toHaveAttribute("aria-selected", n >= 6 && n <= 9 ? "true" : "false");
  }
});

test("a short section clicked in the sidebar is the one named until the reader scrolls", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 2560, height: 1415 });
  await seedSections(page, { count: 12, scroll: true, blocks });
  await togglePageView(page);
  await expect(page.locator(".is-continuous").first()).toBeVisible();
  // Section 2 is short: brought to the top, the top-third line lies in a later section.
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2$/ }).click();
  const scroller = page.locator(".writer-scroll");
  await expect.poll(() => scroller.evaluate((el) => {
    const two = el.querySelector<HTMLElement>('.section-slot[data-entry$="000000000002"]')!;
    return Math.abs(two.getBoundingClientRect().top - el.getBoundingClientRect().top) < 2;
  }), { timeout: 15000 }).toBe(true);
  await page.waitForTimeout(500);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 2");
  await expect(page.locator('.sidebar .entry-row.selected')).toContainText("Section 2");
  await expect(page.locator('.sidebar .spy-line[data-state="active"]')).toHaveAttribute("data-row-id", expect.stringMatching(/000000000002$/));
  // A small wheel: the top-third rule takes over, straight from Section 2 to the rule's section, with nothing between.
  await page.evaluate(() => {
    const w = window as unknown as { __names: string[]; __rec: boolean };
    w.__names = [];
    w.__rec = true;
    const tick = () => {
      if (!w.__rec) return;
      const name = document.querySelector(".breadcrumb-title")?.textContent ?? "";
      if (name !== w.__names[w.__names.length - 1]) w.__names.push(name);
      requestAnimationFrame(tick);
    };
    tick();
  });
  const box = await scroller.boundingBox();
  await page.mouse.move(box!.x + box!.width / 2, box!.y + box!.height / 2);
  await page.mouse.wheel(0, 40);
  await page.waitForTimeout(600);
  const rule = await ruleSection(page);
  expect(rule).not.toBe("Section 2");
  await expect(page.locator(".breadcrumb-title")).toHaveText(rule);
  const names = await page.evaluate(() => {
    const w = window as unknown as { __names: string[]; __rec: boolean };
    w.__rec = false;
    return w.__names;
  });
  expect(names).toEqual(["Section 2", rule]);
});

test("a clicked section is not named once it has left the view, however the view was moved", async ({ page }) => {
  test.setTimeout(120_000);
  await page.setViewportSize({ width: 1240, height: 840 });
  await seedSections(page, { count: 12, scroll: true, blocks });
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2$/ }).click();
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 2");
  await page.waitForTimeout(700); // past the reveal and the 400 ms that count as the reader's own input
  // What an overlay scroll bar does: the view moves and no press, wheel or key reaches the page.
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight / 2; });
  await expect(page.locator(".breadcrumb-title")).not.toHaveText("Section 2");
  await expect(page.locator(".sidebar .entry-row.selected")).not.toContainText("Section 2");
  // Back again the same way, Section 2 low in the view: the reader left it, so the top third names the section.
  await page.waitForTimeout(400);
  await page.locator(".writer-scroll").evaluate((el) => {
    const two = el.querySelectorAll<HTMLElement>(".section-scroll > .section-slot")[1];
    el.scrollTop += two.getBoundingClientRect().top - el.getBoundingClientRect().top - el.clientHeight * 0.6;
  });
  const rule = await ruleSection(page);
  expect(rule).toBe("Section 1");
  await expect(page.locator(".breadcrumb-title")).toHaveText(rule);
  await page.waitForTimeout(400);
  await expect(page.locator(".breadcrumb-title")).toHaveText(rule);
});

// SC-11b, third look: the clicked section's name, frame by frame, while sections load and while momentum is undone.
const mixedBlocks = (i: number) => Array.from({ length: i % 7 === 3 ? 6 : 1 }, (_, k) => ({
  type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} text ${k}. ` + "The quiet river runs past the old town and on. ".repeat(i % 7 === 3 ? 12 : 0) }],
}));

async function openContinuous(page: Page) {
  await page.setViewportSize({ width: 1240, height: 840 });
  await seedSections(page, { count: 40, scroll: true, blocks: mixedBlocks });
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.pageLayout = { ...p.pageLayout, mode: "continuous", zoom: 100 };
    localStorage.setItem(key, JSON.stringify(p));
  });
  await page.reload();
  await expect(page.getByRole("textbox", { name: /Writing editor/ }).first()).toBeVisible({ timeout: 60_000 });
}

/** Every name the top bar shows, and every lit line, from the next click until the function it returns is called. */
async function recordNames(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as { __seen: string[]; __rec: boolean };
    w.__seen = [];
    w.__rec = true;
    // From the click on: momentum may have carried the view past the clicked section before it.
    document.addEventListener("click", () => { w.__seen = []; }, { capture: true, once: true });
    const tick = () => {
      if (!w.__rec) return;
      const line = document.querySelector('.sidebar .spy-line[data-state="active"]')?.getAttribute("data-row-id")?.slice(-2);
      const seen = `${document.querySelector(".breadcrumb-title")?.textContent} / ${Number(line)}`;
      if (seen !== w.__seen[w.__seen.length - 1]) w.__seen.push(seen);
      requestAnimationFrame(tick);
    };
    tick();
  });
  return () => page.evaluate(() => {
    const w = window as unknown as { __seen: string[]; __rec: boolean };
    w.__rec = false;
    return w.__seen;
  });
}
const rowNamed = (page: Page, n: number) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^Section ${n}$`) });
const topOf = (page: Page, n: number) => page.locator(".writer-scroll").evaluate((el, n) =>
  el.querySelectorAll(".section-scroll > .section-slot")[n - 1].getBoundingClientRect().top - el.getBoundingClientRect().top, n);

for (const slow of [false, true]) {
  test(`a short section clicked far away is the only one named while the sections around it load${slow ? ", each load holding the page 300 ms" : ""}`, async ({ page }) => {
    test.setTimeout(120_000);
    await openContinuous(page);
    if (slow) await page.evaluate(() => {
      new MutationObserver((records) => {
        const loaded = records.some((r) => [...r.addedNodes].some((n) => n instanceof HTMLElement && (n.matches(".ProseMirror") || !!n.querySelector(".ProseMirror"))));
        const from = performance.now();
        while (loaded && performance.now() - from < 300) { /* held */ }
      }).observe(document.querySelector(".section-scroll")!, { childList: true, subtree: true });
    });
    const stop = await recordNames(page);
    await rowNamed(page, 30).click();
    await page.waitForTimeout(4000);
    const seen = await stop();
    expect(Math.abs(await topOf(page, 30))).toBeLessThanOrEqual(2);
    // The name and the line change in one commit or in two frames; from Section 30's name on nothing else is named.
    const first = seen.findIndex((s) => s.startsWith("Section 30 "));
    expect(first).toBeGreaterThanOrEqual(0);
    expect(seen.slice(first).filter((s) => !s.startsWith("Section 30 "))).toEqual([]);
    expect(seen[seen.length - 1]).toBe("Section 30 / 30");
  });
}

test("a short section clicked while trackpad momentum still arrives is the only one named; the reader's next wheel ends that", async ({ page }) => {
  test.setTimeout(120_000);
  await openContinuous(page);
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const w = window as unknown as { __done: boolean };
    const scroller = document.querySelector<HTMLElement>(".writer-scroll")!;
    let size = 160;
    let at = performance.now();
    let left = 60;
    const step = () => {
      if (!left--) { w.__done = true; return; }
      const event = new WheelEvent("wheel", { deltaY: size, bubbles: true, cancelable: true });
      Object.defineProperty(event, "timeStamp", { value: at });
      scroller.dispatchEvent(event);
      scroller.scrollTop += size;
      size *= 0.97;
      at += 16;
      window.setTimeout(step, 16);
    };
    step();
  });
  await page.waitForTimeout(200);
  const stop = await recordNames(page);
  await rowNamed(page, 9).click();
  await page.waitForFunction(() => (window as unknown as { __done: boolean }).__done);
  await page.waitForTimeout(1000);
  const seen = await stop();
  expect(Math.abs(await topOf(page, 9)), "the window keeps Section 9 at the top").toBeLessThanOrEqual(2);
  const first = seen.findIndex((s) => s.startsWith("Section 9 "));
  expect(first).toBeGreaterThanOrEqual(0);
  expect(seen.slice(first).filter((s) => !s.startsWith("Section 9 "))).toEqual([]);
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 30);
  await expect(page.locator(".breadcrumb-title")).not.toHaveText("Section 9");
});
