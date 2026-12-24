import { test, expect } from "@playwright/test";
import { setPageView } from "./pages-helpers";
import { expectSharedEdge } from "./layout-helpers";
import { seedSections } from "./helpers/sectionScroll";
import { listAction } from "./helpers/toolbarMenus";
import { goToComments } from "./helpers/goToComments";
import { tabKey, backTabKey, lineStartKey } from "./helpers/tab";

async function create(page: any, title: string, template = "Blank") {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: template, exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  // These specs were written for continuous view; new projects now open paged, so state the view.
  await setPageView(page, false);
}

// WS-17: below about 996 px the workspace fit tucks the sidebar (WS-1), which gives the bar the whole window.
// "Toggle sidebar" brings it back docked for the session (W3), so the bar is as narrow as these tests need.
async function dockTuckedSidebar(page: any) {
  await expect(page.locator(".sidebar-shell.is-overlay:not(.is-revealed)")).toHaveCount(1);
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
}

test.use({ viewport: { width: 1280, height: 800 } });

test("formatting toolbar stays on one row", async ({ page }) => {
  await page.goto("/");
  await create(page, "Toolbar row");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  await expect(toolbar).toBeVisible();
  const box = await toolbar.boundingBox();
  expect(box?.height ?? 999).toBeLessThan(48);
});

test("Tab indents the paragraph and keeps focus in the editor", async ({
  page,
}) => {
  await page.goto("/");
  await create(page, "Indent test");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  // Exercise the same actual-text pointer entry as the indentation matrix.
  await editor.locator("p").first().click();
  await editor.pressSequentially("Indented paragraph.");
  await editor.press(lineStartKey(page));
  // Browser Home updates the DOM selection before ProseMirror consumes it.
  // Wait for the command's actual selection, not a transient DOM offset.
  await expect
    .poll(() =>
      editor.evaluate((element: any) => ({
        offset: element.editor.state.selection.$from.parentOffset,
        empty: element.editor.state.selection.empty,
        domOffset: window.getSelection()?.anchorOffset,
      })),
    )
    .toEqual({ offset: 0, empty: true, domOffset: 0 });
  await editor.press("Tab");
  await expect(editor).toBeFocused();
  await expect(editor.locator("p").first()).toHaveAttribute(
    "style",
    /text-indent: 0\.5in/,
  );
  await expect(editor.locator("p").first()).not.toHaveAttribute(
    "style",
    /margin-left/,
  );
  await editor.press("Shift+Tab");
  await expect(editor.locator("p").first()).toHaveAttribute(
    "style",
    /text-indent: 0px;/,
  );
});

test("Tab nests a bullet list item", async ({ page }) => {
  await page.goto("/");
  await create(page, "Nested list");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("First item");
  await listAction(page, "Bullet list");
  await editor.press("End");
  await editor.press("Enter");
  await editor.pressSequentially("Second item");
  await editor.press("Tab");
  await expect(editor.locator("ul ul li")).toHaveCount(1);
  await expect(editor.locator("ul ul li")).toHaveText("Second item");
});

test("Font family dropdown opens from the keyboard and changes the font", async ({
  page,
}) => {
  await page.goto("/");
  await create(page, "Font test");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Typeface sample");
  await editor.press("ControlOrMeta+a");
  const font = page.getByRole("button", { name: "Font family", exact: true });
  await font.focus();
  await font.press("Enter");
  await expect(
    page.getByRole("listbox", { name: "Font family" }),
  ).toBeVisible();
  // FP24: the list opens on the current font, now the System row at the end, so start from the top.
  await font.press("Home");
  for (let i = 0; i < 4; i++) await font.press("ArrowDown");
  await font.press("Enter");
  await expect(font).toContainText("Georgia");
  await expect(editor.locator('span[style*="Georgia"]').first()).toHaveText(
    "Typeface sample",
  );
});

const bar = (page: any) => page.getByRole("toolbar", { name: "Formatting" });
const moreRows = (page: any) =>
  page.getByRole("dialog", { name: "More formatting" });

// Groups that are on the bar and also listed in More would be a layout bug.
async function overflowReport(page: any) {
  return bar(page).evaluate((el: HTMLElement) => ({
    clientWidth: el.clientWidth,
    scrollWidth: el.scrollWidth,
    labels: el.hasAttribute("data-labels"),
    barLabels: [
      ...el.querySelectorAll(":scope > .toolbar-group .toolbar-label"),
    ].length,
  }));
}

test("icons only at every width", async ({ page }) => {
  await page.setViewportSize({ width: 2200, height: 900 });
  await page.goto("/");
  await create(page, "Icons only");
  await expect(bar(page)).not.toHaveAttribute("data-labels", /.*/);
  const visibleBarLabels = await bar(page)
    .locator(":scope > .toolbar-group .toolbar-label")
    .evaluateAll((els: HTMLElement[]) =>
      els.filter((el) => getComputedStyle(el).display !== "none").length,
    );
  expect(visibleBarLabels).toBe(0);
  const report = await overflowReport(page);
  expect(report.scrollWidth).toBeLessThanOrEqual(report.clientWidth);
});

test("a narrower format bar shows icons only", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto("/");
  await create(page, "Icon mode");
  await expect(bar(page)).not.toHaveAttribute("data-labels", /.*/);
  const bold = bar(page).getByRole("button", {
    name: "Bold (⌘B)",
    exact: true,
  });
  await expect(bold.locator(".toolbar-label")).toBeHidden();
  const report = await overflowReport(page);
  expect(report.clientWidth).toBeLessThan(1100);
  expect(report.scrollWidth).toBeLessThanOrEqual(report.clientWidth);
});

test("the default window keeps Insert on the bar", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.addInitScript(() => {
    localStorage.setItem(
      "folio.workspace.sidebar",
      JSON.stringify({ width: 270, pinned: true, hover: true }),
    );
  });
  await page.goto("/");
  await create(page, "Insert at default width");
  const toolbar = bar(page);
  const insertImage = toolbar.locator(
    ':scope > .toolbar-group button[aria-label="Insert image"], :scope > .toolbar-group button[aria-label="Insert"]',
  );
  const insertTable = toolbar.locator(
    ':scope > .toolbar-group button[aria-label="Insert table"], :scope > .toolbar-group button[aria-label="Insert"]',
  );
  await expect(insertImage).toBeVisible();
  await expect(insertTable).toBeVisible();
  // K1 frees 129 px by folding Link, Insert and Lists into two icon buttons, so indent, spacing and Page setup stay on the bar.
  for (const label of [
    "Decrease indent",
    "Increase indent",
    "Line and paragraph spacing",
    "Page setup",
  ]) {
    await expect(toolbar.getByRole("button", { name: label, exact: true })).toBeVisible();
  }
  const more = toolbar.getByRole("button", {
    name: "More formatting",
    exact: true,
  });
  await more.click();
  const menu = moreRows(page);
  for (const label of [
    "Text colour and highlight",
    "Align",
    "Page view",
    "Headings",
    "Focus mode",
    "Prose check",
  ]) {
    await expect(menu.getByRole("button", { name: label })).toBeVisible();
  }
  const report = await overflowReport(page);
  expect(report.scrollWidth).toBeLessThanOrEqual(report.clientWidth);
  await page.keyboard.press("Escape");
  const box = await toolbar.boundingBox();
  expect(box).not.toBeNull();
  const clip = {
    x: box!.x,
    y: box!.y,
    width: box!.width,
    height: box!.height,
  };
  await page.screenshot({
    path: "node_modules/.cache/personal-word-beta/ui3-e1/toolbar-light.png",
    clip,
  });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.screenshot({
    path: "node_modules/.cache/personal-word-beta/ui3-e1/toolbar-dark.png",
    clip,
  });
});

test("More lists labelled rows with shortcut hints and emphasizes the hovered row", async ({
  page,
}) => {
  await page.setViewportSize({ width: 520, height: 600 });
  await page.goto("/");
  await create(page, "More rows");
  await dockTuckedSidebar(page);
  await expect(bar(page).getByRole("button", { name: /^Bold/ })).toHaveCount(0);
  await bar(page)
    .getByRole("button", { name: "More formatting", exact: true })
    .click();
  const menu = moreRows(page);
  const bold = menu.getByRole("button", { name: "Bold (⌘B)", exact: true });
  await expect(bold.locator(".toolbar-label")).toHaveText("Bold");
  const shortcut = bold.locator(".popover-shortcut");
  await expect(shortcut).toHaveText("⌘B");
  const rowBox = await bold.boundingBox();
  const keyBox = await shortcut.boundingBox();
  expect(rowBox!.x + rowBox!.width - (keyBox!.x + keyBox!.width)).toBeLessThan(
    16,
  );
  await expect(bold).toHaveAttribute("data-popover-item", "");
  await bold.hover();
  await expect(bold).toHaveAttribute("data-highlighted", "");
  // wave 4: emphasis is a width-neutral text-shadow faux bold (no font-weight change)
  await expect(bold).not.toHaveCSS("text-shadow", "none");
  await bold.click();
  await expect(
    page.getByRole("textbox", { name: "Writing editor" }).locator("p").first(),
  ).toBeVisible();
});

// TB-4: Bold, Italic, Underline and Strikethrough fold last, so Bold is in More only on a bar this narrow (it folds
// below about 560 px of window; the bar is 250 px wide at 520).
test("a Bold row in More toggles bold", async ({ page }) => {
  await page.setViewportSize({ width: 520, height: 600 });
  await page.goto("/");
  await create(page, "More bold");
  await dockTuckedSidebar(page);
  await expect(bar(page).getByRole("button", { name: /^Bold/ })).toHaveCount(0);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Bold me");
  await editor.press("ControlOrMeta+a");
  await bar(page)
    .getByRole("button", { name: "More formatting", exact: true })
    .click();
  await moreRows(page)
    .getByRole("button", { name: "Bold (⌘B)", exact: true })
    .click();
  await expect(editor.locator("strong")).toHaveText("Bold me");
});

// K1/T3: effective scale is relative to the original 16 px icon artwork.
const bold = (page: any) =>
  page.getByRole("toolbar", { name: "Formatting" }).getByRole("button", { name: /^Bold/ });
const svgScale = (loc: any) =>
  loc.locator("svg").first().evaluate((el: Element) => {
    const m = new DOMMatrix(getComputedStyle(el).transform);
    return m.a * 1.5; // 24 px SVG artwork scaled to 16 px at rest.
  });

test("dock magnifies the hovered icon with neighbour falloff and no layout shift", async ({
  page,
}) => {
  await page.goto("/");
  await create(page, "Dock hover");
  const toolbar = page.getByRole("toolbar", { name: "Formatting" });
  const icons = toolbar.locator(".toolbar-icon:not([data-popover-item])");
  const before = await icons.evaluateAll((els) =>
    els.map((e) => Math.round(e.getBoundingClientRect().x * 100)),
  );
  const barH = (await toolbar.boundingBox())!.height;
  const b = (await bold(page).boundingBox())!;
  const cx = b.x + b.width / 2;
  const cy = b.y + b.height / 2;
  await page.mouse.move(cx - 60, cy);
  await page.mouse.move(cx, cy, { steps: 4 });
  await expect.poll(() => svgScale(bold(page))).toBeGreaterThan(1.45);
  expect(await svgScale(bold(page))).toBeLessThan(1.55);
  const scales = await icons.evaluateAll((els) =>
    els.map((e) => new DOMMatrix(getComputedStyle(e.querySelector("svg")!).transform).a * 1.5),
  );
  expect(Math.min(...scales)).toBeCloseTo(1, 3); // far icons stay at their 16 px resting size
  expect(scales.filter((s) => s > 1.2 && s < 1.45).length).toBeGreaterThan(0);
  expect(await icons.evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().x * 100)))).toEqual(before);
  expect((await toolbar.boundingBox())!.height).toBe(barH);
  await page.mouse.move(cx, cy + 300);
  // The scale eases back; allow for the last frame of the transition.
  await expect.poll(() => svgScale(bold(page)), { timeout: 1000 }).toBeLessThan(1.001);
});

test("dock: Reduce Motion means no magnification", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await create(page, "Dock reduced");
  const b = (await bold(page).boundingBox())!;
  await page.mouse.move(b.x + 2, b.y + 2);
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await page.waitForTimeout(250);
  expect(await svgScale(bold(page))).toBeCloseTo(1, 5);
});

test("dock: keyboard focus peaks instantly", async ({ page }) => {
  await page.goto("/");
  await create(page, "Dock keys");
  await bold(page).focus();
  await page.keyboard.press(backTabKey(page));
  await page.keyboard.press(tabKey(page));
  await expect(bold(page)).toBeFocused();
  expect(await svgScale(bold(page))).toBeCloseTo(1.5, 1);
  const dur = await bold(page).locator("svg").first().evaluate((el: Element) => getComputedStyle(el).transitionDuration);
  expect(dur).toBe("0s");
});

test("scissor uses the cursor paragraph and keeps dock geometry fixed", async ({ page }) => {
  await page.goto("/");
  await create(page, "Scissor paragraph");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const toolbar = bar(page);
  const scissor = toolbar.getByRole("button", { name: "Move to Fragments", exact: true });
  const comment = toolbar.getByRole("button", { name: "Comment on selection", exact: true });
  await expect(scissor).toBeDisabled();
  await expect(comment).toBeDisabled();
  const paragraph = "Keep this whole paragraph as a fragment.";
  await editor.fill(paragraph);
  await editor.press("End");
  await expect.poll(() => editor.evaluate((el: any) => el.editor.state.selection.empty)).toBe(true);

  await expect(scissor).toBeEnabled();
  await expect(comment).toBeEnabled();

  const geometry = () => toolbar.evaluate((el) => ({
    width: el.getBoundingClientRect().width,
    height: el.getBoundingClientRect().height,
    centers: [...el.querySelectorAll<HTMLElement>(".toolbar-icon")].map((button) => [
      button.getAttribute("aria-label"),
      button.getBoundingClientRect().left + button.getBoundingClientRect().width / 2,
    ]),
  }));
  // The toolbar re-measures its overflow after the view switch in create(); wait until the item list stops changing.
  let lastLabels = "";
  await expect.poll(async () => {
    const now = (await geometry()).centers.map(([label]) => label).join("|");
    const stable = now === lastLabels;
    lastLabels = now;
    return stable;
  }, { intervals: [300] }).toBe(true);
  const atRest = await geometry();
  const scissorSvgAtRest = (await scissor.locator("svg").boundingBox())!.width;
  await scissor.hover();
  await expect.poll(async () => (await scissor.locator("svg").boundingBox())!.width).toBeGreaterThan(scissorSvgAtRest);
  const hovered = await geometry();
  expect(hovered.width).toBeCloseTo(atRest.width, 1);
  expect(hovered.height).toBeCloseTo(atRest.height, 1);
  expect(hovered.centers.map(([label]) => label)).toEqual(atRest.centers.map(([label]) => label));
  hovered.centers.forEach(([, center], index) => {
    expect(Math.abs(center - atRest.centers[index][1])).toBeLessThanOrEqual(0.5);
  });
  await scissor.click();
  await expect(editor).not.toContainText(paragraph);
  await page.locator(".group-title").filter({ hasText: /^Fragments$/ }).click();
  await expect(page.locator(".fragment-library")).toContainText(paragraph);
});

test("comment on a collapsed cursor captures the whole paragraph", async ({ page }) => {
  await page.goto("/");
  await create(page, "Comment paragraph");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const paragraph = "Comment on this complete paragraph.";
  await editor.fill(paragraph);
  await editor.press("End");
  await expect.poll(() => editor.evaluate((el: any) => el.editor.state.selection.empty)).toBe(true);
  const comment = bar(page).getByRole("button", { name: "Comment on selection", exact: true });
  await expect(comment).toBeEnabled();
  await comment.click();
  await page.getByLabel("Comment", { exact: true }).fill("Paragraph comment");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await goToComments(page);
  await expect(page.locator("article.feature-item").filter({ hasText: "Paragraph comment" })).toContainText(paragraph);
});

test("format bar zoom, paragraph style and font dropdowns draw no border or fill", async ({ page }) => {
  await page.goto("/");
  await create(page, "Plain dropdowns");
  for (const name of ["Editor zoom", "Paragraph style", "Font family"]) {
    const trigger = bar(page).getByRole("button", { name, exact: true });
    await expect(trigger).toBeVisible();
    const style = await trigger.evaluate((el) => {
      const s = getComputedStyle(el);
      return {
        borders: [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth],
        background: s.backgroundColor,
      };
    });
    expect(style, name).toEqual({ borders: ["0px", "0px", "0px", "0px"], background: "rgba(0, 0, 0, 0)" });
    // Keyboard focus still shows a ring (outline), not a box.
    // A key press makes the focus keyboard-driven, so :focus-visible applies.
    await trigger.focus();
    await page.keyboard.press(backTabKey(page));
    await page.keyboard.press(tabKey(page));
    await expect(trigger).toBeFocused();
    const ring = await trigger.evaluate((el) => ({
      visible: el.matches(":focus-visible"),
      outline: getComputedStyle(el).outlineStyle,
    }));
    expect(ring, name).toEqual({ visible: true, outline: "solid" });
  }
});

test("Page setup offers six paper sizes and four linked margin fields", async ({ page }) => {
  await page.goto("/");
  await create(page, "Page setup boxes");
  await bar(page).getByRole("button", { name: "Page setup", exact: true }).click();
  const panel = page.getByRole("dialog", { name: "Page setup" });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: "Paper size" }).click();
  for (const name of ["Letter", "A4", "Legal", "A5", "B5", "Executive"])
    await expect(page.getByRole("option", { name, exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(panel.getByLabel("Link margins")).toBeChecked();
  for (const side of ["top", "right", "bottom", "left"]) {
    const input = panel.getByLabel(`${side} page margin in inches`);
    await expect(input).toBeVisible();
    await expect(input).toHaveAttribute("min", "0.5");
  }
});

test("format bar dropdowns held in More draw no border at a narrow width", async ({ page }) => {
  // At 460 px all three triggers have overflowed into More (measured: zoom from 520 px down).
  await page.setViewportSize({ width: 460, height: 800 });
  await page.goto("/");
  await create(page, "Narrow More boxes");
  await dockTuckedSidebar(page);
  await expect(bar(page).getByRole("button", { name: "Editor zoom", exact: true })).toHaveCount(0);
  await bar(page).getByRole("button", { name: "More formatting", exact: true }).click();
  const menu = moreRows(page);
  for (const name of ["Editor zoom", "Paragraph style", "Font family"]) {
    const trigger = menu.getByRole("button", { name, exact: true });
    await expect(trigger, name).toBeVisible();
    const borders = await trigger.evaluate((el) => {
      const s = getComputedStyle(el);
      return [s.borderTopWidth, s.borderRightWidth, s.borderBottomWidth, s.borderLeftWidth];
    });
    expect(borders, name).toEqual(["0px", "0px", "0px", "0px"]);
  }
});

// K4: Comment and Move to Fragments are two buttons at the end of the bar.
const endButtons = (page: any) => ({
  comment: bar(page).getByRole("button", { name: "Comment on selection", exact: true }),
  move: bar(page).getByRole("button", { name: "Move to Fragments", exact: true }),
  topLast: page.locator(".topbar > *:visible").last().locator("svg").last(), // the word is there, but not drawn (K3)
});

test("the last toolbar icon stands on the top bar's edge: Move to Fragments in a section, Comment alone in a fragment", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await page.goto("/");
  await create(page, "End buttons");
  const { comment, move, topLast } = endButtons(page);
  await expectSharedEdge(page, [topLast, move], "right");

  await bar(page).page().keyboard.press("Meta+Shift+p");
  await page.keyboard.type("new fragment");
  await page.keyboard.press("Enter");
  await page.getByLabel("Title", { exact: true }).fill("Loose idea");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("button", { name: "Rename fragment" })).toHaveText("Loose idea");
  await expect(move).toHaveCount(0);
  await expectSharedEdge(page, [topLast, comment], "right");
});

// In one pane the band is as wide as its groups; a split's bar spans both panes, so there is room to spare.
test("in a split, the two buttons stay together after the spare room", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 900 });
  await seedSections(page, { count: 2 });
  await page.locator(".sidebar .entry-main").filter({ hasText: /^Section 2$/ }).click({ modifiers: ["ControlOrMeta"] });
  await expect(page.locator(".split-pane")).toHaveCount(2);
  const { comment, move } = endButtons(page);
  const [first, second] = [(await comment.boundingBox())!, (await move.boundingBox())!];
  expect(Math.abs(second.x - (first.x + first.width))).toBeLessThanOrEqual(0.5);
  const more = bar(page).locator(".toolbar-group.is-end").locator("xpath=preceding-sibling::*[1]");
  const before = (await more.boundingBox())!;
  expect(first.x - (before.x + before.width), "the spare room is before the two").toBeGreaterThan(40);
});

test("a pointer click on Move to Fragments turns its icon", async ({ page }) => {
  await page.goto("/");
  await create(page, "Turning icon");
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.fill("Set this aside for later.");
  await editor.press("ControlOrMeta+a");
  const { move } = endButtons(page);
  await move.evaluate((button: Element) => {
    const icon = button.querySelector("svg")!;
    const animate = icon.animate.bind(icon);
    (window as any).turns = [];
    icon.animate = (frames: any, options: any) => {
      (window as any).turns.push(frames.map((f: any) => f.transform));
      return animate(frames, options);
    };
  });
  await move.click();
  await expect(editor).not.toContainText("Set this aside");
  await expect.poll(() => page.evaluate(() => (window as any).turns)).toEqual([["none", "rotate(-12deg)"], ["rotate(-12deg)", "none"]]);
});

const savedToolbar = (page: any, value: Record<string, string[]>) =>
  page.addInitScript((saved: string) => localStorage.setItem("folio.workspace.settings", saved), JSON.stringify(value));

test("with Comment and Move to Fragments hidden, no other group is pulled to the edge", async ({ page }) => {
  await savedToolbar(page, { "toolbar.hidden": ["comment", "fragments"] });
  await page.goto("/");
  await create(page, "Both hidden");
  const { comment, move } = endButtons(page);
  await expect(comment).toHaveCount(0);
  await expect(move).toHaveCount(0);
  await expect(bar(page).getByRole("button", { name: "Undo", exact: true })).toBeVisible();
  await expect(page.locator(".format-bar .flush-end")).toHaveCount(0);
});

test("a toolbar saved with the old group has both buttons where it stood", async ({ page }) => {
  await savedToolbar(page, { "toolbar.order": ["history", "right", "zoom"], "toolbar.hidden": ["right"] });
  await page.goto("/");
  await create(page, "Old order");
  const { comment, move } = endButtons(page);
  const redo = (await bar(page).getByRole("button", { name: "Redo", exact: true }).boundingBox())!;
  const zoom = (await bar(page).getByRole("button", { name: "Editor zoom", exact: true }).boundingBox())!;
  const [first, second] = [(await comment.boundingBox())!, (await move.boundingBox())!];
  expect(first.x).toBeGreaterThan(redo.x);
  expect(second.x).toBeGreaterThan(first.x);
  expect(zoom.x).toBeGreaterThan(second.x);
});
