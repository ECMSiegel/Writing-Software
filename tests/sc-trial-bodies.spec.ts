import { expect, test, type Page } from "@playwright/test";
import {
  bounce, caretAtEnd, dispose, force, info, liveIds, maxLive, moveImage, openTrial, replaceContent, sectionDoc,
  sections, trialEdits, trialLog, trialOff, waitLog, watchErrors, type TrialInput,
} from "./helpers/scTrial";

// SC-21: real section bodies (W0-S's body hooks, plugins and paper) in one scroller, cases (a) to (i).
// Each editor has one owner from its creation; leaving the live window unmounts its view and parks it in SC-1's
// keeper; coming back mounts the same editor again. Meta+z here is the editor's own history (no App, so no
// project stack: FX-5's route inside an editor when the project stack cannot undo). VITE_SC_TRIAL=1 builds only.
test.skip(trialOff, "SC-21 trial: needs a VITE_SC_TRIAL=1 build");

test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === testInfo.expectedStatus) return;
  const log = await trialLog(page).catch(() => [] as string[]);
  console.log(`SC21-FAIL-LOG ${testInfo.title}: ${log.filter((l) => !l.startsWith("edit:")).slice(-60).join(" ")}`);
});

const WORDS = 600; // about two sheets in Page view: a section well off screen leaves the window

async function wheelUntil(page: Page, done: () => Promise<boolean>, step = 400, max = 200) {
  const box = (await page.locator(".writer-scroll").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  for (let i = 0; i < max; i++) {
    if (await done()) return;
    await page.mouse.wheel(0, step);
    await page.waitForTimeout(40);
  }
  expect(await done(), "wheel steps ran out").toBe(true);
}

const has = async (page: Page, line: string) => (await trialLog(page)).includes(line);
const text = async (page: Page, id: string) => (await info(page, id))!.text;

async function noErrors(page: Page, errors: string[]) {
  await dispose(page);
  const log = await trialLog(page);
  const destroyed = log.filter((l) => l.startsWith("destroy:"));
  expect(new Set(destroyed).size, "each editor destroyed once").toBe(destroyed.length);
  expect(errors).toEqual([]);
}

for (const layout of ["pages", "continuous"] as const) {
  test.describe(`${layout}`, () => {
    for (const cap of [3, 24]) {
      // Cases driven by the fixture override start with it, so the natural window never moves underneath them.
      const held = (n: number) => Array.from({ length: n }, (_, i) => `s${i + 1}`);
      const open = (page: Page, extra: Partial<TrialInput> = {}) =>
        openTrial(page, { sections: sections(cap === 3 ? 8 : 40, WORDS), cap, layout, force: held(cap), ...extra });

      test(`SC-21 (a) cap ${cap}: two bodies keep their own typing history and edit counts`, async ({ page }) => {
        const errors = watchErrors(page);
        await open(page);
        const before2 = await text(page, "s2");
        await caretAtEnd(page, "s1");
        await page.keyboard.type(" alpha");
        expect(Object.keys(await trialEdits(page))).toEqual(["s1"]);
        await caretAtEnd(page, "s2");
        await page.keyboard.type(" beta");
        expect(Object.keys(await trialEdits(page)).sort()).toEqual(["s1", "s2"]);
        const editsBefore = await trialEdits(page);
        await caretAtEnd(page, "s1");
        await page.keyboard.press("Meta+z");
        await expect.poll(() => text(page, "s1")).not.toContain("alpha");
        expect(await text(page, "s2")).toContain(" beta");
        const afterUndo1 = await trialEdits(page);
        expect(afterUndo1.s2).toBe(editsBefore.s2);
        expect(afterUndo1.s1).toBe(editsBefore.s1 + 1);
        await caretAtEnd(page, "s2");
        await page.keyboard.press("Meta+z");
        await expect.poll(() => text(page, "s2")).toBe(before2);
        expect(await text(page, "s1")).not.toContain("alpha");
        expect((await trialEdits(page)).s1).toBe(afterUndo1.s1);
        expect(Object.keys(await trialEdits(page)).sort()).toEqual(["s1", "s2"]);
        await noErrors(page, errors);
      });

      test(`SC-21 (b) cap ${cap}: a body further on replaces an offscreen one as the view moves`, async ({ page }) => {
        const errors = watchErrors(page);
        await open(page, { force: undefined });
        expect(await liveIds(page)).toContain("s1");
        await caretAtEnd(page, "s2"); // the caret leaves Section 1
        const next = `s${cap + 1}`;
        await wheelUntil(page, async () => (await has(page, "unmount:s1:1")) && (await has(page, `mount:${next}:1`)));
        const log = await trialLog(page);
        console.log(`SC21-B layout=${layout} cap=${cap} order=${log.filter((l) => /^(un)?mount:/.test(l)).slice(-6).join(" ")}`);
        expect(await liveIds(page)).not.toContain("s1");
        expect(await maxLive(page)).toBeLessThanOrEqual(cap);
        await noErrors(page, errors);
      });

      for (const delay of [0, 50]) {
        test(`SC-21 (c) cap ${cap}, return ${delay ? "after 50 ms" : "at once"}: the same editor comes back with its two undo steps`, async ({ page }) => {
          const errors = watchErrors(page);
          await open(page);
          const original = await text(page, "s1");
          const s4 = await text(page, "s4").catch(() => null);
          await caretAtEnd(page, "s1");
          await page.keyboard.type(" one");
          await page.waitForTimeout(700); // past the history's grouping delay: two separate undo steps
          await page.keyboard.type(" two");
          const first = (await info(page, "s1"))!;
          expect(first.mount).toBe(1);
          await caretAtEnd(page, "s3"); // focus another body
          const away = cap === 3 ? ["s3", "s4", "s5"] : held(26).slice(2);
          await bounce(page, "s1", away, cap === 3 ? ["s1", "s3", "s4"] : ["s1", ...held(25).slice(2)], delay);
          await waitLog(page, /^unmount:s1:1$/);
          await waitLog(page, /^ready:s1:2$/);
          const back = (await info(page, "s1"))!;
          expect(back.instance, "same editor").toBe(first.instance);
          expect(back.schema, "same schema").toBe(first.schema);
          expect(back.mount).toBe(2);
          expect(back.selection, "selection kept").toEqual(first.selection);
          expect(back.text).toBe(`${original} one two`);
          expect(await has(page, "resume:s1:2")).toBe(true);
          await caretAtEnd(page, "s1");
          await page.keyboard.press("Meta+z");
          await expect.poll(() => text(page, "s1")).toBe(`${original} one`);
          await page.keyboard.press("Meta+z");
          await expect.poll(() => text(page, "s1")).toBe(original);
          await page.keyboard.press("Meta+Shift+z");
          await expect.poll(() => text(page, "s1")).toBe(`${original} one`);
          await page.keyboard.press("Meta+Shift+z");
          await expect.poll(() => text(page, "s1")).toBe(`${original} one two`);
          // a command through the real body's keymap, then typing counted by the new mount's callback
          await page.keyboard.press("Enter");
          await page.keyboard.type("z");
          await expect.poll(async () => JSON.parse((await info(page, "s1"))!.json).content.length).toBe(2);
          const log = await trialLog(page);
          expect(log.filter((l) => l.startsWith("edit:s1:")).slice(-1)[0]).toBe("edit:s1:2");
          expect(log).not.toContain("edit:s1:parked");
          if (s4 !== null) expect(await text(page, "s4")).toBe(s4);
          console.log(`SC21-C layout=${layout} cap=${cap} delay=${delay} lines=${log.filter((l) => /:s1:/.test(l)).join(" ")}`);
          await noErrors(page, errors);
        });
      }
    }

    test("SC-21 (d): a text selection being dragged keeps its body while the view scrolls", async ({ page }) => {
      const errors = watchErrors(page);
      await openTrial(page, { sections: sections(30, 150), cap: 3, layout });
      const first = page.locator('.section-slot[data-entry="s2"] .writing-surface > *').first();
      await first.scrollIntoViewIfNeeded();
      const box = (await first.boundingBox())!;
      await page.mouse.move(box.x + 4, box.y + 8);
      await page.mouse.down();
      await page.mouse.move(box.x + 200, box.y + 40, { steps: 4 });
      for (let i = 0; i < 60 && !(await has(page, "unmount:s1:1")); i++) {
        await page.mouse.wheel(0, 300);
        await page.waitForTimeout(40);
      }
      const scrolled = await page.locator(".writer-scroll").evaluate((el) => el.scrollTop);
      await page.mouse.up();
      const log = await trialLog(page);
      console.log(`SC21-D layout=${layout} scrollTop=${scrolled} live=${(await liveIds(page)).join(",")}`);
      expect(log).toContain("unmount:s1:1"); // the window did move on while the button was held
      expect(log.some((l) => l.startsWith("unmount:s2:")), "no unmount of the dragged body").toBe(false);
      console.log(`SC21-D layout=${layout} protections=${[...new Set(log.filter((l) => /^(protect|caret):/.test(l)))].join(" ")}`);
      await noErrors(page, errors);
    });

    test("SC-21 (e): an image moved inside a section is put back by Meta+z after an evict and return", async ({ page }) => {
      const errors = watchErrors(page);
      const asset = "a".repeat(64);
      const withImage = {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "S2 before the picture" }] },
          { type: "image", attrs: { assetId: asset, alt: "trial picture" } },
          { type: "paragraph", content: [{ type: "text", text: "after the picture" }] },
          { type: "paragraph", content: [{ type: "text", text: "the last paragraph" }] },
        ],
      };
      await openTrial(page, { sections: sections(8, WORDS, { 2: withImage }), cap: 3, layout, force: ["s1", "s2", "s3"] });
      const start = JSON.parse((await info(page, "s2"))!.json);
      expect(start.content.map((n: { type: string }) => n.type)).toEqual(["paragraph", "image", "paragraph", "paragraph"]);
      await caretAtEnd(page, "s2");
      expect(await moveImage(page, "s2")).toBe(true);
      // the move, plus the empty paragraph the editor keeps after a picture at the end (same undo step)
      expect(JSON.parse((await info(page, "s2"))!.json).content.map((n: { type: string }) => n.type).slice(0, 4)).toEqual(["paragraph", "paragraph", "paragraph", "image"]);
      await caretAtEnd(page, "s3");
      await bounce(page, "s2", ["s3", "s4", "s5"], ["s2", "s3", "s4"], 50);
      await waitLog(page, /^ready:s2:2$/);
      await page.locator('.section-slot[data-entry="s2"] .writing-surface p').first().click();
      const types = async () => JSON.parse((await info(page, "s2"))!.json).content.map((n: { type: string; content?: unknown[] }) => `${n.type}${n.content ? "" : "(empty)"}`);
      console.log(`SC21-E layout=${layout} afterReturn=${(await types()).join(",")}`);
      await page.keyboard.press("Meta+z");
      await page.waitForTimeout(300);
      console.log(`SC21-E layout=${layout} afterUndo=${(await types()).join(",")}`);
      await expect.poll(async () => JSON.parse((await info(page, "s2"))!.json).content.map((n: { type: string }) => n.type))
        .toEqual(["paragraph", "image", "paragraph", "paragraph"]);
      await noErrors(page, errors);
    });

    test("SC-21b (j), SC-22: a section whose last block is not a paragraph gets its trailing paragraph once on load, outside Undo and unwritten; an untouched return is remade with nothing written; typed, it is kept", async ({ page }) => {
      const errors = watchErrors(page);
      const p = (t: string) => ({ type: "paragraph", content: [{ type: "text", text: t }] });
      const cell = (t: string) => ({ type: "tableCell", content: [p(t)] });
      const last: Record<string, unknown> = {
        paragraph: p("the last paragraph"),
        table: { type: "table", content: [{ type: "tableRow", content: [cell("a"), cell("b")] }, { type: "tableRow", content: [cell("c"), cell("d")] }] },
        image: { type: "image", attrs: { assetId: "a".repeat(64), alt: "trial picture" } },
        bulletList: { type: "bulletList", content: [{ type: "listItem", content: [p("one")] }] },
        orderedList: { type: "orderedList", content: [{ type: "listItem", content: [p("one")] }] },
        heading: { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "A heading" }] },
        blockquote: { type: "blockquote", content: [p("quoted")] },
        codeBlock: { type: "codeBlock", content: [{ type: "text", text: "code" }] },
        horizontalRule: { type: "horizontalRule" },
      };
      const kinds = Object.keys(last);
      const ids = kinds.map((_, i) => `s${i + 2}`);
      const override = Object.fromEntries(kinds.map((kind, i) => [i + 2, { type: "doc", content: [p(`S${i + 2} ${kind}`), last[kind]] }]));
      await openTrial(page, { sections: sections(kinds.length + 2, 40, override), cap: 3, layout, force: ["s1"] });
      await force(page, ids);
      for (const id of ids) await waitLog(page, new RegExp(`^created:${id}:1$`));
      await page.waitForTimeout(300);
      const loaded = await Promise.all(ids.map(async (id) => JSON.parse((await info(page, id))!.json).content.map((n: { type: string }) => n.type).slice(-2).join("+")));
      const editsLoaded = await trialEdits(page);
      const depth = (id: string) => page.evaluate((s) => (window as unknown as { __scTrial: { undoDepth: (id: string) => number } }).__scTrial.undoDepth(s), id);
      const depthLoaded = await Promise.all(ids.map(depth));
      const cycle = async (n: number) => {
        await force(page, ["s1"]);
        for (const id of ids) await waitLog(page, new RegExp(`^unmount:${id}:${n - 1}$`));
        await force(page, ids);
        for (const id of ids) await waitLog(page, new RegExp(`^ready:${id}:${n}$`));
        await page.waitForTimeout(300);
        const log = await trialLog(page);
        return ids.map((id) => log.includes(`resume:${id}:${n}`));
      };
      // 1: opened, nothing typed, parked, back.
      const resumedUntouched = await cycle(2);
      const editsUntouched = await trialEdits(page);
      // 2: two typed steps, parked, back.
      for (const id of ids) await page.evaluate((s) => (window as unknown as { __scTrial: { typeInto: (id: string, n: number) => boolean } }).__scTrial.typeInto(s, 2), id);
      const resumedTyped = await cycle(3);
      const depthTyped = await Promise.all(ids.map(depth));
      const log = await trialLog(page);
      const rows = kinds.map((kind, i) => `${kind}: loaded=${loaded[i]} firstUpdate=${log.find((l) => l.startsWith(`update:${ids[i]}:1:`)) ?? "none"} editsBeforeTyping=${editsLoaded[ids[i]] ?? 0} undoDepthLoaded=${depthLoaded[i]} untouchedReturn=${resumedUntouched[i] ? "resumed" : "refused"} typedReturn=${resumedTyped[i] ? "resumed" : "refused"} undoDepthTyped=${depthTyped[i]}`);
      console.log(`SC21-J layout=${layout}\n${rows.join("\n")}`);
      for (const [i, kind] of kinds.entries()) {
        expect(editsLoaded[ids[i]] ?? 0, `${kind}: nothing reported before the writer acts`).toBe(0);
        expect(resumedTyped[i], `${kind}: after typing, the parked editor is kept`).toBe(true);
        if (kind === "paragraph") {
          expect(loaded[i], kind).toBe("paragraph+paragraph");
          expect(resumedUntouched[i], `${kind}: untouched, kept`).toBe(true);
          expect(depthTyped[i], `${kind}: two typed steps`).toBe(2);
        } else {
          expect(loaded[i], `${kind} gains a trailing paragraph`).toBe(`${kind}+paragraph`);
          // SC-22: the held paragraph is not saved by looking, so the keeper refuses the untouched editor and the
          // section is remade (SD8); it is no undo step; once typed, it is written with the first edit and kept.
          expect(resumedUntouched[i], `${kind}: untouched, remade (the held repair is not in the saved content)`).toBe(false);
          expect(editsUntouched[ids[i]] ?? 0, `${kind}: untouched, nothing written`).toBe(0);
          expect(depthLoaded[i], `${kind}: the trailing paragraph is no undo step`).toBe(0);
          expect(depthTyped[i], `${kind}: two typed steps`).toBe(2);
        }
      }
      await noErrors(page, errors);
    });

    test("SC-21 (f): a table loaded with a hole is repaired on create with no input (records B1's count)", async ({ page }) => {
      const errors = watchErrors(page);
      const cell = (t: string, attrs: Record<string, unknown> = {}) => ({ type: "tableCell", attrs, content: [{ type: "paragraph", content: [{ type: "text", text: t }] }] });
      const holed = {
        type: "doc",
        content: [
          { type: "paragraph", content: [{ type: "text", text: "S5 table" }] },
          { type: "table", content: [
            { type: "tableRow", content: [cell("a"), cell("b"), cell("c", { rowspan: 2 })] },
            { type: "tableRow", content: [cell("d")] },
          ] },
        ],
      };
      await openTrial(page, { sections: sections(8, WORDS, { 5: holed }), cap: 3, layout, force: ["s1", "s2", "s3"] });
      expect((await trialEdits(page)).s5).toBeUndefined();
      await force(page, ["s4", "s5", "s6"]);
      await waitLog(page, /^created:s5:1$/);
      const rows = page.locator('.section-slot[data-entry="s5"] table tr');
      await expect(rows).toHaveCount(2);
      // a visible rectangle: every row covers the same number of columns, counting spans
      await expect.poll(() => page.locator('.section-slot[data-entry="s5"] table').evaluate((table) => {
        const rows = [...table.querySelectorAll("tr")];
        const width = rows.map(() => 0);
        rows.forEach((row, r) => {
          for (const cell of row.querySelectorAll("td, th")) {
            const c = cell as HTMLTableCellElement;
            for (let k = 0; k < c.rowSpan && r + k < rows.length; k++) width[r + k] += c.colSpan;
          }
        });
        return width.join(",");
      })).toBe("3,3");
      // Recorded, not asserted (B1): how many edits the body was told about with no input, and whether the
      // parked editor is accepted on return (it is refused when the owner's content missed the repair).
      const afterCreate = (await trialEdits(page)).s5 ?? 0;
      await force(page, ["s1", "s2", "s3"]);
      await waitLog(page, /^unmount:s5:1$/);
      await force(page, ["s4", "s5", "s6"]);
      await waitLog(page, /^ready:s5:2$/);
      await page.waitForTimeout(200);
      await expect(rows).toHaveCount(2);
      const afterReturn = (await trialEdits(page)).s5 ?? 0;
      const log = await trialLog(page);
      console.log(`SC21-F layout=${layout} editsAfterCreate=${afterCreate} editsAfterReturn=${afterReturn} return=${log.includes("resume:s5:2") ? "resumed" : "refused"} lines=${log.filter((l) => /:s5:/.test(l)).join(" ")}`);
      await noErrors(page, errors);
    });

    test("SC-21 (g): content replaced while a section is parked: the old history is refused", async ({ page }) => {
      const errors = watchErrors(page);
      await openTrial(page, { sections: sections(8, WORDS), cap: 3, layout, force: ["s1", "s2", "s3"] });
      await caretAtEnd(page, "s3");
      await page.keyboard.type(" typed");
      await caretAtEnd(page, "s1");
      await force(page, ["s1", "s5", "s6"]);
      await waitLog(page, /^unmount:s3:1$/);
      await replaceContent(page, "s3", sectionDoc(3, 50));
      await force(page, ["s1", "s3"]);
      await waitLog(page, /^ready:s3:2$/);
      expect(await has(page, "create:s3:2"), "the parked editor was refused").toBe(true);
      expect((await trialLog(page)).some((l) => l.startsWith("destroy:s3:"))).toBe(true);
      const replaced = await text(page, "s3");
      expect(replaced).not.toContain("typed");
      await expect(page.locator('.section-slot[data-entry="s3"] .writing-surface')).toContainText("word49");
      await caretAtEnd(page, "s3");
      await page.keyboard.press("Meta+z");
      await page.waitForTimeout(200);
      expect(await text(page, "s3")).toBe(replaced);
      await noErrors(page, errors);
    });

    test("SC-21 (h): the order of null and ready lines across a fast evict and return", async ({ page }) => {
      const errors = watchErrors(page);
      await openTrial(page, { sections: sections(8, WORDS), cap: 3, layout, force: ["s1", "s2", "s3"] });
      await caretAtEnd(page, "s3");
      let k = 1;
      for (const delay of [0, 50]) {
        await bounce(page, "s1", ["s3", "s4", "s5"], ["s1", "s3", "s4"], delay);
        k += 1;
        await waitLog(page, new RegExp(`^reg:s1:${k}$`));
      }
      const log = (await trialLog(page)).filter((l) => /^(mount|unmount|ready|null|reg|unreg|create|resume|created):s1:/.test(l));
      console.log(`SC21-H layout=${layout} order=${log.join(" ")}`);
      const at = (line: string) => log.indexOf(line);
      for (const n of [1, 2]) {
        expect(at(`null:s1:${n}`)).toBeGreaterThanOrEqual(0);
        expect(at(`ready:s1:${n + 1}`)).toBeGreaterThanOrEqual(0);
      }
      await noErrors(page, errors);
    });

    test("SC-21 (i): 25 edited sections in a 200-section project, Section 1's history still works", async ({ page }) => {
      test.setTimeout(240_000);
      const errors = watchErrors(page);
      await openTrial(page, { sections: sections(200, 120), cap: 3, layout, force: ["s1", "s2"] });
      const original = await text(page, "s1");
      for (let k = 1; k <= 25; k++) {
        await force(page, [`s${k}`, `s${k + 1}`]);
        await waitLog(page, new RegExp(`^ready:s${k}:`));
        await caretAtEnd(page, `s${k}`);
        await page.keyboard.type(` k${k}`);
        await waitLog(page, new RegExp(`^ready:s${k + 1}:`));
        await caretAtEnd(page, `s${k + 1}`); // focus moves away
        await force(page, [`s${k + 1}`, `s${k + 2}`]);
        await waitLog(page, new RegExp(`^unmount:s${k}:`));
      }
      expect(await page.evaluate(() => (window as unknown as { __scTrial: { parked: () => number } }).__scTrial.parked())).toBeGreaterThanOrEqual(25);
      await force(page, ["s1", "s27"]);
      await waitLog(page, /^ready:s1:2$/);
      expect(await text(page, "s1")).toBe(`${original} k1`);
      await caretAtEnd(page, "s1");
      await page.keyboard.press("Meta+z");
      await expect.poll(() => text(page, "s1")).toBe(original);
      expect(await maxLive(page)).toBeLessThanOrEqual(3);
      await noErrors(page, errors);
    });
  });
}
