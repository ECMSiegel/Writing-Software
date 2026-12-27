import { expect, test, type Page } from "@playwright/test";
import { seedSections, settlePanes } from "./helpers/sectionScroll";
import { chooseSetup, closeDocumentSetup, openDocumentSetup } from "./helpers/documentSetup";
import { showTuckedSidebar } from "./helpers/settings";
import { clip } from "./helpers/clip";

// Card A5: leaving "Scroll through sections" (a second writing pane, Bibliography, Projects, another
// project) and coming back keeps the line being read and the caret. Every position is read from the drawn text.

const WORDS = "alpha beta gamma delta evidence measure margin".split(" ");
const para = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });
/** 40 paragraphs of section `s`, each named "S<section> <number>". */
const chapter = (s: number) => Array.from({ length: 40 }, (_, i) =>
  para(`S${s} ${i + 1} ${Array.from({ length: 20 + (i % 5) * 9 }, (_, j) => WORDS[(j * 3 + i) % 7]).join(" ")}.`));
const VIEWS = [["Page view", "pages"], ["Continuous", "continuous"]] as const;
/** One line of the text, with room. */
const LINE = 30;

const editorOf = (page: Page, s: number) => page.getByRole("textbox", { name: `Writing editor, Section ${s}`, exact: true });
const row = (page: Page, title: string) => page.locator(".sidebar .entry-main").filter({ hasText: new RegExp(`^${title}$`) });
const heading = (page: Page, title: string) => page.locator(".group-title").filter({ hasText: new RegExp(`^${title}$`) });
const idOf = (s: number) => `00000000-0000-4000-8000-${String(s).padStart(12, "0")}`;

async function seed(page: Page, mode: "pages" | "continuous" = "pages") {
  await seedSections(page, { count: 6, scroll: true, blocks: (i) => chapter(i + 1) });
  await page.evaluate((mode) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.pageLayout = { paper: "letter", margin: 96, ...(p.pageLayout ?? {}), zoom: 100, mode };
    // One fragment (not in the manuscript's order).
    p.entries.push({ ...p.entries[0], id: "00000000-0000-4000-9000-000000000001", kind: "fragment", title: "Cut lines", text: "A cut line.", content: { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "A cut line." }] }] } });
    p.research = { sources: [{ id: "src-1", kind: "book", title: "Coastal Methods", authors: ["Tunde Okafor"], year: "2019" }], notes: [], footnotes: [] };
    localStorage.setItem(key, JSON.stringify(p));
    // A second project, for leaving to another one and coming back.
    const other = "11111111-0000-4000-8000-000000000000";
    localStorage.setItem(`folio.preview.project.${other}`, JSON.stringify({ ...p, id: other, title: "Second book" }));
  }, mode);
  await page.reload();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
}

/** Scrolls so that paragraph `n` of section `s` starts at `share` of the view's height. */
async function scrollTo(page: Page, s: number, n: number, share: number) {
  // A section out of view is a place-holder: its slot comes into view first.
  await page.locator(".writer-scroll").evaluate((sc, id) => {
    const slot = sc.querySelector(`.section-slot[data-entry="${id}"]`)!;
    sc.scrollTop += slot.getBoundingClientRect().top - sc.getBoundingClientRect().top;
  }, idOf(s));
  await settlePanes(page);
  await editorOf(page, s).evaluate((el, [s, n, share]) => {
    const p = [...el.querySelectorAll("p")].find((p) => p.textContent!.startsWith(`S${s} ${n} `))!;
    const sc = el.closest(".writer-scroll")!;
    sc.scrollTop += p.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * share;
  }, [s, n, share]);
  await settlePanes(page);
}

/** Puts the caret inside paragraph `n` of section `s`, with the keyboard, without a scroll. */
async function caretAt(page: Page, s: number, n: number) {
  await editorOf(page, s).evaluate((el, [s, n]) => {
    const { editor } = el as unknown as { editor: any };
    let at = -1;
    editor.state.doc.descendants((node: any, pos: number) => {
      if (at < 0 && node.textContent.startsWith(`S${s} ${n} `)) at = pos + 9;
      return false;
    });
    editor.view.dom.focus({ preventScroll: true });
    editor.commands.setTextSelection(at);
  }, [s, n]);
  await settlePanes(page);
}

type Seen = {
  /** A paragraph in view and where its top is below the view's top. */
  ref: { s: number; n: number; y: number };
  caret: { s: number; from: number; to: number; at: number; text: string; y: number };
  /** The section whose text has the keyboard; 0 when none has. */
  focus: number;
  height: number;
  scrollTop: number;
};
/** What the writer sees. `ref`: measure this paragraph, else the first one that starts in view. */
const see = (page: Page, s: number, ref?: { s: number; n: number }): Promise<Seen> => page.evaluate(([s, ref]) => {
  const sc = document.querySelector(".writer-scroll")!;
  const box = sc.getBoundingClientRect();
  const paras = [...sc.querySelectorAll<HTMLElement>(".section-slot .ProseMirror > p")];
  const name = (p: HTMLElement) => /^S(\d+) (\d+) /.exec(p.textContent!);
  const found = ref
    ? paras.find((p) => name(p)?.[1] === String(ref.s) && name(p)?.[2] === String(ref.n))
    : paras.find((p) => name(p) && p.getBoundingClientRect().top >= box.top + 2);
  const m = found ? name(found)! : null;
  const editor = (sc.querySelector(`.ProseMirror[aria-label="Writing editor, Section ${s}"]`) as any)?.editor;
  const sel = editor?.state.selection;
  const c = editor ? editor.view.coordsAtPos(sel.head) : null;
  const active = /^Writing editor, Section (\d+)$/.exec(document.activeElement?.getAttribute("aria-label") ?? "");
  return {
    ref: { s: m ? +m[1] : 0, n: m ? +m[2] : 0, y: found ? found.getBoundingClientRect().top - box.top : NaN },
    caret: {
      s, from: sel?.from ?? -1, to: sel?.to ?? -1,
      at: editor ? editor.state.doc.textBetween(0, sel.from).length : -1,
      text: editor?.state.doc.textContent ?? "",
      y: c ? (c.top + c.bottom) / 2 - box.top : NaN,
    },
    focus: active ? +active[1] : 0,
    height: sc.clientHeight,
    scrollTop: sc.scrollTop,
  };
}, [s, ref ?? null] as const);

/** The same line at the same height (within a line), the same caret with the keyboard; also half a second later. */
async function expectBack(page: Page, was: Seen, label: string) {
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
  for (const when of ["settled", "half a second on"]) {
    const now = await see(page, was.caret.s, was.ref);
    expect.soft(Math.abs(now.ref.y - was.ref.y), `${label}, ${when}: S${was.ref.s} ${was.ref.n} was at ${Math.round(was.ref.y)} px and is at ${Math.round(now.ref.y)}`).toBeLessThanOrEqual(LINE);
    expect.soft([now.caret.from, now.caret.to], `${label}, ${when}: the caret`).toEqual([was.caret.from, was.caret.to]);
    expect.soft(now.focus, `${label}, ${when}: the section with the keyboard`).toBe(was.caret.s);
    if (when === "settled") await page.waitForTimeout(500);
  }
}

/** One letter typed now lands at the caret `was` had, and nowhere else. */
async function expectTypedAt(page: Page, was: Seen) {
  await page.keyboard.press("Q");
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll(".writing-surface")]
    .reduce((n, e) => n + e.textContent!.split("Q").length - 1, 0)), { message: "one Q in the writing" }).toBe(1);
  await expect.poll(() => editorOf(page, was.caret.s).evaluate((el) => (el as any).editor.state.doc.textContent as string))
    .toBe(`${was.caret.text.slice(0, was.caret.at)}Q${was.caret.text.slice(was.caret.at)}`);
}

/** Where the caret is when the writer leaves, with the view about six screens down in Section 3. */
const CASES: Record<string, (page: Page) => Promise<number>> = {
  "the caret on screen": async (page) => {
    await scrollTo(page, 3, 10, 0.3);
    await caretAt(page, 3, 12);
    return 3;
  },
  "the caret off screen in another section": async (page) => {
    await scrollTo(page, 1, 3, 0.3);
    await caretAt(page, 1, 4);
    await scrollTo(page, 3, 10, 0.3);
    return 1;
  },
  "the caret off screen higher in the same section": async (page) => {
    await scrollTo(page, 3, 2, 0.3);
    await caretAt(page, 3, 2);
    await scrollTo(page, 3, 25, 0.1);
    return 3;
  },
};

const manuscript = async (page: Page) => {
  await showTuckedSidebar(page);
  await heading(page, "Manuscript").click();
};
const openProject = (page: Page, title: string) =>
  page.locator(".project-row").filter({ hasText: title }).locator("button").first().click();
const toProjects = async (page: Page) => {
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".writer")).toHaveCount(0);
};
const ROUTES: Record<string, { out(page: Page): Promise<void>; back(page: Page): Promise<void> }> = {
  "a second writing pane": {
    out: async (page) => {
      await showTuckedSidebar(page);
      await row(page, "Section 6").click({ modifiers: ["ControlOrMeta"] });
      await expect(page.locator(".split-pane")).toHaveCount(2);
      await expect(page.locator(".section-scroll")).toHaveCount(0);
    },
    back: (page) => page.getByRole("button", { name: "Close right pane" }).click(),
  },
  "the Bibliography": {
    out: async (page) => {
      await showTuckedSidebar(page);
      await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
      await expect(page.locator(".bibliography-page")).toBeVisible();
    },
    back: manuscript,
  },
  "the Projects page": { out: toProjects, back: (page) => openProject(page, "Scroll trial") },
  "another project": {
    out: async (page) => {
      await toProjects(page);
      await openProject(page, "Second book");
      await expect(page.locator(".section-scroll")).toHaveCount(1);
      await settlePanes(page);
      await scrollTo(page, 2, 30, 0.2);
      await caretAt(page, 2, 31);
      await toProjects(page);
    },
    back: (page) => openProject(page, "Scroll trial"),
  },
};

/** Leaves by `route` and comes back: the same line, the same caret, and a typed letter lands there. */
async function trip(page: Page, route: string, at: string) {
  const s = await CASES[at](page);
  const was = await see(page, s);
  await ROUTES[route].out(page);
  await settlePanes(page);
  await ROUTES[route].back(page);
  await expectBack(page, was, `${route}, ${at}`);
  await expectTypedAt(page, was);
}

test.beforeEach(async ({ page }) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1440, height: 900 });
});

for (const [view, mode] of VIEWS) {
  for (const at of Object.keys(CASES)) {
    test(`${view}: a second writing pane opened and closed, ${at}`, async ({ page }) => {
      await seed(page, mode);
      await trip(page, "a second writing pane", at);
    });
  }
}

for (const route of Object.keys(ROUTES).slice(1)) {
  test(`through ${route} and back, the caret off screen in another section`, async ({ page }) => {
    await seed(page);
    await trip(page, route, "the caret off screen in another section");
  });
}
test("Continuous: through the Bibliography and back, the caret on screen", async ({ page }) => {
  await seed(page, "continuous");
  await trip(page, "the Bibliography", "the caret on screen");
});

test("a letter typed at once on closing the pane lands at the caret", async ({ page }) => {
  await seed(page);
  const s = await CASES["the caret on screen"](page);
  const was = await see(page, s);
  await ROUTES["a second writing pane"].out(page);
  await settlePanes(page);
  await ROUTES["a second writing pane"].back(page);
  await expectTypedAt(page, was);
});

test("the caret near its section's top, with the section before above it: the line does not move", async ({ page }) => {
  await seed(page);
  await scrollTo(page, 3, 1, 0.6);
  await caretAt(page, 3, 1);
  const was = await see(page, 3);
  await ROUTES["a second writing pane"].out(page);
  await settlePanes(page);
  await ROUTES["a second writing pane"].back(page);
  await expectBack(page, was, "near the top of its section");
  await expectTypedAt(page, was);
});

test("the caret moved in the pane that stays: it is there on return", async ({ page }) => {
  await seed(page);
  await CASES["the caret on screen"](page);
  await ROUTES["a second writing pane"].out(page);
  await settlePanes(page);
  await page.locator('.split-pane[data-side="left"] .writing-surface').evaluate((el) => {
    const { editor } = el as unknown as { editor: any };
    editor.view.dom.focus({ preventScroll: true });
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  });
  await settlePanes(page);
  await ROUTES["a second writing pane"].back(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
  const now = await see(page, 3);
  expect(now.caret.at).toBe(now.caret.text.length);
  expect(now.focus).toBe(3);
  await expectTypedAt(page, now);
});

for (const [change, size] of [["a lower", { width: 1440, height: 640 }], ["a narrower", { width: 720, height: 900 }]] as const) {
  for (const at of Object.keys(CASES).slice(0, 2)) {
    test(`left, and back in ${change} window, ${at}: the line keeps its share`, async ({ page }) => {
      await seed(page);
      const s = await CASES[at](page);
      const was = await see(page, s);
      const wide = () => editorOf(page, 3).evaluate((el) => el.getBoundingClientRect().width);
      const width = await wide();
      await ROUTES["the Bibliography"].out(page);
      await page.setViewportSize(size);
      await ROUTES["the Bibliography"].back(page);
      await expect(page.locator(".section-scroll")).toHaveCount(1);
      await settlePanes(page);
      const now = await see(page, s, was.ref);
      if (size.height < 900) expect(now.height).toBeLessThan(was.height - 200);
      else expect(await wide(), "the page is drawn smaller").toBeLessThan(width - 40);
      if (at === "the caret on screen") {
        expect(Math.abs(now.caret.y - (was.caret.y / was.height) * now.height), `caret line ${Math.round(was.caret.y)} of ${was.height}, now ${Math.round(now.caret.y)} of ${now.height}`).toBeLessThanOrEqual(LINE);
      } else {
        // The line held is the first one in view, a few pixels above or below where the measured paragraph starts.
        expect(Math.abs(now.ref.y - was.ref.y), `the first line in view was at ${Math.round(was.ref.y)}, now ${Math.round(now.ref.y)}`).toBeLessThanOrEqual(LINE);
      }
      expect([now.caret.from, now.focus]).toEqual([was.caret.from, s]);
      await expectTypedAt(page, was);
    });
  }
}

for (const route of ["a second writing pane", "the Bibliography"]) {
  test(`a letter typed far down a section, then through ${route} and back: the line does not move`, async ({ page }) => {
    await seed(page);
    await scrollTo(page, 3, 25, 0.3);
    await caretAt(page, 3, 25);
    // The section's height as last measured no longer counts: it comes back at one sheet until its pages are counted.
    await page.keyboard.type("z");
    await settlePanes(page);
    const was = await see(page, 3);
    await ROUTES[route].out(page);
    await settlePanes(page);
    await ROUTES[route].back(page);
    await expectBack(page, was, `${route}, after a letter`);
    await expectTypedAt(page, was);
  });
}

test("a row click returns to a visited section's line; a section not yet visited opens at its top", async ({ page }) => {
  await seed(page);
  await scrollTo(page, 3, 10, 0.3);
  await caretAt(page, 3, 12);
  const was = await see(page, 3);
  await scrollTo(page, 5, 10, 0.3);
  await caretAt(page, 5, 11);
  await showTuckedSidebar(page);
  await row(page, "Section 3").click();
  await expectBack(page, was, "the row of Section 3");
  await expect(page.locator(".sidebar .entry-row[data-open] .entry-main")).toHaveText("Section 3");
  await expectTypedAt(page, was);
  await showTuckedSidebar(page);
  await row(page, "Section 6").click();
  await settlePanes(page);
  const top = await page.locator(`.section-slot[data-entry="${idOf(6)}"]`).evaluate((el) => el.getBoundingClientRect().top - el.closest(".writer-scroll")!.getBoundingClientRect().top);
  expect(Math.abs(top), "Section 6, not visited yet, starts at the view's top").toBeLessThan(8);
  await expect(editorOf(page, 6)).toBeFocused();
  await page.keyboard.press("Z");
  await expect.poll(() => editorOf(page, 6).evaluate((el) => (el as any).editor.state.doc.textContent.slice(0, 3) as string)).toBe("ZS6");
});

test("a fragment opened, then the section's row: the line and the caret", async ({ page }) => {
  await seed(page);
  const s = await CASES["the caret on screen"](page);
  const was = await see(page, s);
  await showTuckedSidebar(page);
  await heading(page, "Fragments").click();
  await page.locator(".fragment-library .fragment-item .fragment-title").first().click();
  await page.getByRole("button", { name: "Open in editor" }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await settlePanes(page);
  await showTuckedSidebar(page);
  await row(page, "Section 3").click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
  // The Fragments panel may stay beside the page, which draws it smaller: the caret's own line is what keeps its height.
  for (const when of ["settled", "half a second on"]) {
    const now = await see(page, 3);
    expect(Math.abs(now.caret.y - was.caret.y), `${when}: the caret's line was at ${Math.round(was.caret.y)} px and is at ${Math.round(now.caret.y)}`).toBeLessThanOrEqual(LINE);
    expect([now.caret.from, now.caret.to, now.focus], when).toEqual([was.caret.from, was.caret.to, 3]);
    if (when === "settled") await page.waitForTimeout(500);
  }
  await expectTypedAt(page, was);
});

test("left at the very top with the caret further down, it comes back at the top", async ({ page }) => {
  await seed(page);
  await CASES["the caret on screen"](page);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = 0; });
  await settlePanes(page);
  for (const route of ["a second writing pane", "the Bibliography"]) {
    const was = await see(page, 3);
    expect(was.scrollTop).toBe(0);
    await ROUTES[route].out(page);
    await settlePanes(page);
    await ROUTES[route].back(page);
    await expect(page.locator(".section-scroll")).toHaveCount(1);
    await settlePanes(page);
    const now = await see(page, 3);
    expect.soft(now.scrollTop, route).toBe(0);
    expect([now.caret.from, now.focus], route).toEqual([was.caret.from, 3]);
  }
  await expectTypedAt(page, await see(page, 3));
});

test("scrolled and left in the same moment: the line is the one just scrolled to", async ({ page }) => {
  await seed(page);
  await scrollTo(page, 3, 10, 0.3);
  await caretAt(page, 3, 12);
  await page.waitForTimeout(300);
  // In one turn: scroll on by 900 px, read what is now drawn, press the Bibliography row.
  const was = await page.evaluate(() => {
    const sc = document.querySelector(".writer-scroll")!;
    sc.scrollTop += 900;
    const top = sc.getBoundingClientRect().top;
    const p = [...sc.querySelectorAll<HTMLElement>(".section-slot .ProseMirror > p")].find((p) => p.getBoundingClientRect().top >= top + 2)!;
    const [, s, n] = /^S(\d+) (\d+) /.exec(p.textContent!)!;
    const y = p.getBoundingClientRect().top - top;
    const button = [...document.querySelectorAll<HTMLElement>(".sidebar button")].find((b) => b.textContent!.trim() === "Bibliography")!;
    button.click();
    return { s: +s, n: +n, y };
  });
  await expect(page.locator(".bibliography-page")).toBeVisible();
  await manuscript(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
  const now = await see(page, 3, was);
  expect(Math.abs(now.ref.y - was.y), `S${was.s} ${was.n} was at ${Math.round(was.y)} px and is at ${Math.round(now.ref.y)}`).toBeLessThanOrEqual(LINE);
});

test("a section left at its top in a pane beside: its row shows that section, not the manuscript's top", async ({ page }) => {
  await seed(page);
  await CASES["the caret on screen"](page);
  await showTuckedSidebar(page);
  await row(page, "Section 4").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await settlePanes(page);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
  await showTuckedSidebar(page);
  await row(page, "Section 4").click();
  await settlePanes(page);
  const top = await page.locator(`.section-slot[data-entry="${idOf(4)}"]`).evaluate((el) => el.getBoundingClientRect().top - el.closest(".writer-scroll")!.getBoundingClientRect().top);
  expect(Math.abs(top), "Section 4 starts at the view's top").toBeLessThan(120);
  await expect(editorOf(page, 4)).toBeFocused();
});

/** The left pane of a split: scrolled by hand, then the other pane closed. */
const leftPane = '.split-pane[data-side="left"] .writer-scroll';
for (const [dy, caret] of [[300, "on"], [3000, "off"]] as const) {
  test(`the pane that stays scrolled by ${dy} px, the caret then ${caret} screen, and the other closed: the line then read, not the one left before`, async ({ page }) => {
    await seed(page);
    await CASES["the caret on screen"](page);
    await ROUTES["a second writing pane"].out(page);
    await settlePanes(page);
    const box = (await page.locator(leftPane).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < dy / 100; i++) await page.mouse.wheel(0, 100);
    await settlePanes(page);
    /** The caret's line, or the first paragraph that starts in view: which, and its share of the view's height. */
    const read = (n?: number) => page.locator(".writer-scroll").first().evaluate((sc, [caret, n]) => {
      const box = sc.getBoundingClientRect();
      if (caret === "on") {
        const { editor } = [...sc.querySelectorAll<any>(".ProseMirror")].find((e) => e.textContent.startsWith("S3 1 "));
        return { n: 0, share: (editor.view.coordsAtPos(editor.state.selection.head).top - box.top) / box.height };
      }
      const found = [...sc.querySelectorAll<HTMLElement>(".ProseMirror > p")].find((p) => (n ? p.textContent!.startsWith(`S3 ${n} `) : p.getBoundingClientRect().top >= box.top + 2))!;
      return { n: +/^S3 (\d+) /.exec(found.textContent!)![1], share: (found.getBoundingClientRect().top - box.top) / box.height };
    }, [caret, n] as const);
    const was = await read();
    expect(was.share).toBeGreaterThan(0);
    await ROUTES["a second writing pane"].back(page);
    await expect(page.locator(".section-scroll")).toHaveCount(1);
    await settlePanes(page);
    const now = await read(was.n);
    expect(Math.abs(now.share - was.share) * 756, `the line was at ${was.share.toFixed(2)} of the view, now ${now.share.toFixed(2)}`).toBeLessThanOrEqual(LINE);
  });
}

const caretInView = async (page: Page, s: number) => {
  const now = await see(page, s);
  expect(now.focus).toBe(s);
  expect(now.caret.y, "the caret is in view").toBeGreaterThan(0);
  expect(now.caret.y, "the caret is in view").toBeLessThan(now.height);
};

test("another section read, then the caret's written in beside a second pane: closing it stays with the caret", async ({ page }) => {
  await seed(page);
  await CASES["the caret off screen in another section"](page);
  await ROUTES["a second writing pane"].out(page);
  await settlePanes(page);
  await page.locator(`${leftPane} p`).filter({ hasText: /^S1 5 / }).click();
  await page.keyboard.type("zz");
  await settlePanes(page);
  await ROUTES["a second writing pane"].back(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
  await caretInView(page, 1);
});

test("the mode switched off beside a second pane, and on again later: no place from before", async ({ page }) => {
  const flip = async () => {
    await page.keyboard.press("ControlOrMeta+Shift+p");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Scroll through sections");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
    await settlePanes(page);
  };
  await seed(page);
  await CASES["the caret off screen in another section"](page);
  await ROUTES["a second writing pane"].out(page);
  await settlePanes(page);
  await flip();
  await ROUTES["a second writing pane"].back(page);
  await settlePanes(page);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await ROUTES["the Bibliography"].out(page);
  await flip();
  await ROUTES["the Bibliography"].back(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settlePanes(page);
  await caretInView(page, 1);
});

/** Section 3 starts in the lower half of the view with the caret in it, the end of Section 2 above it. For "a page more"
 *  Section 2 is first filled so that one more line needs a new sheet. */
async function readBelow(page: Page, mode: "pages" | "continuous") {
  await seed(page, mode);
  await scrollTo(page, 2, 40, 0.3);
  if (mode === "pages") await editorOf(page, 2).evaluate(async (el) => {
    const { editor } = el as unknown as { editor: any };
    const slot = el.closest(".section-slot")!;
    const rest = async () => { for (let i = 0; i < 8; i++) await new Promise(requestAnimationFrame); return slot.getBoundingClientRect().height; };
    const height = await rest();
    for (let i = 0; i < 60; i++) {
      editor.commands.insertContentAt(editor.state.doc.content.size, { type: "paragraph", content: [{ type: "text", text: `Filled ${i}.` }] });
      if (await rest() > height + 100) break;
    }
    const last = editor.state.doc.lastChild.nodeSize;
    editor.commands.deleteRange({ from: editor.state.doc.content.size - last, to: editor.state.doc.content.size });
    await rest();
  });
  await scrollTo(page, 3, 1, 0.6);
  await caretAt(page, 3, 1);
  await page.waitForTimeout(300);
}
/** The last paragraph of Section 2: its top below the view's top, and a point in its last line. */
const lastAbove = (page: Page) => editorOf(page, 2).evaluate((el) => {
  const all = [...el.children].filter((c) => c.tagName === "P");
  const p = all.at(-1)!;
  const range = document.createRange();
  range.selectNodeContents(p);
  const line = [...range.getClientRects()].at(-1)!;
  return { n: all.length - 1, y: p.getBoundingClientRect().top - el.closest(".writer-scroll")!.getBoundingClientRect().top, x: line.left + 20, top: line.top + line.height / 2, height: el.closest(".section-slot")!.getBoundingClientRect().height };
});

/** Where Section 2's paragraph `n` stands in the writing view now, and how high the section is. */
const paragraphAndHeight = (page: Page, n: number) => editorOf(page, 2).evaluate((el, n) => ({
  y: [...el.children].filter((c) => c.tagName === "P")[n].getBoundingClientRect().top - el.closest(".writer-scroll")!.getBoundingClientRect().top,
  height: el.closest(".section-slot")!.getBoundingClientRect().height,
}), n);
const WORK: Record<string, (page: Page) => Promise<void>> = {
  "a paste": (page) => clip(editorOf(page, 2), "paste", { give: { text: "First pasted.\n\nSecond pasted.\n\nThird pasted." } }),
  "Enter": (page) => page.keyboard.press("Enter"),
  "a line deleted": async (page) => {
    await page.keyboard.press("Shift+ArrowUp");
    await page.keyboard.press("Backspace");
  },
};
for (const [mode, work, route, at] of [
  ["continuous", "a paste", "the Bibliography", "rested"],
  ["continuous", "Enter", "a second writing pane", "rested"],
  ["continuous", "a line deleted", "the Bibliography", "rested"],
  ["pages", "Enter", "a second writing pane", "rested"],
  ["pages", "Enter", "the Bibliography", "at once"],
  ["pages", "Enter", "a narrower window", "rested"],
] as const) {
  test(`${mode}: ${work} at the end of the section above, ${at} after ${route}: the line clicked does not move`, async ({ page }) => {
    await readBelow(page, mode);
    const left = await lastAbove(page);
    if (route === "a narrower window") await page.setViewportSize({ width: 720, height: 900 });
    else {
      await ROUTES[route].out(page);
      await settlePanes(page);
      await ROUTES[route].back(page);
    }
    await expect(page.locator(".section-scroll")).toHaveCount(1);
    if (at === "rested") await settlePanes(page);
    const was = at === "rested" ? await lastAbove(page) : left;
    await page.mouse.click(was.x, was.top);
    // The browser hands the new selection to the editor a moment after the click.
    await expect.poll(() => editorOf(page, 2).evaluate((el) => { const { doc, selection } = (el as any).editor.state; return doc.content.size - selection.from < doc.lastChild.nodeSize; })).toBe(true);
    await WORK[work](page);
    await settlePanes(page);
    const now = await paragraphAndHeight(page, was.n);
    expect(Math.abs(now.height - was.height), "the section above changed its height").toBeGreaterThan(10);
    expect(Math.abs(now.y - was.y), `the paragraph clicked was at ${Math.round(was.y)} px and is at ${Math.round(now.y)}`).toBeLessThanOrEqual(2);
  });
}

test("pages: pressed and written in the section above before the pages are counted: the line pressed does not move", async ({ page }) => {
  await readBelow(page, "pages");
  const was = await lastAbove(page);
  await ROUTES["the Bibliography"].out(page);
  await settlePanes(page);
  // In the first frame that has Section 2's editor, its slot still held at the height it had.
  await page.evaluate(() => {
    const step = () => {
      const el = document.querySelector<any>('.section-slot.measured-block [aria-label="Writing editor, Section 2"]');
      if (!el?.editor) return void requestAnimationFrame(step);
      const { editor } = el;
      el.lastElementChild.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
      editor.view.focus();
      editor.commands.setTextSelection(editor.state.doc.content.size - 1);
      editor.view.dispatch(editor.state.tr.split(editor.state.selection.from));
      (window as any).__early = true;
    };
    requestAnimationFrame(step);
  });
  await ROUTES["the Bibliography"].back(page);
  await expect.poll(() => page.evaluate(() => (window as any).__early)).toBe(true);
  await settlePanes(page);
  const now = await paragraphAndHeight(page, was.n);
  expect(now.height, "one page more").toBeGreaterThan(was.height + 100);
  expect(Math.abs(now.y - was.y), `the paragraph pressed was at ${Math.round(was.y)} px and is at ${Math.round(now.y)}`).toBeLessThanOrEqual(2);
});

// Section 2's slot is held at the height it had with the old spacing until its pages are counted, while sections are still
// loading below. Section 3 fits on one page, so its own count does not start the line's hold again.
for (const [spacing, change] of [["Single", "shorter"], ["Double", "longer"]] as const) {
  test(`pages: the section above made ${change} beside a second pane, which is then closed and a key pressed at once: the caret's line does not move`, async ({ page }) => {
    await readBelow(page, "pages");
    await editorOf(page, 3).evaluate((el) => {
      const { editor } = el as unknown as { editor: any };
      const { doc } = editor.state;
      editor.commands.deleteRange({ from: doc.child(0).nodeSize + doc.child(1).nodeSize, to: doc.content.size });
    });
    await scrollTo(page, 3, 1, 0.6);
    await caretAt(page, 3, 1);
    await page.waitForTimeout(300);
    const was = await see(page, 3);
    const { height } = await lastAbove(page);
    await ROUTES["a second writing pane"].out(page);
    await settlePanes(page);
    await openDocumentSetup(page, "text");
    await chooseSetup(page, "lineSpacing", spacing);
    await closeDocumentSetup(page);
    await settlePanes(page);
    // A key pressed at once, before the pages are counted: the line's hold ends there, and what is right must be so without it.
    await page.evaluate(() => {
      const seen = new MutationObserver(() => {
        const el = document.querySelector('.section-slot.measured-block [aria-label="Writing editor, Section 3"]');
        if (!el) return;
        seen.disconnect();
        void (async () => {
          for (let i = 0; i < 1000 && !el.closest(".writer-scroll")!.scrollTop; i++) await null; // until the line is put back
          (window as any).__held = !!el.closest(".measured-block") && el.closest(".writer-scroll")!.scrollTop > 0;
          el.dispatchEvent(new KeyboardEvent("keydown", { key: "Shift", bubbles: true }));
        })();
      });
      seen.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["class"] });
    });
    await ROUTES["a second writing pane"].back(page);
    await expect(page.locator(".section-scroll")).toHaveCount(1);
    await settlePanes(page);
    expect(await page.evaluate(() => (window as any).__held), "the key came before the count").toBe(true);
    const now = await see(page, 3);
    const grew = (await lastAbove(page)).height - height;
    expect(change === "longer" ? grew : -grew, `Section 2 is ${change} by a page or more`).toBeGreaterThan(1000);
    expect(Math.abs(now.caret.y - was.caret.y), `the caret's line was at ${Math.round(was.caret.y)} px and is at ${Math.round(now.caret.y)}`).toBeLessThanOrEqual(LINE);
    expect([now.caret.from, now.focus]).toEqual([was.caret.from, 3]);
  });
}

// The end of the manuscript moves up while the sections above load: the browser cuts the scroll there, and that cut is not the
// reader's scrolling.
/** Leaves the caret near the end of the last section for Section 2 in a second pane, does `change` there, and closes the pane. */
async function fromTheEnd(page: Page, n: number, change: () => Promise<void>) {
  await caretAt(page, 6, n);
  await page.locator(".writer-scroll").evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await settlePanes(page);
  await page.waitForTimeout(300);
  const was = await see(page, 6);
  await showTuckedSidebar(page);
  await row(page, "Section 2").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await settlePanes(page);
  await change();
  await settlePanes(page);
  // Where the pane that stays shows the line now: that is the place the writer comes back to.
  const y = await page.locator('.split-pane[data-side="left"] .writing-surface').evaluate((el) => {
    const { view, state } = (el as any).editor;
    const c = view.coordsAtPos(state.selection.head);
    return (c.top + c.bottom) / 2 - el.closest(".writer-scroll")!.getBoundingClientRect().top;
  });
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  for (const when of ["settled", "half a second on"]) {
    await settlePanes(page);
    const now = await see(page, 6);
    expect.soft(Math.abs(now.caret.y - y), `${when}: the caret's line was at ${Math.round(y)} px of ${was.height} and is at ${Math.round(now.caret.y)}`).toBeLessThanOrEqual(LINE);
    if (when === "settled") await page.waitForTimeout(500);
  }
  await expectTypedAt(page, was);
}

test("Continuous: a letter typed in Section 2 in a second pane, the caret at the manuscript's end: its line does not move", async ({ page }) => {
  await seed(page, "continuous");
  await scrollTo(page, 6, 38, 0.3);
  await fromTheEnd(page, 38, async () => {
    await page.locator('.split-pane[data-side="right"] .writing-surface').evaluate((el) => {
      const { editor } = el as unknown as { editor: any };
      editor.view.dom.focus({ preventScroll: true });
      editor.commands.setTextSelection(5);
    });
    await page.keyboard.type("z");
  });
});

test("Page view: the text made shorter beside a second pane, the caret at the end of a last section of one page: its line does not move", async ({ page }) => {
  await seed(page);
  await scrollTo(page, 6, 1, 0.3);
  await editorOf(page, 6).evaluate((el) => {
    const { editor } = el as unknown as { editor: any };
    const { doc } = editor.state;
    let keep = 0;
    for (let i = 0; i < 7; i++) keep += doc.child(i).nodeSize;
    editor.commands.deleteRange({ from: keep, to: doc.content.size });
  });
  await settlePanes(page);
  await fromTheEnd(page, 7, async () => {
    await openDocumentSetup(page, "text");
    await chooseSetup(page, "lineSpacing", "Single");
    await closeDocumentSetup(page);
  });
});

test("Continuous: text deleted at the manuscript's end, then a slow scroll up: the view goes with every step", async ({ page }) => {
  await seed(page, "continuous");
  await scrollTo(page, 6, 38, 0.3);
  const scroller = page.locator(".writer-scroll");
  await scroller.evaluate((el) => { el.scrollTop = el.scrollHeight; });
  await settlePanes(page);
  await page.waitForTimeout(300);
  const before = await scroller.evaluate((el) => el.scrollTop);
  await editorOf(page, 6).evaluate((el) => {
    const { editor } = el as unknown as { editor: any };
    const { doc } = editor.state;
    let from = 0;
    for (let i = 0; i < 34; i++) from += doc.child(i).nodeSize;
    editor.commands.deleteRange({ from, to: doc.content.size });
  });
  await settlePanes(page);
  await page.waitForTimeout(300);
  const { cut, moved } = await scroller.evaluate(async (el, before) => {
    const from = el.scrollTop;
    for (let i = 0; i < 40; i++) {
      el.scrollTop -= 1;
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    return { cut: before - from, moved: from - el.scrollTop };
  }, before);
  expect(cut, "the browser cut the scroll").toBeGreaterThan(40);
  expect(moved).toBeGreaterThanOrEqual(38);
});
