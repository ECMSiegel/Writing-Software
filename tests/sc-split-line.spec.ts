import { expect, test, type Page } from "@playwright/test";
import { goToComments } from "./helpers/goToComments";
import { seedSections } from "./helpers/sectionScroll";
import { showTuckedSidebar } from "./helpers/settings";

// Card A5: leaving "Scroll through sections" (a second writing pane, Bibliography, Read, Comments, Projects, another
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

/** Layout, page breaks and any hold have finished: the scroll position and the paper have been still for 12 frames. */
const settle = (page: Page) => page.evaluate(() => new Promise<void>((resolve) => {
  let last = "";
  let still = 0;
  let frames = 0;
  const step = () => {
    const now = [...document.querySelectorAll<HTMLElement>(".writer-scroll")]
      .map((sc) => `${sc.scrollTop} ${sc.scrollHeight} ${sc.clientWidth} ${sc.querySelector(".editor-paper")?.getBoundingClientRect().width}`).join();
    still = now === last ? still + 1 : 0;
    last = now;
    if (still >= 12 || ++frames > 600) resolve();
    else requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}));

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
  await settle(page);
}

/** Scrolls so that paragraph `n` of section `s` starts at `share` of the view's height. */
async function scrollTo(page: Page, s: number, n: number, share: number) {
  // A section out of view is a place-holder: its slot comes into view first.
  await page.locator(".writer-scroll").evaluate((sc, id) => {
    const slot = sc.querySelector(`.section-slot[data-entry="${id}"]`)!;
    sc.scrollTop += slot.getBoundingClientRect().top - sc.getBoundingClientRect().top;
  }, idOf(s));
  await settle(page);
  await editorOf(page, s).evaluate((el, [s, n, share]) => {
    const p = [...el.querySelectorAll("p")].find((p) => p.textContent!.startsWith(`S${s} ${n} `))!;
    const sc = el.closest(".writer-scroll")!;
    sc.scrollTop += p.getBoundingClientRect().top - sc.getBoundingClientRect().top - sc.clientHeight * share;
  }, [s, n, share]);
  await settle(page);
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
  await settle(page);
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
  await settle(page);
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
  "Read": {
    out: async (page) => {
      await showTuckedSidebar(page);
      await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Read manuscript", exact: true }).click();
      await expect(page.locator(".writer")).toHaveCount(0);
    },
    back: manuscript,
  },
  "the Comments page": {
    out: async (page) => {
      await goToComments(page);
      await expect(page.locator(".writer")).toHaveCount(0);
    },
    back: manuscript,
  },
  "the Projects page": { out: toProjects, back: (page) => openProject(page, "Scroll trial") },
  "another project": {
    out: async (page) => {
      await toProjects(page);
      await openProject(page, "Second book");
      await expect(page.locator(".section-scroll")).toHaveCount(1);
      await settle(page);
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
  await settle(page);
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
  await settle(page);
  await ROUTES["a second writing pane"].back(page);
  await expectTypedAt(page, was);
});

test("the caret near its section's top, with the section before above it: the line does not move", async ({ page }) => {
  await seed(page);
  await scrollTo(page, 3, 1, 0.6);
  await caretAt(page, 3, 1);
  const was = await see(page, 3);
  await ROUTES["a second writing pane"].out(page);
  await settle(page);
  await ROUTES["a second writing pane"].back(page);
  await expectBack(page, was, "near the top of its section");
  await expectTypedAt(page, was);
});

test("the caret moved in the pane that stays: it is there on return", async ({ page }) => {
  await seed(page);
  await CASES["the caret on screen"](page);
  await ROUTES["a second writing pane"].out(page);
  await settle(page);
  await page.locator('.split-pane[data-side="left"] .writing-surface').evaluate((el) => {
    const { editor } = el as unknown as { editor: any };
    editor.view.dom.focus({ preventScroll: true });
    editor.commands.setTextSelection(editor.state.doc.content.size - 1);
  });
  await settle(page);
  await ROUTES["a second writing pane"].back(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settle(page);
  const now = await see(page, 3);
  expect(now.caret.at).toBe(now.caret.text.length);
  expect(now.focus).toBe(3);
  await expectTypedAt(page, now);
});

for (const [change, size] of [["a lower", { width: 1440, height: 640 }], ["a narrower", { width: 720, height: 900 }]] as const) {
  for (const at of Object.keys(CASES)) {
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
      await settle(page);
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
  await settle(page);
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
  await settle(page);
  await showTuckedSidebar(page);
  await row(page, "Section 3").click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settle(page);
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
  await settle(page);
  for (const route of ["a second writing pane", "the Bibliography"]) {
    const was = await see(page, 3);
    expect(was.scrollTop).toBe(0);
    await ROUTES[route].out(page);
    await settle(page);
    await ROUTES[route].back(page);
    await expect(page.locator(".section-scroll")).toHaveCount(1);
    await settle(page);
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
  await settle(page);
  const now = await see(page, 3, was);
  expect(Math.abs(now.ref.y - was.y), `S${was.s} ${was.n} was at ${Math.round(was.y)} px and is at ${Math.round(now.ref.y)}`).toBeLessThanOrEqual(LINE);
});

test("a section left at its top in a pane beside: its row shows that section, not the manuscript's top", async ({ page }) => {
  await seed(page);
  await CASES["the caret on screen"](page);
  await showTuckedSidebar(page);
  await row(page, "Section 4").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await settle(page);
  await page.getByRole("button", { name: "Close right pane" }).click();
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settle(page);
  await showTuckedSidebar(page);
  await row(page, "Section 4").click();
  await settle(page);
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
    await settle(page);
    const box = (await page.locator(leftPane).boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    for (let i = 0; i < dy / 100; i++) await page.mouse.wheel(0, 100);
    await settle(page);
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
    await settle(page);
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
  await settle(page);
  await page.locator(`${leftPane} p`).filter({ hasText: /^S1 5 / }).click();
  await page.keyboard.type("zz");
  await settle(page);
  await ROUTES["a second writing pane"].back(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settle(page);
  await caretInView(page, 1);
});

test("the mode switched off beside a second pane, and on again later: no place from before", async ({ page }) => {
  const flip = async () => {
    await page.keyboard.press("ControlOrMeta+Shift+p");
    await page.getByRole("combobox", { name: "Search commands" }).fill("Scroll through sections");
    await page.keyboard.press("Enter");
    await expect(page.getByRole("dialog", { name: "Command palette" })).toHaveCount(0);
    await settle(page);
  };
  await seed(page);
  await CASES["the caret off screen in another section"](page);
  await ROUTES["a second writing pane"].out(page);
  await settle(page);
  await flip();
  await ROUTES["a second writing pane"].back(page);
  await settle(page);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await ROUTES["the Bibliography"].out(page);
  await flip();
  await ROUTES["the Bibliography"].back(page);
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await settle(page);
  await caretInView(page, 1);
});
