import { test, expect, type Page } from "@playwright/test";
import { caretAtEnd, inView, isLive, isPlaceholder, seedSections, setLayout, settle, watchProblems, watchWrites, wheelUntil, type Layout } from "./helpers/sectionScroll";
import { stored as savedProject } from "./helpers/saved";

// SC-19 step 1 (release blocker): in "Scroll through sections" nothing typed is lost and no section is written with
// another's text or an old copy of its own. Typing in Section 2, then in Section 30, Section 2 leaving the live set
// (its body replaced by a place-holder) and coming back, typing there again, Undo and Redo: after a reload Section 2
// holds exactly its two typings, Section 30 its one, and every other entry is byte for byte what was seeded (content,
// text and revision), none duplicated or missing, the order unchanged. Once at a reading pace, once with every typing
// followed at once by a fast scroll (the typed transaction still on its way while the view crosses the section).

type Stored = {
  order: string[];
  entries: { id: string; text: string; content: unknown; contentRevision?: number }[];
};

const editorOf = (page: Page, n: number) => page.getByRole("textbox", { name: `Writing editor, Section ${n}`, exact: true });

const stored = (page: Page) => savedProject<Stored>(page);

/** Forty sections of distinct text in `layout`, the mode on; the stored project as it is before any typing. */
async function open(page: Page, layout: Layout) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await watchWrites(page);
  const ids = await seedSections(page, { count: 40, scroll: true });
  await setLayout(page, layout);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
  return { ids, record: await stored(page) };
}

const frames = (page: Page) => page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));

async function pointAtWriting(page: Page) {
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
}

/** Wheel steps toward a section (down while it is below the view, up while above) until it is live and in view. */
async function wheelTo(page: Page, id: string, what: string) {
  await pointAtWriting(page);
  for (let i = 0; i < 120; i++) {
    if ((await inView(page, id)) && (await isLive(page, id))) return;
    const below = await page.evaluate((id) => {
      const sc = document.querySelector(".writer-scroll")!.getBoundingClientRect();
      return document.querySelector(`.section-slot[data-entry="${id}"]`)!.getBoundingClientRect().top > sc.top;
    }, id);
    await page.mouse.wheel(0, below ? 600 : -600);
    await frames(page);
  }
  expect((await inView(page, id)) && (await isLive(page, id)), what).toBe(true);
}

/** The fast case: wheel steps of `dy` sent at once, with no frame between, straight after the typing. */
async function burst(page: Page, dy: number, steps: number) {
  await pointAtWriting(page);
  for (let i = 0; i < steps; i++) await page.mouse.wheel(0, dy);
}

/** Saved, and nothing written for a whole save interval (the queue's 2 s longest wait, and some). */
async function savedAndQuiet(page: Page) {
  await expect(page.locator(".save-status.saved")).toBeVisible({ timeout: 30_000 });
  await settle(page);
  await expect(page.locator(".save-status.saved")).toBeVisible();
}

/** The whole check after the reload: two sections changed as typed, every other entry exactly as recorded. */
function expectOnlyTyped(after: Stored, record: Stored, ids: string[]) {
  const afterIds = after.entries.map((e) => e.id);
  expect(new Set(afterIds).size, "no entry duplicated").toBe(afterIds.length);
  expect([...afterIds].sort(), "no entry missing or added").toEqual(record.entries.map((e) => e.id).sort());
  expect(after.order, "project.order unchanged").toEqual(record.order);
  const byId = new Map(after.entries.map((e) => [e.id, e]));
  // The editor writes a paragraph with its attributes; the seed wrote none. One paragraph, its text as typed.
  const paragraphs = (content: unknown) =>
    (content as { content: { type: string; content?: { text?: string }[] }[] }).content.map((b) => `${b.type}:${(b.content ?? []).map((t) => t.text ?? "").join("")}`);
  expect(byId.get(ids[1])!.text, "Section 2 = original + A1 + A2").toBe("Section 2 body text.A1A2");
  expect(paragraphs(byId.get(ids[1])!.content)).toEqual(["paragraph:Section 2 body text.A1A2"]);
  expect(byId.get(ids[29])!.text, "Section 30 = original + C1").toBe("Section 30 body text.C1");
  expect(paragraphs(byId.get(ids[29])!.content)).toEqual(["paragraph:Section 30 body text.C1"]);
  for (const was of record.entries) {
    if (was.id === ids[1] || was.id === ids[29]) continue;
    const now = byId.get(was.id)!;
    expect({ content: now.content, text: now.text, contentRevision: now.contentRevision }, `entry ${was.id} untouched`)
      .toEqual({ content: was.content, text: was.text, contentRevision: was.contentRevision });
  }
}

for (const layout of ["pages", "continuous"] as Layout[]) {
  test.describe(layout === "pages" ? "Page view" : "continuous view", () => {
    for (const pace of ["reading pace", "fast scroll while typing is pending"] as const) {
      const fast = pace !== "reading pace";
      test(`${pace}: Section 2 typed, left, typed again, undone and redone; Section 30 typed; after a reload nothing else changed`, async ({ page }) => {
        test.setTimeout(240_000);
        const { ids, record } = await open(page, layout);
        // Watched from here: the reload that sets the layout cancels loads (WebKit reports those as page errors).
        const problems = watchProblems(page);

        await caretAtEnd(page, 2);
        await page.keyboard.type("A1");
        const typedA1 = Date.now();
        if (fast) await burst(page, 2_000, 8);
        else await expect(editorOf(page, 2)).toHaveText("Section 2 body text.A1");
        // To Section 30 by wheel: Section 2 holds the caret, so it stays live (its textbox exists).
        await wheelTo(page, ids[29], "Section 30 comes into view");
        expect(await isLive(page, ids[1]), "Section 2 (the caret's) is still live").toBe(true);
        await expect(editorOf(page, 2)).toHaveCount(1);
        await expect(editorOf(page, 2)).toHaveText("Section 2 body text.A1");

        await caretAtEnd(page, 30);
        await page.keyboard.type("C1");
        // Scroll on (in the fast case at once, across and past Section 30) until Section 2 has gone.
        if (fast) await burst(page, 3_000, 8);
        await wheelUntil(page, 1_000, () => isPlaceholder(page, ids[1]), "Section 2's slot becomes a place-holder");
        await expect(editorOf(page, 2)).toHaveCount(0);
        await expect(editorOf(page, 30)).toHaveText("Section 30 body text.C1");

        if (fast) await burst(page, -3_000, 8);
        await wheelTo(page, ids[1], "Section 2 back, live and in view");
        await expect(editorOf(page, 2)).toHaveText("Section 2 body text.A1");
        await caretAtEnd(page, 2);
        // A1 and A2 must be two undo steps: the history joins typing less than 500 ms apart (prosemirror-history's
        // newGroupDelay), and in continuous view the way back can be quicker than that.
        await page.waitForTimeout(Math.max(0, 800 - (Date.now() - typedA1)));
        await page.keyboard.type("A2");
        await expect(editorOf(page, 2)).toHaveText("Section 2 body text.A1A2");

        await page.keyboard.press("Meta+z");
        await expect(editorOf(page, 2), "A2 goes first").toHaveText("Section 2 body text.A1");
        await page.keyboard.press("Meta+z");
        await expect(editorOf(page, 2), "then A1").toHaveText("Section 2 body text.");
        await page.keyboard.press("Meta+Shift+z");
        await expect(editorOf(page, 2)).toHaveText("Section 2 body text.A1");
        await page.keyboard.press("Meta+Shift+z");
        await expect(editorOf(page, 2), "both come back").toHaveText("Section 2 body text.A1A2");

        await savedAndQuiet(page);
        expect(problems).toEqual([]);
        expectOnlyTyped(await stored(page), record, ids);

        await page.reload();
        await expect(editorOf(page, 2)).toHaveText("Section 2 body text.A1A2", { timeout: 60_000 });
        await savedAndQuiet(page);
        expectOnlyTyped(await stored(page), record, ids);
      });
    }
  });
}
