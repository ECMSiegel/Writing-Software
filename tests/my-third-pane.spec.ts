import { test, expect, type Page } from "@playwright/test";
import { seedSections } from "./helpers/sectionScroll";
import { setPageView } from "./pages-helpers";
import { addSource } from "./helpers/addSource";
import { editorCaughtUp } from "./editor-sync";

// MY59: a third pane. Two panes still work as before (tests/split-view.spec.ts); a third opens beside
// them, each pane closes on its own, the toolbar follows the focused pane, and a pane container too narrow for 420 px per pane refuses.

const SHOTS = process.env.MY_SHOTS;

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toBeVisible();
  await setPageView(page, false);
}

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

const row = (page: Page, title: string) =>
  page.locator(".sidebar .entry-main").filter({ hasText: new RegExp("^" + title) });
const beside = (page: Page, title: string) => row(page, title).click({ modifiers: ["ControlOrMeta"] });
const pane = (page: Page, side: string) => page.locator(`.split-pane[data-side="${side}"]`);
const editor = (page: Page, side: "left" | "middle" | "right") =>
  page.getByRole("textbox", {
    name: side === "left" ? "Writing editor" : `Writing editor, ${side} pane`,
    exact: side === "left",
  });

async function threePanes(page: Page, title: string, extra: string[] = []) {
  await page.goto("/");
  await createProject(page, title);
  await addSection(page, "Two");
  await addSection(page, "Three");
  for (const name of extra) await addSection(page, name);
  await row(page, "Opening").click();
  await beside(page, "Two");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await beside(page, "Three");
  await expect(page.locator(".split-pane")).toHaveCount(3);
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1800, height: 900 });
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
});

test("a third pane opens beside two, the toolbar follows focus, each pane closes on its own", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await threePanes(page, "Third pane fixture");
  const crumb = page.getByRole("button", { name: "Rename section" });

  // Three panes, named left to right; the new one has focus; one shared bar.
  await expect(page.locator(".split-pane")).toHaveCount(3);
  for (const side of ["left", "middle", "right"]) await expect(pane(page, side)).toHaveCount(1);
  await expect(pane(page, "right")).toHaveAttribute("data-focused", "");
  await expect(crumb).toHaveText("Three");
  await expect(page.locator(".format-bar")).toHaveCount(1);
  await expect(page.locator(".split-toolbar .format-bar")).toHaveCount(1);
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Two", "Three"]);
  // Every pane has its own close button.
  for (const side of ["left", "middle", "right"])
    await expect(page.getByRole("button", { name: `Close ${side} pane` })).toHaveCount(1);
  // Nothing overflows sideways and no pane is squeezed.
  const widths = await page.locator(".split-pane").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(Math.min(...widths)).toBeGreaterThan(250);
  expect(await page.locator(".split-panes").evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);

  // Type in each pane: focus, the breadcrumb and the bar follow.
  await editor(page, "left").click();
  await expect(crumb).toHaveText("Opening");
  await page.keyboard.type("Left words");
  await editor(page, "middle").click();
  await expect(crumb).toHaveText("Two");
  await expect(pane(page, "middle")).toHaveAttribute("data-focused", "");
  await page.keyboard.type("Middle words");
  await editor(page, "right").click();
  await expect(crumb).toHaveText("Three");
  await page.keyboard.type("Right words");
  await expect(page.locator(".format-bar")).toHaveCount(1);

  // Mark the left and right editors, then close the middle pane: the others are the same editors.
  await page.evaluate(() => {
    const w = window as unknown as { __kept: Element[] };
    w.__kept = [
      document.querySelector('.split-pane[data-side="left"] .ProseMirror')!,
      document.querySelector('.split-pane[data-side="right"] .ProseMirror')!,
    ];
  });
  await page.getByRole("button", { name: "Close middle pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Three"]);
  await expect(editor(page, "left")).toContainText("Left words");
  await expect(editor(page, "right")).toContainText("Right words");
  const same = await page.evaluate(() => {
    const w = window as unknown as { __kept: Element[] };
    return [
      document.querySelector('.split-pane[data-side="left"] .ProseMirror') === w.__kept[0],
      document.querySelector('.split-pane[data-side="right"] .ProseMirror') === w.__kept[1],
    ];
  });
  expect(same).toEqual([true, true]);

  // Undo history survived the whole round trip. It goes back in the order things were done, whichever pane has the
  // keyboard: from the left pane Cmd+Z takes back the right pane's typing, the newest, and Shift+Cmd+Z returns it.
  await editor(page, "left").click();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(editor(page, "right")).not.toContainText("Right words");
  await expect(editor(page, "left")).toContainText("Left words");
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(editor(page, "right")).toContainText("Right words");

  // Close the left pane: the right one is now alone, still the same editor, bar and breadcrumb follow it.
  await page.getByRole("button", { name: "Close left pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(1);
  await expect(crumb).toHaveText("Three");
  await expect(page.getByRole("textbox", { name: "Writing editor", exact: true })).toContainText("Right words");
  expect(
    await page.evaluate(() => {
      const w = window as unknown as { __kept: Element[] };
      return document.querySelector(".split-pane .ProseMirror") === w.__kept[1];
    }),
  ).toBe(true);
  expect(errors).toEqual([]);
});

test("open beside with three panes open replaces the focused pane; with two it adds a third", async ({ page }) => {
  await threePanes(page, "Fourth entry fixture", ["Four"]);
  // Focus the middle pane, open Four beside: the middle pane is replaced, the count stays three.
  await editor(page, "middle").click();
  await row(page, "Four").hover();
  await page.getByRole("button", { name: "Open Four beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Four", "Three"]);
  await expect(pane(page, "middle")).toHaveAttribute("data-focused", "");
  // An entry already shown only moves focus.
  await row(page, "Three").hover();
  await page.getByRole("button", { name: "Open Three beside" }).click();
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Four", "Three"]);
  await expect(pane(page, "right")).toHaveAttribute("data-focused", "");
});

test("the first pane keeps its scroll position when a third pane opens and when another closes", async ({ page }) => {
  const longBody = Array.from({ length: 90 }, (_, i) => "Paragraph " + i + " with enough words to wrap a little.").join("\n");
  // Narrower panes rewrap the text, so the pixel offset may change; the paragraph at the top must not.
  const topParagraph = () =>
    page.evaluate(() => {
      const scroller = document.querySelector('.split-pane[data-side="left"] .writer-scroll') as HTMLElement;
      const edge = scroller.getBoundingClientRect().top;
      // At least half a line (12 px) must show: a sliver under the header is not the line being read.
      const first = [...scroller.querySelectorAll(".ProseMirror p")].find((p) => p.getBoundingClientRect().bottom > edge + 12);
      return `${first?.textContent?.slice(0, 12)} @${Math.round(scroller.scrollTop)}`;
    });
  const label = (value: string) => value.split(" @")[0];
  await page.goto("/");
  await createProject(page, "Scroll keeper three fixture");
  await addSection(page, "Two");
  await addSection(page, "Three");
  await row(page, "Opening").click();
  await editor(page, "left").fill(longBody);
  await editor(page, "left").evaluate((el: any) => el.editor.commands.setTextSelection(1)); // off screen: a caret in view would hold its own line
  const box = (await editor(page, "left").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.wheel(0, 1200);
  await page.waitForTimeout(200);
  const before = await topParagraph();
  expect(before).not.toMatch(/^Paragraph 0 /);
  const scroller = await page.locator(".split-pane .writer-scroll").elementHandle();
  await beside(page, "Two");
  await page.waitForTimeout(200);
  const withTwo = await topParagraph();
  await beside(page, "Three");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await page.waitForTimeout(200);
  const withThree = await topParagraph();
  expect(label(withTwo), `before ${before}, with two ${withTwo}`).toBe(label(before));
  expect(label(withThree), `before ${before}, with three ${withThree}`).toBe(label(before));
  await page.getByRole("button", { name: "Close middle pane" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.waitForTimeout(200);
  const afterClose = await topParagraph();
  expect(label(afterClose), `before ${before}, after close ${afterClose}`).toBe(label(before));
  // It is still the same scroller: the editor was never rebuilt.
  expect(await scroller!.evaluate((el) => el.isConnected && el === document.querySelector('.split-pane[data-side="left"] .writer-scroll'))).toBe(true);
});

test("a third pane is refused when any pane would be under 420 px, measured on the pane container", async ({ page }) => {
  const containerWidth = () => page.locator(".split-panes").evaluate((el) => el.getBoundingClientRect().width);
  const refused = page.getByText("A third pane needs at least 420 px for each pane.");
  await page.goto("/");
  await createProject(page, "Narrow fixture");
  await addSection(page, "Two");
  await addSection(page, "Three");
  await row(page, "Opening").click();
  await beside(page, "Two");
  await expect(page.locator(".split-pane")).toHaveCount(2);

  // 1440 px with the sidebar open: the container is about 1,160 px, so three panes would be under 420 each.
  await page.setViewportSize({ width: 1440, height: 800 });
  expect(await containerWidth()).toBeLessThan(1260);
  await beside(page, "Three");
  await expect(refused).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Two"]);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/refused-1440.png` });

  // The exact boundary: the container is 1,260 px (3 x 420) when the window is that much wider than it is now.
  const gap = 1440 - (await containerWidth());
  await page.setViewportSize({ width: Math.round(1259 + gap), height: 800 });
  expect(Math.round(await containerWidth())).toBe(1259);
  await beside(page, "Three");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.setViewportSize({ width: Math.round(1260 + gap), height: 800 });
  expect(Math.round(await containerWidth())).toBe(1260);
  await beside(page, "Three");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  const widths = await page.locator(".split-pane").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(419.5);
});

test("with the sidebar unpinned the container is the whole window, so 1440 px allows three panes", async ({ page }) => {
  await page.goto("/");
  await createProject(page, "Unpinned fixture");
  await addSection(page, "Two");
  await addSection(page, "Three");
  await row(page, "Opening").click();
  await beside(page, "Two");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.setViewportSize({ width: 1440, height: 800 });
  await page.getByRole("button", { name: "Unpin sidebar" }).click();
  await page.mouse.move(900, 400);
  expect(await page.locator(".split-panes").evaluate((el) => el.getBoundingClientRect().width)).toBeGreaterThanOrEqual(1260);
  await page.mouse.move(0, 400);
  await row(page, "Three").click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(3);
});

// Repair 1 of T496: the check measures the room the panes will have after the open, also when the
// panes are not on screen (Bibliography) and when an aside that the open closes narrows them (Research).
test("from Bibliography at a 1000 px window a third pane is refused; the two panes stay", async ({ page }) => {
  const refused = page.getByText("A third pane needs at least 420 px for each pane.");
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await page.goto("/");
  await createProject(page, "Bibliography fixture");
  await addSection(page, "Two");
  await addSection(page, "Three");
  await expect(page.locator(".save-status")).toHaveText("Saved");
  await addSource(page); // for the sidebar's Bibliography row
  await row(page, "Opening").click();
  await beside(page, "Two");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await page.getByRole("complementary", { name: "Project sidebar" }).getByRole("button", { name: "Bibliography", exact: true }).click();
  await expect(page.locator(".split-panes")).toHaveCount(0);
  await page.setViewportSize({ width: 1000, height: 800 });
  await beside(page, "Three");
  await expect(refused).toBeVisible();
  await expect(page.locator(".split-pane")).toHaveCount(0);
  await page.setViewportSize({ width: 1800, height: 900 });
  await row(page, "Two").click();
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Two"]);
});

test("at 1800 px with the sidebar pinned, a PDF opened beside from the Research aside makes a third pane", async ({ page }) => {
  const pdfBytes = Buffer.from("%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n", "ascii");
  const containerWidth = () => page.locator(".split-panes").evaluate((el) => el.getBoundingClientRect().width);
  await page.goto("/");
  await createProject(page, "PDF third fixture");
  await addSection(page, "Two");
  await row(page, "Opening").click();
  await beside(page, "Two");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const before = await containerWidth();
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.locator(".research-panel")).toBeVisible();
  const withAside = await containerWidth();
  expect(withAside).toBeLessThan(1260);
  await page.getByRole("button", { name: "Enter manually" }).click();
  await page.getByLabel("Title", { exact: true }).fill("A local source");
  await page.getByLabel("Authors", { exact: true }).fill("Ada Example");
  await page.getByLabel("Year", { exact: true }).fill("2026");
  const source = page.locator(".source-item").filter({ hasText: "A local source" });
  await source.locator('.source-pdf-field input[type="file"]').setInputFiles({ name: "source.pdf", mimeType: "application/pdf", buffer: pdfBytes });
  await source.locator("details.source-more").evaluate((el) => { (el as HTMLDetailsElement).open = true; });
  await expect(source.getByText("source.pdf", { exact: true })).toBeVisible();
  await source.getByRole("button", { name: "Open beside" }).click();
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.getByText("A third pane needs at least 420 px for each pane.")).toHaveCount(0);
  // A7: Research stays, the sidebar gives the three panes their room.
  await expect(page.locator(".research-aside")).toBeVisible();
  await expect(page.locator(".sidebar-shell")).toHaveClass(/is-overlay/);
  const widths = await page.locator(".split-pane").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  console.log(`T496 PDF beside: container ${before} before, ${withAside} with the aside, ${await containerWidth()} after; panes ${widths.join(", ")}`);
  expect(Math.min(...widths)).toBeGreaterThanOrEqual(419.5);
});

test("stored splits: the old two-pane shape opens, a three-pane split is remembered", async ({ page }) => {
  await threePanes(page, "Stored fixture");
  const key = await page.evaluate(() => Object.keys(localStorage).find((k) => k.startsWith("personal-word.split.") && k !== "personal-word.splitRatio")!);
  const stored = JSON.parse((await page.evaluate((k) => localStorage.getItem(k), key))!);
  expect(stored.panes).toHaveLength(3);
  expect(stored.ratios).toHaveLength(2);
  expect(stored.focused).toBe(2);

  const reopen = async () => {
    await page.reload();
    const projectRow = page.locator(".project-row").filter({ hasText: /^Stored fixture/ });
    if (await projectRow.first().isVisible().catch(() => false)) await projectRow.locator("button").first().click();
  };

  await reopen();
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Two", "Three"]);
  await expect(pane(page, "right")).toHaveAttribute("data-focused", "");

  // The shape stored before three panes, with the global ratio seeding the divider.
  await page.evaluate(
    ([k, left, right]) => {
      localStorage.setItem(k, JSON.stringify({ left, right: { kind: "entry", id: right }, focused: "right" }));
      localStorage.setItem("personal-word.splitRatio", "0.6");
    },
    [key, stored.panes[0].id, stored.panes[1].id] as const,
  );
  await reopen();
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".split-pane-title")).toHaveText(["Opening", "Two"]);
  await expect(pane(page, "right")).toHaveAttribute("data-focused", "");
  await expect(page.getByRole("separator", { name: "Resize split view" })).toHaveAttribute("aria-valuenow", "60");
});

test("two dividers resize their neighbours; a divider shows nothing after the pointer has gone", async ({ page }) => {
  await threePanes(page, "Dividers fixture");
  const dividers = page.locator(".split-divider");
  await expect(dividers).toHaveCount(2);
  const widthsOf = () => page.locator(".split-pane").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().width));
  const start = await widthsOf();
  const first = (await dividers.nth(0).boundingBox())!;
  await page.mouse.move(first.x + first.width / 2, first.y + first.height / 2);
  const resting = await dividers.nth(0).evaluate((el) => {
    const cs = getComputedStyle(el);
    return [cs.backgroundImage, cs.outlineStyle, cs.boxShadow];
  });
  await page.mouse.down();
  await page.mouse.move(first.x + 120, first.y + first.height / 2, { steps: 6 });
  await page.mouse.up();
  const moved = await widthsOf();
  expect(moved[0]).toBeGreaterThan(start[0] + 80);
  expect(moved[1]).toBeLessThan(start[1] - 80);
  expect(Math.abs(moved[2] - start[2])).toBeLessThanOrEqual(2);
  // Hover, then leave: the divider looks as it did at rest (no ring after the mouse, no extra line).
  await page.mouse.move(first.x + 120, first.y + 200);
  await page.mouse.move(first.x + 120, first.y + first.height / 2);
  await page.mouse.move(600, 20);
  const after = await dividers.nth(0).evaluate((el) => {
    const cs = getComputedStyle(el);
    return [cs.backgroundImage, cs.outlineStyle, cs.boxShadow];
  });
  expect(after).toEqual(resting);
  // The keyboard moves the second divider and stays inside the limits.
  await dividers.nth(1).focus();
  const before = await widthsOf();
  await page.keyboard.press("ArrowLeft");
  const nudged = await widthsOf();
  expect(nudged[1]).toBeLessThan(before[1]);
  expect(nudged[2]).toBeGreaterThan(before[2]);
  for (let i = 0; i < 40; i++) await page.keyboard.press("ArrowLeft");
  const squeezed = await widthsOf();
  const total = squeezed.reduce((a, b) => a + b, 0);
  expect(squeezed[1] / total).toBeGreaterThanOrEqual(0.19);
});

// Repair 1: a pane whose section disappears without a delete (here: undoing "Split section at cursor")
// closes, the pane left on screen shows the section that survives, and nothing it holds can be written
// back over a change made outside the editor.
test("undoing a split section that is open in a pane closes that pane; a later project Replace is kept", async ({ page }) => {
  const storedTexts = () =>
    page.evaluate(() => {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith("folio.preview.project.")) continue;
        const p = JSON.parse(localStorage.getItem(key)!);
        return Object.fromEntries(p.order.map((id: string) => {
          const e = p.entries.find((x: { id: string }) => x.id === id);
          return [e.title, e.text];
        })) as Record<string, string>;
      }
      return {} as Record<string, string>;
    });
  // The stored split: null when closed, otherwise any pane id the project no longer has.
  const storedSplit = () =>
    page.evaluate(() => {
      const key = Object.keys(localStorage).find((k) => k.startsWith("personal-word.split.") && k !== "personal-word.splitRatio");
      if (!key) return null;
      const projectKey = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
      const ids = JSON.parse(localStorage.getItem(projectKey)!).entries.map((e: { id: string }) => e.id);
      const split = JSON.parse(localStorage.getItem(key)!);
      return { panes: split.panes.length, missing: split.panes.filter((p: { kind: string; id: string }) => p.kind === "entry" && !ids.includes(p.id)).length };
    });
  const single = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await page.goto("/");
  await createProject(page, "Dead pane fixture");
  await single.fill("Opening cat.");
  await addSection(page, "Two");
  await single.fill("Second words.");
  await addSection(page, "Three");
  await single.fill("Alpha beta");
  await expect.poll(storedTexts).toEqual({ Opening: "Opening cat.", Two: "Second words.", Three: "Alpha beta" });

  // Two panes on the sections after the first: Two on the left, Three on the right (focused).
  await row(page, "Two").click();
  await beside(page, "Three");
  await expect(page.locator(".split-pane-title")).toHaveText(["Two", "Three"]);
  // The editor learns where an arrow key put the caret from the page's selectionchange, a few
  // milliseconds later. Scripted keys come faster than that (about 3 ms apart), and then the caret can
  // be put back where the editor last read it. So each key waits until the editor has the caret
  // where the key left it, as it always has between a person's key presses.
  const caretOffset = () =>
    editor(page, "right").evaluate((el) => (el as HTMLElement & { editor: { state: { selection: { $from: { parentOffset: number } } } } }).editor.state.selection.$from.parentOffset);
  await editor(page, "right").click();
  await editorCaughtUp(editor(page, "right")); // the click's focus and caret, which WebKit hands over a moment later
  await page.keyboard.press("End");
  await expect.poll(caretOffset).toBe(10);
  for (const offset of [9, 8, 7, 6]) {
    await page.keyboard.press("ArrowLeft");
    await expect.poll(caretOffset).toBe(offset);
  }
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Split section at cursor");
  await expect(page.getByRole("dialog", { name: "Command palette" }).getByRole("option").filter({ hasText: "Split section at cursor" })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(page.locator(".split-pane-title")).toHaveText(["Two", "New section"]);
  await expect(editor(page, "right")).toHaveText("beta");

  // Undo the split in the new section's pane: that section is gone, so its pane closes.
  await editor(page, "right").press("ControlOrMeta+z");
  await expect(row(page, "New section")).toHaveCount(0);
  await expect.poll(storedTexts).toEqual({ Opening: "Opening cat.", Two: "Second words.", Three: "Alpha beta" });
  await expect(page.locator(".split-panes[data-single] .split-pane")).toHaveCount(1);
  await expect(page.locator(".split-pane")).toHaveCount(1);
  await expect.soft.poll(storedSplit).toBeNull();
  await expect.soft(page.getByRole("button", { name: "Rename section" })).toHaveText("Two");
  await expect.soft(single).toHaveText("Second words.");

  // Replace across the project, then type in the editor on screen: the replacement stays. The first
  // word is only in Opening (shown by the old code, outside its dead split); the second only in Two.
  const replaceThenType = async (word: string, by: string, mark: string) => {
    await page.getByRole("textbox", { name: "Search project" }).fill(word);
    await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Replace with").fill(by);
    await dialog.getByRole("button", { name: "Replace all" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".notice")).toContainText("Replaced 1");
    await single.click();
    await page.keyboard.press("End");
    await page.keyboard.type(mark);
    await expect.poll(async () => Object.values(await storedTexts()).some((text) => text.endsWith(mark))).toBe(true);
    return storedTexts();
  };
  const first = await replaceThenType("cat", "dog", "!");
  expect(first.Opening.replace(/!$/, "")).toBe("Opening dog.");
  const second = await replaceThenType("Second", "Next", "?");
  expect(second.Opening.replace(/!$/, "")).toBe("Opening dog.");
  expect(second.Two.replace(/[!?]+$/, "")).toBe("Next words.");
});

// Repair 2: "Merge with next" into the section open beside it removes that pane; Open beside then
// opens a split that is on screen.
test("merging with the next section, open in the other pane, closes that pane; open beside works after", async ({ page }) => {
  const single = page.getByRole("textbox", { name: "Writing editor", exact: true });
  await page.goto("/");
  await createProject(page, "Merge pane fixture");
  await addSection(page, "Two");
  await single.fill("Second words.");
  await addSection(page, "Three");
  await single.fill("Third words.");
  await row(page, "Two").click();
  await beside(page, "Three");
  await expect(page.locator(".split-pane-title")).toHaveText(["Two", "Three"]);
  await editor(page, "left").click();
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Two");
  await page.keyboard.press("ControlOrMeta+Shift+p");
  await page.getByRole("combobox", { name: "Search commands" }).fill("Merge with next section");
  await expect(page.getByRole("dialog", { name: "Command palette" }).getByRole("option").filter({ hasText: "Merge with next section" })).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(row(page, "Three")).toHaveCount(0);
  await expect(page.locator(".split-panes[data-single] .split-pane")).toHaveCount(1);
  await expect(single).toContainText("Third words.");
  await expect(page.getByRole("button", { name: "Rename section" })).toHaveText("Two");
  await beside(page, "Opening");
  await expect(page.locator(".split-pane-title")).toHaveText(["Two", "Opening"]);
});

for (const scheme of ["light", "dark"] as const)
  for (const width of [1800, 1600])
    test(`shots: three panes at ${width} px, ${scheme}`, async ({ page }) => {
      test.skip(!SHOTS, "set MY_SHOTS to a folder to save screenshots");
      await page.emulateMedia({ colorScheme: scheme });
      await page.setViewportSize({ width, height: 800 });
      await threePanes(page, `Shots ${scheme} ${width}`);
      await editor(page, "left").click();
      await page.keyboard.type("The first pane keeps its words.");
      await editor(page, "middle").click();
      await page.keyboard.type("The middle pane has its own.");
      await page.screenshot({ path: `${SHOTS}/three-panes-${width}-${scheme}.png` });
    });

test("three panes with Scroll through sections on pauses the mode and renders ordinary panes", async ({ page }) => {
  await seedSections(page, { count: 4, scroll: true });
  await expect(page.locator(".section-scroll")).toHaveCount(1);
  await beside(page, "Section 2");
  await expect(page.locator(".split-pane")).toHaveCount(2);
  await expect(page.locator(".section-scroll")).toHaveCount(0);
  await beside(page, "Section 3");
  await expect(page.locator(".split-pane")).toHaveCount(3);
  await expect(page.locator(".split-pane-title")).toHaveText(["Section 1", "Section 2", "Section 3"]);
  await expect(editor(page, "middle")).toContainText("Section 2 body text.");
  await expect(editor(page, "right")).toContainText("Section 3 body text.");
});
