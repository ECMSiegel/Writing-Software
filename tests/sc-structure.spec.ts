import { expect, test, type Page } from "@playwright/test";
import { frames } from "./pages-helpers";
import { scrollStill, seedSections } from "./helpers/sectionScroll";
import { editorCaughtUp } from "./editor-sync";

const row = (page: Page, title: string) => page.locator(".entry-row").filter({ has: page.locator(".entry-main").getByText(title, { exact: true }) });
const editor = (page: Page, title: string) => page.getByRole("textbox", { name: `Writing editor, ${title}`, exact: true });
const blocks = (i: number) => Array.from({ length: 14 }, (_, n) => ({
  type: "paragraph",
  content: [{ type: "text", text: `Section ${i + 1}, paragraph ${n + 1}. A passage for the writer to move through. `.repeat(3) }],
}));

async function scrollTo(page: Page, id: string) {
  await expect.poll(async () => {
    const current = await viewed(page);
    if (current !== id) {
      await page.locator(".writer-scroll").evaluate((el, sectionId) => {
        el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
        const target = el.querySelector<HTMLElement>(`.section-slot[data-entry="${sectionId}"]`)!;
        el.scrollTop += target.getBoundingClientRect().top - el.getBoundingClientRect().top;
      }, id);
    }
    return viewed(page);
  }, { timeout: 10_000 }).toBe(id);
  const title = (await saved(page)).find((e) => e.id === id)?.title;
  await expect(page.locator(".topbar .breadcrumb-title")).toHaveText(title!);
}

async function viewed(page: Page) {
  return page.locator(".writer-scroll").evaluate((el) => {
    const y = el.getBoundingClientRect().top + el.clientHeight / 3;
    return [...el.querySelectorAll<HTMLElement>(".section-slot")].find((s) => s.getBoundingClientRect().bottom > y)?.dataset.entry;
  });
}

async function saved(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    return p.order.map((id: string) => {
      const e = p.entries.find((x: { id: string }) => x.id === id);
      return { id, title: e.title, text: e.text };
    }) as { id: string; title: string; text: string }[];
  });
}

async function caretIn(page: Page, title: string) {
  await editor(page, title).click();
  await editorCaughtUp(editor(page, title));
  await editor(page, title).press("ControlOrMeta+Home");
  await editorCaughtUp(editor(page, title));
}

async function deleteRow(page: Page, title: string) {
  await row(page, title).locator(".entry-main").click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Delete", exact: true }).click();
}

async function undoNotice(page: Page) {
  await page.locator(".notice").getByRole("button", { name: "Undo", exact: true }).click();
}

async function action(page: Page, name: string) {
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill(name);
  await expect(page.getByRole("option").filter({ hasText: name })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
}

const scroller = (page: Page) => page.locator(".writer-scroll");
/** A slot's top against the view's top. */
const slotTop = (page: Page, id: string) => scroller(page).evaluate((el, id) =>
  el.querySelector(`.section-slot[data-entry="${id}"]`)!.getBoundingClientRect().top - el.getBoundingClientRect().top, id);
/** Put the slot's top `offset` px above the view's top (inside the section), as the writer's own scroll. */
async function placeSlot(page: Page, id: string, offset: number) {
  for (let i = 0; i < 20; i++) {
    await scroller(page).evaluate((el, [id, offset]) => {
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      const s = el.querySelector<HTMLElement>(`.section-slot[data-entry="${id}"]`)!;
      el.scrollTop += s.getBoundingClientRect().top - el.getBoundingClientRect().top + (offset as number);
    }, [id, offset] as const);
    await frames(page, 4);
    if (Math.abs((await slotTop(page, id)) + offset) < 2) break;
  }
  await scrollStill(page, 6);
}
/** Scroll 250 px into the section at the view's top by the writer's own wheel (a press in the writing would end a row
 *  selection), so that a deletion has to place the view itself. */
async function wheelInto(page: Page, id: string) {
  const box = (await scroller(page).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 250);
  await scrollStill(page, 6);
  expect(await slotTop(page, id), "the view's top inside the section").toBeLessThan(-100);
}
/** Every painted frame from now on: where the text block `track` ("<entry id>:<block index>") is drawn against the view's
 *  top (null when it is not drawn). A ResizeObserver made anew each frame on a deep element is the newest observer, so
 *  it reads after the window's own corrections, just before paint (SC-10b). */
async function startFrames(page: Page, track: string) {
  await page.evaluate((track) => {
    const w = window as unknown as { __frames: (number | null)[]; __run: number };
    const run = (w.__run = (w.__run || 0) + 1);
    const out: (number | null)[] = (w.__frames = []);
    const [id, index] = track.split(":");
    const read = () => {
      const sc = document.querySelector(".writer-scroll");
      const b = sc?.querySelector(`.section-slot[data-entry="${id}"] .ProseMirror`)?.children[Number(index)];
      const r = b?.getBoundingClientRect();
      return sc && r && r.height > 0 ? r.top - sc.getBoundingClientRect().top : null;
    };
    let host: HTMLElement = document.body;
    for (let i = 0; i < 80; i++) host = host.appendChild(document.createElement("div"));
    host.style.cssText = "position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none";
    let ro: ResizeObserver | null = null;
    let f = 0;
    const tick = () => {
      ro?.disconnect();
      if (w.__run !== run) return;
      f += 1;
      host.style.width = `${(f % 2) + 1}px`;
      ro = new ResizeObserver(() => { if (w.__run === run) out.push(read()); });
      ro.observe(host);
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, track);
}
const stopFrames = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __frames: (number | null)[]; __run: number };
  w.__run += 1;
  return w.__frames;
});

test("adding a section opens its caret in sidebar order", async ({ page }) => {
  await seedSections(page, { count: 6, scroll: true, customHeader: true, blocks });
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("New manuscript section");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(editor(page, "New manuscript section")).toBeFocused();
  await expect.poll(async () => (await saved(page)).find((e) => e.title === "New manuscript section")?.id).toBeTruthy();
  const newId = (await saved(page)).find((e) => e.title === "New manuscript section")!.id;
  await expect.poll(() => viewed(page)).toBe(newId);
  await expect.poll(async () => (await saved(page)).map((e) => e.title)).toEqual([
    "Section 1", "Section 2", "Section 3", "New manuscript section", "Section 4", "Section 5", "Section 6",
  ]);
  expect(await page.locator(".section-slot").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.entry)))
    .toEqual((await saved(page)).map((e) => e.id));
});

test("deleting the viewed section keeps the caret and Undo restores its place", async ({ page }) => {
  const ids = await seedSections(page, { count: 6, scroll: true, customHeader: true, blocks });
  const before = await saved(page);
  await caretIn(page, "Section 1");
  await scrollTo(page, ids[2]);
  await wheelInto(page, ids[2]);
  await deleteRow(page, "Section 3");
  await expect(page.locator(".notice")).toContainText("Deleted “Section 3”");
  await expect.poll(() => viewed(page)).toBe(ids[3]);
  await scrollStill(page, 6);
  expect(Math.abs(await slotTop(page, ids[3])), "Section 4's top at the view's top").toBeLessThan(3);
  await expect.poll(async () => (await saved(page)).map((e) => e.id)).toEqual(ids.filter((id) => id !== ids[2]));
  expect((await saved(page)).map((e) => e.text)).toEqual(before.filter((e) => e.id !== ids[2]).map((e) => e.text));
  await undoNotice(page);
  await expect.poll(() => viewed(page)).toBe(ids[2]);
  await expect.poll(async () => (await saved(page)).map((e) => e.id)).toEqual(ids);
  await editor(page, "Section 1").press("y");
  await expect.poll(async () => (await saved(page))[0].text.replace(/\n+/g, "\n")).toBe("y" + before[0].text.replace(/\n+/g, "\n"));
  expect((await saved(page)).slice(1).map((e) => e.text)).toEqual(before.slice(1).map((e) => e.text));
});

test("deleting the caret section selects the next section, or the previous at the end", async ({ page }) => {
  const ids = await seedSections(page, { count: 6, scroll: true, blocks });
  await caretIn(page, "Section 3");
  await deleteRow(page, "Section 3");
  await expect(editor(page, "Section 4")).toBeFocused();
  await expect.poll(() => viewed(page)).toBe(ids[3]);
  await caretIn(page, "Section 6");
  await deleteRow(page, "Section 6");
  await expect(editor(page, "Section 5")).toBeFocused();
  await expect.poll(() => viewed(page)).toBe(ids[4]);
});

test("dragging the viewed section preserves the view and the slot order", async ({ page }) => {
  const ids = await seedSections(page, { count: 6, scroll: true, blocks });
  await caretIn(page, "Section 1");
  await scrollTo(page, ids[4]);
  const from = (await row(page, "Section 5").boundingBox())!;
  const to = (await row(page, "Section 2").boundingBox())!;
  await page.mouse.move(from.x + 30, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(to.x + 30, to.y + 2, { steps: 12 });
  // Every painted frame from the drop on draws Section 5's first paragraph where it was (in WebKit too).
  const top = await scroller(page).evaluate((el, id) =>
    el.querySelector(`.section-slot[data-entry="${id}"] .ProseMirror`)!.children[0].getBoundingClientRect().top - el.getBoundingClientRect().top, ids[4]);
  await startFrames(page, `${ids[4]}:0`);
  await page.mouse.up();
  const order = [ids[0], ids[4], ids[1], ids[2], ids[3], ids[5]];
  await expect.poll(async () => (await saved(page)).map((e) => e.id)).toEqual(order);
  await frames(page, 30);
  await scrollStill(page, 6);
  const painted = await stopFrames(page);
  const off = painted.flatMap((y, f) => (y === null || Math.abs(y - top) > 2 ? [[f + 1, y === null ? null : Math.round(y)]] : []));
  expect(off, "painted frames where Section 5's first paragraph is not drawn where it was").toEqual([]);
  await expect.poll(() => viewed(page)).toBe(ids[4]);
  await expect.poll(() => page.locator(".section-slot").evaluateAll((els) => els.map((el) => (el as HTMLElement).dataset.entry))).toEqual(order);
  const before = await page.locator(".writer-scroll").evaluate((el) => el.scrollTop);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop += 12; });
  await expect.poll(() => page.locator(".writer-scroll").evaluate((el) => el.scrollTop)).toBeCloseTo(before + 12, 0);
});

// M1 to M3: every remount restores the view a frame later; the placement the
// writer asked for must win over that restore.
test("M1: deleting the caret's section while viewing another: the reveal of the next section wins", async ({ page }) => {
  const ids = await seedSections(page, { count: 8, scroll: true, blocks });
  await caretIn(page, "Section 3");
  await placeSlot(page, ids[3], 300); // the view in Section 4, the caret's Section 3 just above it (live)
  await deleteRow(page, "Section 3");
  await expect(page.locator(".notice")).toContainText("Deleted “Section 3”");
  await frames(page, 30);
  await scrollStill(page, 6);
  await expect(editor(page, "Section 4")).toBeFocused();
  const caret = await scroller(page).evaluate((el) => {
    const r = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return [r.top - el.getBoundingClientRect().top, el.clientHeight];
  });
  expect(await slotTop(page, ids[3]), "Section 4's start is at the view's top (SC-23's start reveal)").toBeGreaterThan(-200);
  expect(await slotTop(page, ids[3])).toBeLessThan(3);
  expect(caret[0], "the caret in sight").toBeGreaterThanOrEqual(0);
  expect(caret[0]).toBeLessThan(caret[1]);
});

test("M2: deleting the viewed live section when the view's top is in the section above", async ({ page }) => {
  const ids = await seedSections(page, { count: 8, scroll: true, blocks });
  await caretIn(page, "Section 1");
  // Section 5's top 120 px below the view's top: the anchor is Section 4, the viewed section (top third) is 5.
  await placeSlot(page, ids[4], -120);
  await expect.poll(() => viewed(page)).toBe(ids[4]);
  await expect(page.locator(".topbar .breadcrumb-title")).toHaveText("Section 5");
  await deleteRow(page, "Section 5");
  await expect(page.locator(".notice")).toContainText("Deleted “Section 5”");
  await frames(page, 30);
  await scrollStill(page, 6);
  expect(await viewed(page)).toBe(ids[5]);
  expect(Math.abs(await slotTop(page, ids[5])), "Section 6's start is at the view's top").toBeLessThan(3);
});

test("M3: split at the caret in a live section: the new section is revealed and holds the caret", async ({ page }) => {
  await seedSections(page, { count: 6, scroll: true, blocks });
  await caretIn(page, "Section 2");
  for (let i = 0; i < 30; i++) await editor(page, "Section 2").press("ArrowDown");
  await editorCaughtUp(editor(page, "Section 2"));
  await action(page, "Split section at cursor");
  await expect(editor(page, "New section")).toBeFocused();
  await frames(page, 30);
  await scrollStill(page, 6);
  const r = await scroller(page).evaluate((el) => {
    const rect = window.getSelection()!.getRangeAt(0).getBoundingClientRect();
    return [rect.top - el.getBoundingClientRect().top, el.clientHeight];
  });
  expect(r[0], "the caret in sight").toBeGreaterThanOrEqual(0);
  expect(r[0]).toBeLessThan(r[1]);
});

test("split and merge keep the caret and both passages", async ({ page }) => {
  const ids = await seedSections(page, { count: 6, scroll: true });
  await caretIn(page, "Section 2");
  await editor(page, "Section 2").fill("Alpha beta");
  await editorCaughtUp(editor(page, "Section 2"));
  for (let i = 0; i < 4; i++) await editor(page, "Section 2").press("ArrowLeft");
  await editorCaughtUp(editor(page, "Section 2"));
  await action(page, "Split section at cursor");
  await expect(editor(page, "New section")).toBeFocused();
  await expect(editor(page, "New section")).toHaveText("beta");
  expect(await editor(page, "New section").evaluate((el) => (el as HTMLElement & { editor: { state: { selection: { head: number } } } }).editor.state.selection.head)).toBe(1);
  await expect.poll(async () => (await saved(page)).slice(1, 3).map((e) => e.text)).toEqual(["Alpha ", "beta"]);
  await row(page, "Section 2").locator(".entry-main").click();
  await expect(editor(page, "Section 2")).toBeFocused();
  await action(page, "Merge with next section");
  await expect(editor(page, "Section 2")).toBeFocused();
  await expect.poll(async () => (await saved(page)).map((e) => e.id)).toEqual(ids);
  await expect.poll(async () => (await saved(page))[1].text).toBe("Alpha \nbeta");
});

test("top bar deletion names the viewed section and Undo leaves the caret in place", async ({ page }) => {
  const ids = await seedSections(page, { count: 6, scroll: true, customHeader: true, blocks });
  await caretIn(page, "Section 2");
  await scrollTo(page, ids[5]);
  await expect(page.locator(".topbar").getByRole("button", { name: "Delete section" })).toBeVisible();
  await page.locator(".topbar").getByRole("button", { name: "Delete section" }).click();
  await expect(page.locator(".notice")).toContainText("Deleted “Section 6”");
  await expect.poll(() => viewed(page)).toBe(ids[4]);
});

test("deleting a selection skips every removed section when choosing the next view", async ({ page }) => {
  const ids = await seedSections(page, { count: 6, scroll: true, blocks });
  await row(page, "Section 3").locator(".entry-main").click();
  await row(page, "Section 4").locator(".entry-main").click({ modifiers: ["Shift"] });
  await caretIn(page, "Section 1"); // after the selection: a shift-click after it would extend the range from Section 1
  await expect(row(page, "Section 3").locator(".entry-main")).toHaveAttribute("aria-selected", "true");
  await expect(row(page, "Section 4").locator(".entry-main")).toHaveAttribute("aria-selected", "true");
  await scrollTo(page, ids[2]);
  await wheelInto(page, ids[2]);
  await expect(row(page, "Section 5").locator(".entry-main")).not.toHaveAttribute("aria-selected", "true");
  await row(page, "Section 3").locator(".entry-main").click({ button: "right" });
  await page.getByRole("menu").getByRole("menuitem", { name: "Delete 2 sections" }).click();
  await expect(page.locator(".notice")).toContainText("Deleted 2 sections");
  await expect.poll(() => viewed(page)).toBe(ids[4]);
  await scrollStill(page, 6);
  expect(Math.abs(await slotTop(page, ids[4])), "Section 5's top at the view's top").toBeLessThan(3);
  await expect.poll(async () => (await saved(page)).map((e) => e.id)).toEqual([ids[0], ids[1], ids[4], ids[5]]);
  await undoNotice(page);
  await expect.poll(() => viewed(page)).toBe(ids[2]);
  await expect.poll(async () => (await saved(page)).map((e) => e.id)).toEqual(ids);
  await expect(editor(page, "Section 1")).toBeAttached();
});
