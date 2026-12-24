import { expect, test, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { goToComments } from "./helpers/goToComments";

const footnote = "00000000-0000-4000-9000-000000000025";
const editor = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });
const row = (page: Page, n: number) => page.locator('.sidebar-group[data-group="manuscript"] .entry-main')
  .filter({ hasText: new RegExp(`^Section ${n}$`) });
const selected = (page: Page) => page.evaluate(() => window.getSelection()?.toString() ?? "");
const top = (page: Page, id: string) => page.evaluate((entryId) => {
  const scroller = document.querySelector(".writer-scroll")!;
  const slot = document.querySelector(`.section-slot[data-entry="${entryId}"]`)!;
  return slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
}, id);
const openComments = async (page: Page) => {
  await goToComments(page);
};
async function selectText(page: Page, n: number) {
  await editor(page, n).locator("p").first().click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(() => selected(page)).toContain(`Section ${n} body text.`);
}
async function commentOn(page: Page, n: number) {
  await selectText(page, n);
  await page.getByRole("button", { name: "Comment on selection" }).click();
  await page.getByLabel("Comment", { exact: true }).fill("A passage to revisit");
  await page.getByRole("button", { name: "Save", exact: true }).click();
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(180_000);
  page.setDefaultTimeout(12000);
  await page.setViewportSize({ width: 2560, height: 1415 });
});

test("a rail line brings Section 30 to the top with the caret at its start", async ({ page }) => {
  const ids = await seedSections(page, { count: 40, scroll: true });
  await editor(page, 1).click();
  await page.getByRole("button", { name: "Go to Section 30", exact: true }).click();
  await expect(editor(page, 30)).toBeFocused();
  await expect.poll(() => top(page, ids[29]).then(Math.abs)).toBeLessThanOrEqual(2);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 30");
  expect(await editor(page, 30).evaluate((el) => {
    const view = (el as unknown as { editor: { state: { selection: { from: number; empty: boolean } } } }).editor;
    return { from: view.state.selection.from, empty: view.state.selection.empty };
  })).toEqual({ from: 1, empty: true });
});

test("Research Go to selects the marker in Section 25 and typing returns there", async ({ page }) => {
  const ids = await seedSections(page, {
    count: 40, scroll: true,
    blocks: (i) => [{ type: "paragraph", content: [
      { type: "text", text: `Section ${i + 1} body text.` },
      ...(i === 24 ? [{ type: "footnoteReference", attrs: { id: footnote } }] : []),
    ] }],
  });
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = { sources: [], notes: [], footnotes: [{ id, text: "A distant note" }] };
    localStorage.setItem(key, JSON.stringify(p));
  }, footnote);
  await page.reload();
  await expect(editor(page, 1)).toBeVisible();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await page.locator(".footnote-item").filter({ hasText: "A distant note" }).getByRole("button", { name: "Go to", exact: true }).click();
  await expect(editor(page, 25)).toBeFocused();
  await expect.poll(() => top(page, ids[24]).then(Math.abs)).toBeLessThanOrEqual(2);
  await expect.poll(() => editor(page, 25).evaluate((el) => {
    const view = (el as unknown as { editor: { state: { selection: { node?: { attrs: { id?: string } } } } } }).editor;
    return view.state.selection.node?.attrs.id;
  })).toBe(footnote);
  await page.getByRole("button", { name: "Close research" }).click();
  await page.keyboard.press("ArrowRight");
  await page.keyboard.insertText(" Continued");
  await expect(editor(page, 25)).toContainText("Continued");
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 25");
});

test("a comment's Go to passage selects its text in the right section", async ({ page }) => {
  await seedSections(page, { count: 40, scroll: true });
  await row(page, 25).click();
  await commentOn(page, 25);
  await row(page, 2).click();
  await openComments(page);
  await page.locator("article.feature-item").filter({ hasText: "A passage to revisit" })
    .getByRole("button", { name: "Go to passage" }).click();
  await expect(editor(page, 25)).toBeFocused();
  await expect.poll(() => selected(page)).toBe("Section 25 body text.");
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 25");
});

test("Projects text search opens the found section with its match selected", async ({ page }) => {
  const ids = await seedSections(page, { count: 40, scroll: true });
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Search projects", exact: true }).click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("Section 35 body text.");
  await page.getByRole("button", { name: "Open Section 35 in Scroll trial" }).click();
  const find = page.getByRole("search", { name: "Find in this section" }).getByRole("textbox", { name: "Find" });
  await expect(find).toHaveValue("Section 35 body text.");
  await expect(editor(page, 35).locator(".find-current")).toHaveText("Section 35 body text.");
  await expect.poll(() => top(page, ids[34]).then(Math.abs)).toBeLessThanOrEqual(2);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 35");
});

test("Find in Section 3 searches only its caret's section", async ({ page }) => {
  await seedSections(page, { count: 40, scroll: true });
  await row(page, 3).click();
  await expect(editor(page, 3)).toBeFocused();
  await page.keyboard.press("ControlOrMeta+f");
  const find = page.getByRole("search", { name: "Find in this section" }).getByRole("textbox", { name: "Find" });
  await find.fill("body text");
  await expect(editor(page, 3).locator(".find-current")).toHaveText("body text");
  await expect(page.locator(".section-scroll .find-match")).toHaveCount(1);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 3");
});

for (const palette of ["plain", "color"] as const) test(`reattachment reaches the comment's live section and attaches its new selection (${palette})`, async ({ page, browserName }, testInfo) => {
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab"; // WebKit's plain Tab skips buttons
  await page.addInitScript((value) => localStorage.setItem("folio.workspace.appearance", JSON.stringify({ palette: value })), palette);
  const ids = await seedSections(page, { count: 40, scroll: true });
  if (palette === "color") await expect(page.locator("html")).toHaveAttribute("data-palette", "color");
  else await expect(page.locator("html")).not.toHaveAttribute("data-palette", "color");
  await row(page, 25).click();
  await commentOn(page, 25);
  await selectText(page, 25);
  await page.keyboard.press("Backspace");
  await page.keyboard.insertText("New passage");
  // A5: Reattach, like a row, goes back to the line left there (noted after 150 ms at rest). Its banner makes the view
  // shorter, and the line keeps its share of the height.
  const firstLine = () => editor(page, 25).locator("p").first().evaluate((p) => {
    const view = p.closest<HTMLElement>(".writer-scroll")!;
    return { y: p.getBoundingClientRect().top - view.getBoundingClientRect().top, height: view.clientHeight };
  });
  await page.waitForTimeout(400);
  const left = await firstLine();
  await row(page, 2).click();
  await openComments(page);
  const comment = page.locator("article.feature-item").filter({ hasText: "A passage to revisit" });
  await expect(comment).toContainText("Detached from text");
  await comment.getByRole("button", { name: "Reattach to selection" }).click();
  const banner = page.getByRole("region", { name: "Reattach comment" });
  await expect(banner).toBeVisible();
  await expect(editor(page, 25)).toBeFocused();
  await expect.poll(() => firstLine().then((now) => Math.abs(now.y - left.y * now.height / left.height))).toBeLessThanOrEqual(2);
  for (const size of [{ width: 2560, height: 1415 }, { width: 1240, height: 840 }, { width: 862, height: 682 }, { width: 850, height: 600 }]) {
    await page.setViewportSize(size);
    await page.evaluate(() => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "no-preference" });
      const cancel = banner.getByRole("button", { name: "Cancel reattachment" });
      const shot = (state: string) => page.screenshot({
        animations: "disabled",
        path: testInfo.outputPath(`sc16-reattach-${size.width}x${size.height}-${palette}-${scheme}-${state}.png`),
      });
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.mouse.move(size.width - 20, size.height - 20);
      await shot("rest");
      await cancel.hover();
      await shot("hover");
      await page.mouse.move(size.width - 20, size.height - 20);
      await cancel.focus();
      await page.keyboard.press(tab);
      await page.keyboard.press(`Shift+${tab}`);
      await expect(cancel).toBeFocused();
      await shot("focus");
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
      await shot("reduce-motion");
    }
  }
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 2560, height: 1415 });
  await row(page, 24).click();
  await expect(editor(page, 25)).toBeVisible();
  await expect(banner).toBeVisible();
  await row(page, 25).click();
  await editor(page, 25).click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(() => selected(page).then((s) => s.trim())).toBe("New passage"); // WebKit adds a line break
  await banner.getByRole("button", { name: "Attach comment to selection" }).click();
  await expect(banner).toHaveCount(0);
  await expect(comment).not.toContainText("Detached from text");
});

test("Research Go to keeps a deep footnote visible in a long section", async ({ page }) => {
  await seedSections(page, {
    count: 40, scroll: true,
    blocks: (i) => i === 24
      ? Array.from({ length: 45 }, (_, j) => ({ type: "paragraph", content: [
          { type: "text", text: `Paragraph ${j + 1} of the long section.` },
          ...(j === 44 ? [{ type: "footnoteReference", attrs: { id: footnote } }] : []),
        ] }))
      : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }],
  });
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = { sources: [], notes: [], footnotes: [{ id, text: "A deep note" }] };
    localStorage.setItem(key, JSON.stringify(p));
  }, footnote);
  await page.reload();
  await expect(editor(page, 1)).toBeVisible();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  await page.evaluate(() => {
    const scroller = document.querySelector(".writer-scroll")!;
    const samples: number[] = [];
    (window as unknown as { __scrollSamples: number[] }).__scrollSamples = samples;
    const end = performance.now() + 1500;
    const tick = () => { samples.push(scroller.scrollTop); if (performance.now() < end) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await page.locator(".footnote-item").filter({ hasText: "A deep note" }).getByRole("button", { name: "Go to", exact: true }).click();
  await expect(editor(page, 25)).toBeFocused();
  const marker = editor(page, 25).locator(`[data-footnote-id="${footnote}"]`);
  await page.waitForTimeout(600);
  const samples = await page.evaluate(() => (window as unknown as { __scrollSamples: number[] }).__scrollSamples);
  const landed = samples.filter((position) => position > 1000);
  expect(landed.length).toBeGreaterThan(0);
  expect(Math.max(...landed) - Math.min(...landed)).toBeLessThanOrEqual(2);
  await expect.poll(() => editor(page, 25).evaluate((el) => {
    const view = (el as unknown as { editor: { state: { selection: { node?: { attrs: { id?: string } } } } } }).editor;
    return view.state.selection.node?.attrs.id;
  })).toBe(footnote);
  await expect.poll(() => marker.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const view = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    return r.top >= view.top && r.bottom <= view.bottom;
  })).toBe(true);
});

test("Projects search keeps a deep match visible in a long section", async ({ page }) => {
  await seedSections(page, {
    count: 40, scroll: true,
    blocks: (i) => i === 34
      ? Array.from({ length: 45 }, (_, j) => ({ type: "paragraph", content: [
          { type: "text", text: j === 44 ? "A unique distant match" : "Another paragraph of the long section." },
        ] }))
      : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }],
  });
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.getByRole("button", { name: "Search projects", exact: true }).click();
  await page.getByRole("searchbox", { name: "Filter projects by title" }).fill("A unique distant match");
  await page.getByRole("button", { name: "Open Section 35 in Scroll trial" }).click();
  const match = editor(page, 35).locator(".find-current");
  await expect(match).toHaveText("A unique distant match");
  await expect.poll(() => match.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const view = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    return r.top >= view.top && r.bottom <= view.bottom;
  })).toBe(true);
});

// Repair (T1061), finding 1: the sidebar's "Find in project" hit asks for Find and then selects the row; the row's own
// reveal of the same section must not drop the Find (ruling 1). Short and deep match.
for (const deep of [false, true]) test(`the sidebar's Find in project hit opens Find on its match in Section 35 (${deep ? "deep" : "short"})`, async ({ page }) => {
  const ids = await seedSections(page, {
    count: 40, scroll: true,
    blocks: (i) => deep && i === 34
      ? Array.from({ length: 45 }, (_, j) => ({ type: "paragraph", content: [
          { type: "text", text: j === 43 ? "A unique distant match" : `Paragraph ${j + 1} of the long section.` },
        ] }))
      : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }],
  });
  const query = deep ? "unique distant" : "Section 35 body";
  await row(page, 2).click();
  await page.getByRole("textbox", { name: "Search project" }).fill(query);
  await page.locator(".find-hits .find-hit", { hasText: "Section 35" }).click();
  const find = page.getByRole("search", { name: "Find in this section" }).getByRole("textbox", { name: "Find" });
  await expect(find).toHaveValue(query);
  const match = editor(page, 35).locator(".find-current");
  await expect(match).toHaveCount(1);
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 35");
  if (!deep) await expect.poll(() => top(page, ids[34]).then(Math.abs)).toBeLessThanOrEqual(2);
  await expect.poll(() => match.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const view = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    return r.top >= view.top && r.bottom <= view.bottom;
  })).toBe(true);
});

// Repair (T1061), finding 2: Attach takes the comment's section's selection, so it is offered only while the caret is
// in that section.
test("reattachment: Attach is off while the caret is in another section and takes the new selection in its own", async ({ page }) => {
  await seedSections(page, { count: 40, scroll: true });
  await row(page, 25).click();
  await commentOn(page, 25);
  await selectText(page, 25);
  await page.keyboard.press("Backspace");
  await page.keyboard.insertText("New passage words here");
  await row(page, 2).click();
  await openComments(page);
  const comment = page.locator("article.feature-item").filter({ hasText: "A passage to revisit" });
  await comment.getByRole("button", { name: "Reattach to selection" }).click();
  const banner = page.getByRole("region", { name: "Reattach comment" });
  const attach = banner.getByRole("button", { name: "Attach comment to selection" });
  await expect(banner).toBeVisible();
  await editor(page, 25).locator("p").first().dblclick({ position: { x: 10, y: 8 } });
  await expect.poll(() => selected(page)).toBe("New");
  await expect(attach).toBeEnabled();
  await editor(page, 24).locator("p").first().dblclick({ position: { x: 10, y: 8 } });
  await expect.poll(() => selected(page)).toBe("Section");
  await expect(editor(page, 24)).toBeFocused();
  await expect(attach).toBeDisabled();
  await editor(page, 25).locator("p").first().click();
  await page.keyboard.press("ControlOrMeta+a");
  await expect.poll(() => selected(page).then((s) => s.trim())).toBe("New passage words here"); // WebKit adds a line break
  await expect(attach).toBeEnabled();
  await attach.click();
  await expect(banner).toHaveCount(0);
  await expect(comment).not.toContainText("Detached from text");
  await expect.poll(() => page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    return (p.annotations ?? []).map((a: { entryId: string; quote: string }) => `${a.entryId.slice(-2)}:${a.quote}`);
  })).toEqual(["25:New passage words here"]);
});

// Repair (T1061), finding 3: a jump made while the view is still moving (SC-23b's hold) keeps its selection in view.
test("Research Go to made while the view is still moving keeps a deep footnote in view", async ({ page }) => {
  await seedSections(page, {
    count: 40, scroll: true,
    blocks: (i) => i === 24
      ? Array.from({ length: 45 }, (_, j) => ({ type: "paragraph", content: [
          { type: "text", text: `Paragraph ${j + 1} of the long section.` },
          ...(j === 44 ? [{ type: "footnoteReference", attrs: { id: footnote } }] : []),
        ] }))
      : [{ type: "paragraph", content: [{ type: "text", text: `Section ${i + 1} body text.` }] }],
  });
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = { sources: [], notes: [], footnotes: [{ id, text: "A deep note" }] };
    localStorage.setItem(key, JSON.stringify(p));
  }, footnote);
  await page.reload();
  await expect(editor(page, 1)).toBeVisible();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  const goTo = page.locator(".footnote-item").filter({ hasText: "A deep note" }).getByRole("button", { name: "Go to", exact: true });
  await goTo.scrollIntoViewIfNeeded();
  // A scroll still coasting (not the window's own) when the jump lands: 4 px a frame for 1.5 s.
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".writer-scroll")!;
    const end = performance.now() + 1500;
    const tick = () => { el.scrollTop += 4; if (performance.now() < end) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
  });
  await page.waitForTimeout(150);
  await goTo.click();
  await expect(editor(page, 25)).toBeFocused();
  const markerInView = () => page.evaluate((id) => {
    const r = document.querySelector(`[data-footnote-id="${id}"]`)!.getBoundingClientRect();
    const v = document.querySelector(".writer-scroll")!.getBoundingClientRect();
    return r.top >= v.top && r.bottom <= v.bottom ? "in" : `out top=${Math.round(r.top - v.top)} h=${Math.round(v.height)}`;
  }, footnote);
  const frames = (n: number) => page.evaluate((count) => new Promise<void>((resolve) => {
    let k = 0;
    const tick = () => (++k >= count ? resolve() : requestAnimationFrame(tick));
    requestAnimationFrame(tick);
  }), n);
  await frames(20);
  expect(await markerInView()).toBe("in");
  await page.waitForTimeout(1800); // the coasting scroll has ended and the hold with it
  expect(await markerInView()).toBe("in");
  await expect(page.locator(".breadcrumb-title")).toHaveText("Section 25");
});

// Repair (T1061), ruling 4: every editor remounts (an Undo from the notice) while a jump is still waiting; the jump is
// asked again of the new editors and still selects its marker.
test("Research Go to survives a remount of every editor made while it waits", async ({ page }) => {
  const ids = await seedSections(page, {
    count: 40, scroll: true,
    blocks: (i) => [{ type: "paragraph", content: [
      { type: "text", text: `Section ${i + 1} body text.` },
      ...(i === 24 ? [{ type: "footnoteReference", attrs: { id: footnote } }] : []),
    ] }],
  });
  await page.evaluate((id) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.research = { sources: [], notes: [], footnotes: [{ id, text: "A distant note" }] };
    localStorage.setItem(key, JSON.stringify(p));
  }, footnote);
  await page.reload();
  await expect(editor(page, 1)).toBeVisible();
  await row(page, 10).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
  await expect(row(page, 10)).toHaveCount(0);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await page.getByRole("button", { name: "Notes", exact: true }).click();
  const goTo = page.locator(".footnote-item").filter({ hasText: "A distant note" }).getByRole("button", { name: "Go to", exact: true });
  await expect(goTo).toBeVisible();
  // Go to, and in the same task the notice's Undo, which remounts every editor before the jump can finish.
  await page.evaluate(() => {
    const go = [...document.querySelectorAll<HTMLButtonElement>(".footnote-item button")].find((b) => b.textContent?.trim() === "Go to")!;
    const undo = [...document.querySelectorAll<HTMLButtonElement>(".notice button")].find((b) => b.textContent?.trim() === "Undo")!;
    go.click();
    undo.click();
  });
  await expect(row(page, 10)).toHaveCount(1);
  await expect(editor(page, 25)).toBeFocused();
  await expect.poll(() => top(page, ids[24]).then(Math.abs)).toBeLessThanOrEqual(2);
  await expect.poll(() => editor(page, 25).evaluate((el) => {
    const view = (el as unknown as { editor: { state: { selection: { node?: { attrs: { id?: string } } } } } }).editor;
    return view.state.selection.node?.attrs.id;
  })).toBe(footnote);
});
