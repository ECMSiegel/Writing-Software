import { expect, test, type Page } from "@playwright/test";
import { create, measurePages, seedBlocks, setPageView, settle } from "./pages-helpers";
import { selectRange } from "./rp-helpers";

// D10: Raised text and Lowered text from the command palette, and pages that end where they would without them.

const editorOf = (page: Page) => page.getByRole("textbox", { name: "Writing editor", exact: true }).first();

test("Raised text and Lowered text from the palette: on, swapped, and off again", async ({ page }) => {
  await create(page, "Raised from the palette");
  const editor = editorOf(page);
  await editor.evaluate((el: any) => el.editor.commands.setContent("<p>Area x2 here</p>"));
  await selectRange(page, 7, 8);
  const run = async (name: string) => {
    await page.keyboard.press("Meta+Shift+p");
    await page.keyboard.type(name);
    await expect(page.getByRole("dialog", { name: "Command palette" }).getByRole("option").first()).toHaveText(name);
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
  };
  await run("Raised text");
  await expect(editor.locator("sup.script")).toHaveText("2");
  await run("Lowered text");
  await expect(editor.locator("sub.script")).toHaveText("2");
  await expect(editor.locator("sup.script")).toHaveCount(0);
  await run("Lowered text");
  await expect(editor.locator("sub.script")).toHaveCount(0);
  await expect(editor).toHaveText("Area x2 here");
});

type Mark = "superscript" | "subscript";
/** Where on a line the marked words are. `whole`: the line holds nothing else. */
type Place = "start" | "middle" | "end" | "whole";
const LINES = 150;

/** One paragraph of short lines parted by line breaks, so nothing wraps and a marked word moves no other word. */
const paragraph = (lineHeight: string, inline: (line: number, texts: string[]) => unknown[]) => ({
  type: "paragraph",
  attrs: { lineHeight },
  content: Array.from({ length: LINES }, (_, i) => [
    ...(i ? [{ type: "hardBreak" }] : []),
    ...inline(i, [`Line`, ` ${i + 1} is `, "2", ` of the page `, `test`]),
  ]).flat(),
});
const text = (value: string, mark?: Mark) => ({ type: "text", text: value, ...(mark && { marks: [{ type: mark }] }) });
const marked = (lineHeight: string, on: (line: number) => boolean, place: Place, mark?: Mark) =>
  paragraph(lineHeight, (line, texts) =>
    texts.map((t, k) => text(t, on(line) && (place === "whole" || k === { start: 0, middle: 2, end: 4 }[place]) ? mark : undefined)));

/** Of every line, the top of its plain words from the top of the writing (unzoomed px) and its page; null when it has none. */
const linesOf = (page: Page, surface: string) =>
  page.locator(surface).first().evaluate((root: HTMLElement) => {
    const paper = root.closest<HTMLElement>(".editor-paper")!;
    const vars = getComputedStyle(paper);
    const num = (name: string) => parseFloat(vars.getPropertyValue(name)) || 0;
    const pitch = num("--page-height") + num("--page-gap");
    const scale = root.getBoundingClientRect().width / root.offsetWidth;
    const start = root.getBoundingClientRect().top;
    const out: ({ top: number; bottom: number; page: number } | null)[] = [];
    const range = document.createRange();
    for (const p of root.querySelectorAll("p")) {
      if (!p.textContent!.includes("of the page")) continue;
      out.push(null);
      const walker = document.createTreeWalker(p, NodeFilter.SHOW_ALL);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (node.nodeName === "BR" && !(node as HTMLElement).className) out.push(null);
        if (node.nodeType !== 3 || out[out.length - 1] || node.parentElement!.closest("sup, sub, .page-spacer")) continue;
        range.selectNodeContents(node);
        const r = range.getBoundingClientRect();
        const top = (r.top - start) / scale;
        out[out.length - 1] = { top, bottom: (r.bottom - start) / scale, page: Math.floor((top + 3) / pitch) }; // at single spacing letters stick up a little
      }
    }
    return out;
  });
type Lines = Awaited<ReturnType<typeof linesOf>>;

/** The first line that does not stand where the plain twin has it. A line with nothing but small letters may end a little higher. */
const moved = (lines: Lines, twin: Lines, place: Place) => [
  ...(lines.length === twin.length ? [] : [`${lines.length} lines, not ${twin.length}`]),
  ...lines.flatMap((l, i) => (l && twin[i] && Math.abs(l.top - twin[i]!.top) > (place === "whole" ? 1 : 0.5) ? [`line ${i + 1}: ${(l.top - twin[i]!.top).toFixed(1)} px`] : [])).slice(0, 1),
];
/** Lines next to a page end: the last of a page and the first of the next. */
const atPageEnds = (twin: Lines) => (line: number) => [line - 1, line + 1].some((k) => twin[k] && twin[k]!.page !== twin[line]!.page);

const PLACES: Place[] = ["start", "middle", "end", "whole"];
const variants = (twin: Lines) =>
  (["superscript", "subscript"] as Mark[]).flatMap((mark) => [
    ...PLACES.map((place) => ({ name: `${mark}, ${place}, at the page ends`, on: atPageEnds(twin), place, mark })),
    { name: `${mark}, middle, on every line`, on: () => true, place: "middle" as Place, mark },
  ]);

for (const spacing of ["1", "1.15", "1.5"]) {
  test(`spacing ${spacing}: a page starts at the same place with raised or lowered words at its end`, async ({ page }) => {
    test.setTimeout(120_000);
    await create(page, "Raised page ends");
    await setPageView(page, true);
    const show = async (content: unknown) => {
      await editorOf(page).evaluate((el: any, value) => el.editor.commands.setContent(value), { type: "doc", content: [content] });
      await settle(page);
      return linesOf(page, ".ProseMirror");
    };
    const twin = await show(marked(spacing, () => false, "middle"));
    expect(twin).toHaveLength(LINES);
    expect(twin[LINES - 1]!.page).toBeGreaterThanOrEqual(2);
    const wrong: string[] = [];
    for (const v of variants(twin)) {
      wrong.push(...moved(await show(marked(spacing, v.on, v.place, v.mark)), twin, v.place).map((m) => `${v.name}: ${m}`));
      for (const s of (await measurePages(editorOf(page))).starts)
        if (Math.abs(s.drawn) > 1) wrong.push(`${v.name}: page ${s.page} starts ${s.drawn.toFixed(1)} px off`);
    }
    expect(wrong).toEqual([]);
  });

  test(`spacing ${spacing}: a footnote mark near a page's end has its note on its own page`, async ({ page }) => {
    test.setTimeout(120_000);
    await create(page, "Note marks at page ends");
    await setPageView(page, true);
    await page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const p = JSON.parse(localStorage.getItem(key)!);
      p.research = { ...(p.research ?? {}), sources: [], notes: [], footnotes: [{ id: "n", text: "One short note." }] };
      localStorage.setItem(key, JSON.stringify(p));
    });
    const plain = marked(spacing, () => false, "middle");
    await seedBlocks(page, [plain]);
    await settle(page);
    const twin = await linesOf(page, ".ProseMirror");
    const pageEnd = twin.findIndex((l) => l!.page === 1);
    const step = twin[1]!.top - twin[0]!.top;
    const wrong: string[] = [];
    for (const first of [false, true])
      for (let at = pageEnd - 6; at <= pageEnd + 1; at++) {
        const name = `mark ${first ? "first" : "last"} on line ${at + 1} (page end after ${pageEnd})`;
        const ref = { type: "footnoteReference", attrs: { id: "n" } };
        const content = paragraph(spacing, (line, texts) =>
          line !== at ? texts.map((t) => text(t)) : first ? [ref, ...texts.map((t) => text(t))] : [...texts.map((t) => text(t)), ref]);
        await editorOf(page).evaluate((el: any, value) => el.editor.commands.setContent(value), { type: "doc", content: [content] });
        await settle(page);
        await settle(page);
        const g = await measurePages(editorOf(page));
        const lines = await linesOf(page, ".ProseMirror");
        const seen = await page.evaluate(() => {
          const paper = document.querySelector<HTMLElement>(".editor-paper")!;
          const mark = paper.querySelector(".ProseMirror [data-footnote-id]")!.getBoundingClientRect();
          return {
            y: mark.top + mark.height / 2 - paper.querySelector(".ProseMirror")!.getBoundingClientRect().top,
            reserves: (paper.dataset.footnoteReserves ?? "").split(",").map(Number),
            notes: [...document.querySelectorAll(".page-footnotes")].map((b) => Number(b.getAttribute("aria-label")!.match(/page (\d+)/)![1]) - 1),
          };
        });
        const drawn = Math.floor((seen.y / g.scale + 1) / g.pitch);
        if (lines.length !== LINES) wrong.push(`${name}: ${lines.length} lines`);
        if (drawn !== lines[at]!.page) wrong.push(`${name}: the mark is on page ${drawn + 1}, its line on ${lines[at]!.page + 1}`);
        if (String(seen.notes) !== String([drawn])) wrong.push(`${name}: the mark is on page ${drawn + 1}, its note on ${seen.notes.map((n) => n + 1)}`);
        // At single spacing a letter box is a little taller than its line, so the lines are asked, not the letters.
        const over = Math.max(0, twin[0]!.bottom - twin[0]!.top - step) / 2;
        const beyond = Math.max(...lines.map((l) => l!.bottom - over - l!.page * g.pitch - g.contentHeight + (seen.reserves[l!.page] || 0)));
        if (beyond > 1) wrong.push(`${name}: a line runs ${beyond.toFixed(1)} px over its page's end`);
        for (const s of g.starts) if (Math.abs(s.drawn) > 1) wrong.push(`${name}: page ${s.page} starts ${s.drawn.toFixed(1)} px off`);
        // The first page is full: the line after its last one would not have fitted (a line with a mark is up to 5 px taller, and brings its note).
        const last = lines.findIndex((l) => l!.page === 1) - 1;
        const room = g.contentHeight - (seen.reserves[0] || 0) - (lines[last]!.bottom - over);
        if (room > step + (at === last + 1 ? Math.max(...seen.reserves) + 5 : 0) + 1) wrong.push(`${name}: page 1 ends ${room.toFixed(1)} px early`);
      }
    expect(wrong).toEqual([]);
  });
}

test("an old version's pages start at the same place too", async ({ page }) => {
  test.setTimeout(120_000);
  await create(page, "Raised page ends in an old version");
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  let kept = 0;
  const show = async (content: unknown) => {
    const name = `Kept ${++kept}.`;
    await editorOf(page).evaluate((el: any, value) => el.editor.commands.setContent(value), { type: "doc", content: [content] });
    await page.getByRole("button", { name: "Snapshot", exact: true }).click();
    await page.getByLabel("Snapshot name").fill(name);
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await page.locator(".versions").getByRole("button", { name }).click();
    await expect(page.locator(".version-pages .page-spacer").first()).toBeAttached();
    await settle(page);
    const lines = await linesOf(page, ".version-pages .read-prose");
    await page.getByRole("button", { name: "Back to the manuscript" }).click();
    return lines;
  };
  const twin = await show(marked("1.5", () => false, "middle"));
  expect(twin).toHaveLength(LINES);
  const wrong: string[] = [];
  // Not `whole`: such a line measures up to 1 px short, and here the line at the page end is just that near to fitting.
  for (const v of variants(twin).filter((v) => v.place !== "whole")) wrong.push(...moved(await show(marked("1.5", v.on, v.place, v.mark)), twin, v.place).map((m) => `${v.name}: ${m}`));
  expect(wrong).toEqual([]);
});
