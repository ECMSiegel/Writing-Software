import { expect, test, type Locator, type Page } from "@playwright/test";

// RD-3: on the Read paper a section title is a heading or nothing, never a control with an arrow; an empty
// section shows only its title (Section headings on) or nothing (off), and never "This section is waiting
// for words."; every section stays reachable from the rail; switching Read's Section headings repaginates,
// never writes the project, and never touches the export setting.

/** Recorded in the test report and printed to the run log. */
function note(entry: { type: string; description: string }) {
  test.info().annotations.push(entry);
  console.log(`${entry.type}: ${entry.description}`);
}

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

type Block = Record<string, unknown>;
type Seeded = { title: string; blocks: Block[]; text: string };

const text = (value: string) => ({ type: "text", text: value });
const p = (...content: Block[]) => ({ type: "paragraph", ...(content.length ? { content } : {}) });
const TABLE: Block = {
  type: "table",
  content: [
    { type: "tableRow", content: [{ type: "tableHeader", content: [p(text("Cell head"))] }, { type: "tableHeader", content: [p(text("Cell two"))] }] },
    { type: "tableRow", content: [{ type: "tableCell", content: [p(text("Cell text"))] }, { type: "tableCell", content: [p(text("Cell four"))] }] },
  ],
};
const NOTE: Block = p({ type: "footnoteReference", attrs: { id: "fn-only" } });
const EMPTY = ["Empty one", "Empty two", "Empty three"];

/** The step 1 project: words, three empty sections in a row, a table alone, a note marker alone, words. */
const PAPER: Seeded[] = [
  { title: "Words", blocks: [p(text("Words come first on this paper."))], text: "Words come first on this paper." },
  ...EMPTY.map((title) => ({ title, blocks: [p()], text: "" })),
  { title: "Picture only", blocks: [TABLE], text: "Cell head Cell two Cell text Cell four" },
  { title: "Note only", blocks: [NOTE], text: "" },
  { title: "Last", blocks: [p(text("The last words."))], text: "The last words." },
];
/** What each section's first drawn block reads (none for an empty one). */
const FIRST: Record<string, string> = { Words: "Words come first on this paper.", "Picture only": "Cell head", "Note only": "1", Last: "The last words." };

const WORDS = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page", "ledger"];
const long = (seed: number) => `P${seed} ` + Array.from({ length: 50 + (seed % 5) * 9 }, (_, j) => WORDS[(seed + j) % 8]).join(" ") + ".";

/** Case (1)'s project: the step 1 project with more words under Last, so the paper scrolls far enough to put the
 *  reading line inside Note only (the spy lights Last whenever the paper is at its end). */
const LAST_MORE = Array.from({ length: 12 }, (_, i) => long(i));
const PAPER_SPY: Seeded[] = PAPER.map((s) =>
  s.title === "Last"
    ? { ...s, blocks: [...s.blocks, ...LAST_MORE.map((t) => p(text(t)))], text: [s.text, ...LAST_MORE].join(" ") }
    : s,
);

/** The step 2 project: 40 sections of two paragraphs, the three empty ones, Picture only and Note only among them. */
function longPaper(): Seeded[] {
  const out: Seeded[] = [];
  for (let i = 0; i < 40; i++) {
    if (i === 12) out.push(...EMPTY.map((title) => ({ title, blocks: [p()], text: "" })));
    if (i === 20) out.push({ title: "Picture only", blocks: [TABLE], text: "" });
    if (i === 27) out.push({ title: "Note only", blocks: [NOTE], text: "" });
    const a = long(i * 2);
    const b = long(i * 2 + 1);
    out.push({ title: `Section ${i + 1}`, blocks: [p(text(a)), p(text(b))], text: `${a}\n${b}` });
  }
  return out;
}

/** Replaces the open project's sections with `sections` (and merges `settings` into documentSettings), then reloads. */
async function seed(page: Page, sections: Seeded[], settings: Record<string, unknown> = {}): Promise<Record<string, string>> {
  const ids = await page.evaluate(
    ({ sections, settings }) => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const project = JSON.parse(localStorage.getItem(key)!);
      const base = project.entries.find((e: { kind: string }) => e.kind === "section");
      const ids: Record<string, string> = {};
      project.entries = sections.map((s) => {
        const id = crypto.randomUUID();
        ids[s.title] = id;
        return { ...base, id, title: s.title, content: { type: "doc", content: s.blocks }, text: s.text };
      });
      project.order = project.entries.map((e: { id: string }) => e.id);
      project.documentSettings = { ...(project.documentSettings ?? {}), ...settings };
      project.research = { sources: [], notes: [], footnotes: [{ id: "fn-only", text: "A note on its own." }], autoShortNotes: true };
      localStorage.setItem(key, JSON.stringify(project));
      localStorage.setItem("folio.lastProject", project.id);
      localStorage.setItem("personal-word.restoreTabs", "true");
      localStorage.setItem("personal-word.prose-check", "false");
      return ids;
    },
    { sections, settings },
  );
  await page.reload();
  await expect(page.getByRole("button", { name: "Read manuscript", exact: true })).toBeVisible();
  return ids;
}

const stored = (page: Page) =>
  page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const project = JSON.parse(localStorage.getItem(key)!);
    return { revision: project.revision as number, documentSettings: JSON.stringify(project.documentSettings ?? {}), sectionHeadings: project.documentSettings?.sectionHeadings };
  });

async function openRead(page: Page, paged: boolean): Promise<Locator> {
  await page.getByRole("button", { name: "Read manuscript", exact: true }).click();
  const read = page.locator(".manuscript-read");
  await expect(read).toBeVisible();
  const toggle = read.getByRole("checkbox", { name: "Page view" });
  await toggle.setChecked(paged);
  if (paged) await expect(toggle).toBeChecked();
  else await expect(toggle).not.toBeChecked();
  if (paged) await expect.poll(() => read.locator(".page-sheet").count()).toBeGreaterThan(0);
  return read;
}

const headingsBox = (read: Locator) => read.getByRole("checkbox", { name: "Section headings" });

/** Waits until Page view's sheet count holds still for a moment (pagination runs after layout). */
async function settled(read: Locator) {
  let last = -1;
  await expect
    .poll(async () => {
      const now = await read.locator(".page-sheet").count();
      const same = now === last;
      last = now;
      return same;
    }, { intervals: [300, 300, 300, 300, 500, 500, 1000] })
    .toBe(true);
}

/** Clicks the sidebar rail line for `title` and returns where `#read-<id>` landed and what follows it. */
async function jump(page: Page, title: string, id: string) {
  await page.locator(`.sidebar-group[data-group="manuscript"] .spy-rail > button.spy-line[aria-label="Go to ${title}"]`).click();
  return page.evaluate((id) => {
    const anchor = document.getElementById("read-" + id)!;
    const rect = anchor.getBoundingClientRect();
    let next: string | null;
    if (anchor.tagName === "SECTION") next = (anchor.querySelector(".read-prose") as HTMLElement | null)?.innerText.trim() ?? null;
    else {
      let n = anchor.nextElementSibling;
      while (n && (n.classList.contains("page-spacer") || n.classList.contains("read-anchor"))) n = n.nextElementSibling;
      next = n ? (n as HTMLElement).innerText.trim() : null;
    }
    return { top: rect.top, inView: rect.top >= 0 && rect.top < innerHeight, next };
  }, id);
}

/** For each section id: what is drawn between its anchor and the next section's anchor (its own heading left out). */
function between(read: Locator, ids: string[]) {
  return read.evaluate((root, ids) => {
    const out: Record<string, string[]> = {};
    for (const id of ids) {
      const anchor = root.querySelector<HTMLElement>("#read-" + id)!;
      const drawn: string[] = [];
      if (anchor.tagName === "SECTION") {
        for (const child of [...anchor.children]) if (child.tagName !== "H2") drawn.push(child.tagName + ":" + (child as HTMLElement).innerText.trim());
      } else {
        let n = anchor.nextElementSibling;
        while (n && !(n.id && n.id.startsWith("read-")) && !n.classList.contains("reader-heading")) {
          if (!n.classList.contains("page-spacer")) drawn.push(n.tagName + ":" + (n as HTMLElement).innerText.trim());
          n = n.nextElementSibling;
        }
      }
      out[id] = drawn;
    }
    return out;
  }, ids);
}

async function expectPaperOn(page: Page, read: Locator, ids: Record<string, string>, label: string) {
  await expect(read.getByText("This section is waiting for words.")).toHaveCount(0);
  await expect(read.locator("button.read-title")).toHaveCount(0);
  await expect(read).not.toContainText("↗");
  await expect(read.getByRole("heading", { name: "Words", level: 2 })).toBeVisible();
  await expect(read.locator("table")).toContainText("Cell text");
  await expect(read.locator('sup[data-footnote-id="fn-only"]')).toHaveText("1");
  for (const title of EMPTY) await expect(read.getByRole("heading", { name: title, level: 2, exact: true })).toHaveCount(1);
  const drawn = await between(read, EMPTY.map((t) => ids[t]));
  for (const title of EMPTY) expect.soft(drawn[ids[title]], `${label}: nothing drawn under "${title}"`).toEqual([]);
  for (const s of PAPER) {
    const landed = await jump(page, s.title, ids[s.title]);
    expect.soft(landed.inView, `${label}: "Go to ${s.title}" brings #read-${s.title} into view (top ${landed.top})`).toBe(true);
  }
}

/** The Manuscript rail line the Read spy has lit, once it holds still, and whether the paper is at its end (the spy
 *  lights the last section there by design: src/components/scrollspy.ts, activeIndex). */
async function litLine(page: Page) {
  const read = () =>
    page.evaluate(() => {
      const lit = document.querySelector('.sidebar-group[data-group="manuscript"] .spy-rail > button.spy-line[data-state="active"]');
      const s = document.querySelector<HTMLElement>(".manuscript-read")!;
      return {
        lit: (lit?.getAttribute("aria-label") ?? "").replace(/^Go to /, ""),
        atBottom: s.scrollTop + s.clientHeight >= s.scrollHeight - 50,
      };
    });
  // Let the scroll event and the rail's re-render land, then wait until two reads 200 ms apart agree.
  await page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))));
  let last = "";
  await expect
    .poll(async () => {
      const now = JSON.stringify(await read());
      const same = now === last;
      last = now;
      return same;
    }, { intervals: [200] })
    .toBe(true);
  return JSON.parse(last) as { lit: string; atBottom: boolean };
}

/** What the reader sees of each drawn section in case (1)'s project: its first block on the paper. */
const SEEN: Record<string, { css: string; text?: string }> = {
  Words: { css: "p", text: "Words come first on this paper." },
  "Picture only": { css: "table" },
  "Note only": { css: 'sup[data-footnote-id="fn-only"]' },
  Last: { css: "p", text: "The last words." },
};

/** Scrolls the Read paper so the spy's reading line (a third of the way down) runs through the middle of `title`'s
 *  first block, found by what it shows, not by its anchor. `clamped` when the paper cannot scroll that far. */
async function placeLine(page: Page, title: string) {
  const { css, text } = SEEN[title];
  const box = page.locator(".manuscript-read").locator(css).filter(text ? { hasText: text } : {}).first();
  return box.evaluate((el) => {
    const sc = el.closest<HTMLElement>(".manuscript-read")!;
    const r = el.getBoundingClientRect();
    const mid = r.top + r.height / 2 - sc.getBoundingClientRect().top + sc.scrollTop;
    const want = mid - sc.clientHeight / 3;
    sc.scrollTop = want;
    return { block: Math.round(mid), line: Math.round(sc.clientHeight / 3), clamped: Math.abs(sc.scrollTop - want) > 1 };
  });
}

/** Where the spy's lit line falls with the headings `state`: after each rail jump (recorded; with the headings off an
 *  empty section is never lit, since its anchor shares its top with the next drawn section), then with the reading
 *  line placed through each drawn section's first block (that section must be lit). Returns how many placed checks were made. */
async function checkSpy(page: Page, ids: Record<string, string>, label: string, state: "on" | "off") {
  for (const s of PAPER) {
    await jump(page, s.title, ids[s.title]);
    const spy = await litLine(page);
    note({ type: `spy jump, ${label}`, description: `Go to ${s.title} -> lit ${spy.lit}${spy.atBottom ? " (at the end)" : ""}` });
    if (state === "off") expect.soft(EMPTY, `${label}: after "Go to ${s.title}" no empty section is lit (lit: ${spy.lit})`).not.toContain(spy.lit);
  }
  let checked = 0;
  for (const title of Object.keys(SEEN)) {
    const placed = await placeLine(page, title);
    const spy = await litLine(page);
    note({ type: `spy line, ${label}`, description: `line inside ${title}: ${JSON.stringify(placed)} -> lit ${spy.lit}${spy.atBottom ? " (at the end)" : ""}` });
    if (placed.clamped || (spy.atBottom && title !== "Last")) continue;
    checked++;
    expect.soft(spy.lit, `${label}: with the reading line inside "${title}" its line is lit`).toBe(title);
  }
  note({ type: `spy checks, ${label}`, description: `${checked} placed checks made` });
  return checked;
}

async function expectPaperOff(page: Page, read: Locator, ids: Record<string, string>, label: string) {
  await expect(read.getByText("This section is waiting for words.")).toHaveCount(0);
  for (const s of PAPER) await expect(read.getByRole("heading", { name: s.title, exact: true })).toHaveCount(0);
  const drawn = await between(read, EMPTY.map((t) => ids[t]));
  for (const title of EMPTY) expect.soft(drawn[ids[title]], `${label}: "${title}" draws nothing`).toEqual([]);
  for (const s of PAPER) {
    const landed = await jump(page, s.title, ids[s.title]);
    expect.soft(landed.inView, `${label}: "Go to ${s.title}" brings its anchor into view (top ${landed.top})`).toBe(true);
    if (FIRST[s.title]) expect.soft(landed.next ?? "", `${label}: the block after "${s.title}"'s anchor is its first block`).toMatch(new RegExp("^" + FIRST[s.title]));
  }
}

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
});

for (const paged of [true, false]) {
  const layout = paged ? "Page view" : "continuous view";
  test(`(1) ${layout}: titles are headings or nothing, no arrows, no empty-section sentence; on, off, on again`, async ({ page }) => {
    await page.setViewportSize({ width: 1240, height: 840 });
    await create(page, `Read paper ${layout}`);
    const ids = await seed(page, PAPER_SPY);
    const read = await openRead(page, paged);
    const size = await read.locator(".read-title").first().evaluate((el) => `${el.tagName.toLowerCase()} ${getComputedStyle(el).fontSize} / ${getComputedStyle(el).lineHeight}`);
    note({ type: `title size, ${layout}`, description: size });
    await expectPaperOn(page, read, ids, "on");
    await checkSpy(page, ids, `${layout}, on`, "on");
    await headingsBox(read).uncheck();
    if (paged) await settled(read);
    await expectPaperOff(page, read, ids, "off");
    // Stop-and-ask condition: the spy with the headings off. At least Picture only and Note only must be checked.
    expect(await checkSpy(page, ids, `${layout}, off`, "off"), `${layout}, off: placed spy checks`).toBeGreaterThanOrEqual(2);
    await headingsBox(read).check();
    if (paged) await settled(read);
    await expectPaperOn(page, read, ids, "on again");
  });
}

type Pagination = { sheets: number; anchorPage: Record<string, number>; blank: number[] };

function paginate(read: Locator): Promise<Pagination> {
  return read.evaluate((root) => {
    const sheets = [...root.querySelectorAll(".page-sheet")].map((s) => s.getBoundingClientRect());
    const pageOf = (y: number) => sheets.findIndex((s) => y >= s.top - 0.5 && y < s.bottom);
    const anchorPage: Record<string, number> = {};
    for (const el of root.querySelectorAll<HTMLElement>('[id^="read-"]')) anchorPage[el.id] = pageOf(el.getBoundingClientRect().top);
    const surface = root.querySelector(".writing-surface")!;
    const tops = [...surface.children]
      .filter((c) => !c.classList.contains("page-spacer") && !c.classList.contains("read-anchor") && c.getBoundingClientRect().height > 0)
      .map((c) => pageOf(c.getBoundingClientRect().top));
    const blank = sheets.map((_, i) => i).filter((i) => !tops.includes(i));
    return { sheets: sheets.length, anchorPage, blank };
  });
}

test("(2) a long project repaginates when Section headings goes off and back on, and the setting never writes the project", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Read repagination");
  const sections = longPaper();
  const ids = await seed(page, sections);
  const before = await stored(page);
  expect(before.sectionHeadings, "the export setting starts absent").toBeUndefined();

  const read = await openRead(page, true);
  await settled(read);
  const first = await paginate(read);
  note({ type: "first record", description: JSON.stringify({ sheets: first.sheets, blank: first.blank }) });
  expect(first.blank, "no blank page at the start").toEqual([]);

  await headingsBox(read).uncheck();
  await settled(read);
  const off = await paginate(read);
  note({ type: "headings off", description: JSON.stringify({ sheets: off.sheets, blank: off.blank }) });
  expect(off.sheets, "no more pages with the headings off").toBeLessThanOrEqual(first.sheets);
  expect(off.blank, "no blank page with the headings off").toEqual([]);
  for (const s of sections) {
    const landed = await jump(page, s.title, ids[s.title]);
    expect.soft(landed.inView, `off: "Go to ${s.title}" lands (top ${landed.top})`).toBe(true);
  }

  await headingsBox(read).check();
  await settled(read);
  const again = await paginate(read);
  note({ type: "headings on again", description: JSON.stringify({ sheets: again.sheets, blank: again.blank }) });
  expect(again.sheets, "the page count is the first record's").toBe(first.sheets);
  expect(again.anchorPage, "every anchor is on its first-record page").toEqual(first.anchorPage);
  expect(again.blank).toEqual([]);

  // Continuous view: off and on, anchors present, jumps land.
  await read.getByRole("checkbox", { name: "Page view" }).uncheck();
  await expect(read.locator(".page-sheet")).toHaveCount(0);
  for (const state of ["off", "on"] as const) {
    if (state === "off") await headingsBox(read).uncheck();
    else await headingsBox(read).check();
    for (const s of sections) {
      await expect(read.locator("#read-" + ids[s.title])).toHaveCount(1);
      const landed = await jump(page, s.title, ids[s.title]);
      expect.soft(landed.inView, `continuous ${state}: "Go to ${s.title}" lands (top ${landed.top})`).toBe(true);
    }
  }
  await read.getByRole("checkbox", { name: "Page view" }).check();

  const after = await stored(page);
  expect(after.revision, "the project's revision is unchanged").toBe(before.revision);
  expect(after.documentSettings, "documentSettings are unchanged").toBe(before.documentSettings);
  expect(after.sectionHeadings, "the Read setting never writes the export one").toBeUndefined();
  await page.locator(".topbar").getByRole("button", { name: "Export", exact: true }).click();
  await expect(page.getByRole("menu", { name: "Export" }).getByRole("checkbox", { name: "Section headings" })).toBeChecked();
  await page.keyboard.press("Escape");
});

// Step 8: the page count of tests/fb-paged-read.spec.ts's project (its seed, copied), recorded before and after.
test("(8) the fb-paged-read project's page count in Read's Page view, recorded", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await create(page, "Paged read");
  const WORDS8 = ["alpha", "beta", "gamma", "delta", "evidence", "measure", "page", "ledger"];
  const long8 = (seed: number) =>
    `P${seed} ` + Array.from({ length: 60 + (seed % 7) * 9 }, (_, j) => WORDS8[(seed + j) % 8]).join(" ") + ".";
  const texts = Array.from({ length: 60 }, (_, i) => long8(i));
  await page.evaluate((texts) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    const base = p.entries.find((e: { kind: string }) => e.kind === "section");
    const section = (title: string, n: number, offset: number) => {
      const paragraphs = texts.slice(offset, offset + n);
      return {
        ...base,
        id: crypto.randomUUID(),
        title,
        content: { type: "doc", content: paragraphs.map((t) => ({ type: "paragraph", content: [{ type: "text", text: t }] })) },
        text: paragraphs.join("\n"),
      };
    };
    p.entries = [section("Opening", 9, 0), section("Middle", 9, 20), section("Ending", 9, 40)];
    p.order = p.entries.map((e: { id: string }) => e.id);
    p.documentSettings = { ...(p.documentSettings ?? {}), pageNumbers: true, pageNumberPosition: "top-right", pageHeaderText: "Halloway", bibliographyScope: "all" };
    p.research = {
      sources: Array.from({ length: 60 }, (_, i) => ({
        id: "s" + i,
        kind: "book",
        title: `Lamps and Ledgers volume ${i + 1}: an account of measures, harbours and the long evidence of the page`,
        authors: [`Marguerite Halloway${String.fromCharCode(65 + (i % 26))}`],
        publisher: "Harbor Street Press",
        year: String(1950 + i),
      })),
      notes: [],
      footnotes: [],
      autoShortNotes: true,
    };
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
    localStorage.setItem("personal-word.prose-check", "false");
  }, texts);
  await page.reload();
  const read = await openRead(page, true);
  await settled(read);
  const sheets = await read.locator(".page-sheet").count();
  note({ type: "fb-paged-read project pages", description: String(sheets) });
  expect(sheets).toBeGreaterThanOrEqual(3);
});

async function readPlainText(page: Page): Promise<string> {
  const [download] = await Promise.all([
    page.waitForEvent("download"),
    page.locator(".manuscript-read").getByRole("button", { name: /Export plain text/ }).click(),
  ]);
  const chunks: Buffer[] = [];
  for await (const chunk of await download.createReadStream()) chunks.push(Buffer.from(chunk));
  return Buffer.concat(chunks).toString("utf8");
}

test("(9) Read's Export plain text follows Export's Section headings, not Read's", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Read plain text");
  const two: Seeded[] = [
    { title: "One", blocks: [p(text("First."))], text: "First." },
    { title: "Two", blocks: [p(text("Second."))], text: "Second." },
  ];
  await seed(page, two);
  let read = await openRead(page, true);
  expect(await readPlainText(page), "export setting on (absent)").toBe("One\n\nFirst.\n\nTwo\n\nSecond.");
  await headingsBox(read).uncheck();
  expect(await readPlainText(page), "Read's setting off").toBe("One\n\nFirst.\n\nTwo\n\nSecond.");
  await headingsBox(read).check();
  await seed(page, two, { sectionHeadings: false });
  read = await openRead(page, true);
  expect(await readPlainText(page), "export setting off").toBe("First.\n\nSecond.");
  await expect(headingsBox(read)).toBeChecked();
});

// SHOTS: the step 1 project in Read, scrolled so the three empty sections are in view: headings on, off, on again;
// then the controls at rest and with keyboard focus on the checkbox.
for (const [w, h] of [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const) {
  for (const palette of ["Plain", "Color"] as const) {
    test(`RD-3 screenshots ${w}x${h} ${palette}: Page view and continuous view, headings on, off, on; the checkbox at rest and focused`, async ({ page }, testInfo) => {
      await page.setViewportSize({ width: 1240, height: 840 });
      await create(page, "Read paper pictures");
      await page.evaluate((palette) => {
        localStorage.setItem("folio.workspace.appearance", JSON.stringify({ theme: "system", palette: palette.toLowerCase() }));
      }, palette);
      const ids = await seed(page, PAPER);
      for (const scheme of ["light", "dark"] as const) {
        await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
        for (const paged of [true, false]) {
          const read = await openRead(page, paged);
          await page.setViewportSize({ width: w, height: h });
          const layout = paged ? "page" : "continuous";
          for (const state of ["on", "off", "on-again"] as const) {
            if (state === "off") await headingsBox(read).uncheck();
            if (state === "on-again") await headingsBox(read).check();
            if (paged) await settled(read);
            // The rail may be tucked at 862 and 850 px: scroll the paper directly.
            await page.evaluate((id) => document.getElementById("read-" + id)!.scrollIntoView({ block: "center" }), ids["Empty two"]);
            await page.screenshot({ path: testInfo.outputPath(`rd3-${layout}-${state}-${w}x${h}-${palette.toLowerCase()}-${scheme}.png`) });
          }
          await read.locator(".reader-options").scrollIntoViewIfNeeded();
          await page.mouse.move(0, 0);
          await page.screenshot({ path: testInfo.outputPath(`rd3-${layout}-controls-rest-${w}x${h}-${palette.toLowerCase()}-${scheme}.png`) });
          await read.getByLabel("Reading line spacing").focus();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Tab");
          await expect(headingsBox(read)).toBeFocused();
          await page.screenshot({ path: testInfo.outputPath(`rd3-${layout}-controls-focus-${w}x${h}-${palette.toLowerCase()}-${scheme}.png`) });
          await page.setViewportSize({ width: 1240, height: 840 });
        }
      }
    });
  }
}
