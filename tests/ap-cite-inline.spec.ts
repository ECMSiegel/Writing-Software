import { expect, test, type Page } from "@playwright/test";
import { setPageView } from "./pages-helpers";

// AP-10: under APA a citation is drawn in the sentence ("(Okafor, 2019)") before the full stop, only free
// footnotes are numbered, and switching style never re-creates the editor (its undo history stays).

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await setPageView(page, false);
}

async function chooseStyle(page: Page, style: "APA 7" | "Chicago") {
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Writing", exact: true }).click();
  const row = page.locator('[data-setting="research.citationStyle"]');
  await row.scrollIntoViewIfNeeded();
  await row.getByRole("button", { name: "Citation style" }).click();
  await page.getByRole("option", { name: style, exact: true }).click();
  await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
}

async function openResearch(page: Page) {
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
}

async function citeBook(page: Page) {
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("Coastal Methods");
  await page.getByLabel("Authors", { exact: true }).fill("Tunde Okafor");
  await page.getByLabel("Year", { exact: true }).fill("2019");
  await page.getByRole("button", { name: "Cite here", exact: true }).click();
}

async function typeSentence(page: Page, text: string) {
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.click();
  await editor.pressSequentially(text);
  await page.keyboard.press("ControlOrMeta+End");
  return editor;
}

async function addFreeNote(page: Page) {
  await page.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
  await page.getByRole("button", { name: "Insert footnote at cursor" }).click();
}

test("APA: the citation reads in the sentence before the full stop, free notes are numbered, Chicago gives it back, undo survives", async ({ page }, testInfo) => {
  await create(page, "APA inline");
  const editor = await typeSentence(page, "Tide pools matter.");
  await chooseStyle(page, "APA 7");
  await openResearch(page);
  await citeBook(page);
  await expect(editor).toHaveText("Tide pools matter (Okafor, 2019).", { timeout: 3000 });
  const citation = editor.locator("[data-footnote-id]").first();
  await expect(citation).toHaveClass(/cite-inline/);
  await expect(citation).toHaveAttribute("aria-label", "Edit citation: (Okafor, 2019)");
  await page.screenshot({ path: testInfo.outputPath("apa-cited.png") });

  // Typing carries on after the full stop.
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type(" More");
  await expect(editor).toHaveText("Tide pools matter (Okafor, 2019). More");

  // A free-text footnote is numbered 1; the citation takes no number.
  await addFreeNote(page);
  const free = editor.locator("[data-footnote-id]:not(.cite-inline)");
  await expect(free).toHaveText("1");
  await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveCount(1);
  await page.screenshot({ path: testInfo.outputPath("apa-with-free-note.png") });

  // Back to Chicago: the citation is superscript 1, the free note 2.
  await chooseStyle(page, "Chicago");
  await expect(editor.locator("[data-footnote-id]")).toHaveText(["1", "2"]);
  await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveCount(0);
  await expect(editor).not.toContainText("Okafor");
  await page.screenshot({ path: testInfo.outputPath("chicago-after-switch.png") });

  // The editor was not re-created: its undo history still takes back the next typing.
  await editor.focus();
  await page.keyboard.press("ControlOrMeta+End");
  await page.keyboard.type("Zq");
  await expect(editor).toContainText("Zq");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor).not.toContainText("Zq");
  await expect(editor).toContainText("More");
});

// A 50-citation paper: typing after the engine has answered shows no pause. Measured in the page with a long-task
// observer (any task over 50 ms) and the largest gap between animation frames while 46 keys are typed. The Chicago
// run of the same paper is the comparison; only the APA run is asserted.
for (const style of ["Chicago", "APA 7"] as const) {
  test(`${style}: typing in a 50-citation paper shows no pause`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    await create(page, `${style} 50 citations`);
    const editor = await typeSentence(page, "Tide pools matter.");
    if (style === "APA 7") await chooseStyle(page, style);
    await openResearch(page);
    await citeBook(page);
    // focus(), not click(): the middle of a long paragraph is now often on a citation, and clicking one opens its card.
    for (let i = 1; i < 50; i++) {
      await editor.focus();
      await page.keyboard.press("ControlOrMeta+End");
      await page.keyboard.type(` Kelp ${i}.`);
      await page.getByRole("button", { name: "Cite here", exact: true }).first().click();
    }
    await expect(editor.locator("[data-footnote-id]")).toHaveCount(50);
    if (style === "APA 7") {
      await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveCount(50);
      await expect(editor.locator("[data-footnote-id].cite-inline").last()).toHaveText("(Okafor, 2019)", { timeout: 30_000 });
    }
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.evaluate(() => {
      const w = window as unknown as { __long: number[]; __gap: number };
      w.__long = [];
      w.__gap = 0;
      new PerformanceObserver((list) => list.getEntries().forEach((e) => w.__long.push(e.duration))).observe({ entryTypes: ["longtask"] });
      let last = performance.now();
      const tick = (now: number) => { w.__gap = Math.max(w.__gap, now - last); last = now; requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
    await page.keyboard.type(" The tide comes in and the tide goes out again.", { delay: 20 });
    await page.waitForTimeout(500);
    const result = await page.evaluate(() => {
      const w = window as unknown as { __long: number[]; __gap: number };
      return { longTasks: w.__long.map(Math.round), maxFrameGapMs: Math.round(w.__gap) };
    });
    await testInfo.attach("typing-pause", { body: JSON.stringify(result), contentType: "application/json" });
    console.log(`TYPING-PAUSE ${style} ` + JSON.stringify(result));
    // The numbers are the evidence (idle Mac: no long task, 17 ms between frames, same as Chicago). The assertion only
    // catches a freeze: other workers keep the Mac busy, and a busy Mac stretches every task several times over.
    if (style === "APA 7") {
      expect(Math.max(0, ...result.longTasks)).toBeLessThan(1000);
      expect(result.maxFrameGapMs).toBeLessThan(1000);
    }
  });
}

// SHOTS: the sentence with its citation and a free note, at rest, with the pointer over the citation and with the
// caret beside it (keyboard), light and dark, at three window widths, in both palettes, and with Reduce Motion.
for (const palette of ["Plain", "Color"] as const) {
  test(`SHOTS: the citation in the sentence, ${palette} palette`, async ({ page }, testInfo) => {
    test.setTimeout(240_000);
    await create(page, `APA shots ${palette}`);
    const editor = await typeSentence(page, "Tide pools matter.");
    await chooseStyle(page, "APA 7");
    await openResearch(page);
    await citeBook(page);
    await expect(editor.locator("[data-footnote-id].cite-inline")).toHaveText("(Okafor, 2019)", { timeout: 5000 });
    await editor.focus();
    await page.keyboard.press("ControlOrMeta+End");
    await page.keyboard.type(" Kelp forests shelter young fish.");
    await addFreeNote(page);
    await expect(editor.locator("[data-footnote-id]:not(.cite-inline)")).toHaveText("1");
    await page.getByRole("button", { name: "Close research" }).click();
    await page.getByRole("button", { name: "Settings", exact: true }).click();
    await page.getByRole("tab", { name: "Appearance", exact: true }).click();
    await page.getByRole("group", { name: "Palette" }).getByRole("button", { name: palette, exact: true }).click();
    await page.getByRole("dialog", { name: "Settings" }).getByRole("button", { name: "Close", exact: true }).click();
    const citation = editor.locator("[data-footnote-id].cite-inline").first();
    const shoot = async (state: string, width: number, scheme: string, reduced: boolean) => {
      await page.waitForTimeout(150);
      await page.screenshot({ path: testInfo.outputPath(`${state}-${palette}-${scheme}-${width}${reduced ? "-reduce" : ""}.png`) });
    };
    for (const width of [1600, 1280, 900]) {
      for (const scheme of ["light", "dark"] as const) {
        for (const reduced of width === 1280 ? [false, true] : [false]) {
          await page.emulateMedia({ colorScheme: scheme, reducedMotion: reduced ? "reduce" : "no-preference" });
          await page.setViewportSize({ width, height: 1000 });
          await page.mouse.move(5, 5);
          await shoot("rest", width, scheme, reduced);
          await citation.hover();
          await shoot("hover", width, scheme, reduced);
          await page.mouse.move(5, 5);
          // Keyboard: the caret just after the first sentence's citation.
          await editor.focus();
          await page.keyboard.press("ControlOrMeta+Home");
          for (let i = 0; i < 19; i++) await page.keyboard.press("ArrowRight");
          await shoot("focus-caret-beside-citation", width, scheme, reduced);
        }
      }
    }
  });
}
