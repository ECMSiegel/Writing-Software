import { expect, test, type Page } from "@playwright/test";
import { select } from "./pages-helpers";

test.use({ viewport: { width: 1440, height: 900 } });

const SHOTS = process.env.MY_SHOTS ? "node_modules/.cache/personal-word-beta/my53-shots" : "";
const TEXT =
  "The lantern burned low. The lantern burned low again. Then the lantern burned low once more. " +
  "A very long sentence follows here with many many words to make a tall bar among the short ones. Short one.";

const selected = (page: Page) => () => page.locator(".ProseMirror").first().evaluate((el) => el.ownerDocument.getSelection()?.toString() ?? "");

async function openViews(page: Page, text = TEXT, prepare?: (page: Page) => Promise<void>) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Language views");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
  if (prepare) await prepare(page);
  const focus = page.getByRole("button", { name: "Focus mode", exact: true });
  if (!(await focus.isVisible().catch(() => false))) {
    const more = page.getByRole("button", { name: "More formatting", exact: true });
    if (await more.isVisible().catch(() => false)) await more.click();
  }
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  const tabs = page.getByRole("tablist", { name: "Prose check" });
  await expect(tabs.getByRole("tab", { name: "Checks" })).toHaveAttribute("aria-selected", "true");
  await tabs.getByRole("tab", { name: "Views" }).click();
  const views = page.getByRole("region", { name: "Language views" });
  await expect(views.locator(".sentence-bar").first()).toBeVisible();
  return views;
}

test("Views tab lists common words, repeated phrases and sentence bars", async ({ page }) => {
  const views = await openViews(page);
  await expect(views.getByText("the lantern burned low", { exact: true })).toBeVisible();
  const bars = views.locator(".sentence-bar");
  await expect(bars).toHaveCount(5);
  // Every button is the full strip height; the bar inside it carries the length.
  expect(await bars.evaluateAll((els) => els.map((el) => Math.round(el.getBoundingClientRect().height)))).toEqual([48, 48, 48, 48, 48]);
  const heights = await bars.locator(".sentence-fill").evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
  expect(heights[3]).toBeGreaterThan(heights[4]);
  // Stays inside the window.
  const popover = page.locator(".toolbar-popover").filter({ has: views }).first();
  const box = (await popover.boundingBox())!;
  const view = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  // Muted token, no fill of its own.
  const bg = await bars.first().locator(".sentence-fill").evaluate((el) => getComputedStyle(el).backgroundColor);
  expect(bg).not.toBe("rgba(0, 0, 0, 0)");
});

test("a sentence bar selects its sentence by click and by Enter", async ({ page }) => {
  const views = await openViews(page);
  const bars = views.locator(".sentence-bar");
  await bars.nth(1).click();
  await expect.poll(selected(page)).toBe("The lantern burned low again.");
  await bars.nth(4).focus();
  await page.keyboard.press("Enter");
  await expect.poll(selected(page)).toBe("Short one.");
});

test("the strip is one tab stop with arrow keys, Home, End and Space", async ({ page }) => {
  const views = await openViews(page);
  const bars = views.locator(".sentence-bar");
  expect(await views.locator('.sentence-bar[tabindex="0"]').count()).toBe(1);
  expect(await views.locator('[role="listitem"]').count()).toBe(0);
  await bars.first().focus();
  await page.keyboard.press("ArrowRight");
  await expect(bars.nth(1)).toBeFocused();
  await page.keyboard.press("End");
  await expect(bars.nth(4)).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(bars.nth(3)).toBeFocused();
  await page.keyboard.press("Home");
  await expect(bars.nth(0)).toBeFocused();
  expect(await views.locator('.sentence-bar[tabindex="0"]').count()).toBe(1);
  await page.keyboard.press("Space");
  await expect.poll(selected(page)).toBe("The lantern burned low.");
});

test("a footnote marker does not shift the selected sentence, and selecting never edits the text", async ({ page }) => {
  const views = await openViews(page, "Alpha beta gamma. Delta epsilon. Zeta eta theta.", async (p) => {
    const editor = p.getByRole("textbox", { name: "Writing editor" });
    // Document position 18 is the end of "Alpha beta gamma." (the paragraph opens at 0, its text starts at 1).
    await select(editor, 18);
    await p.locator(".group-title").filter({ hasText: /^Research$/ }).click();
    await p.locator(".research-tabs").getByRole("button", { name: "Notes", exact: true }).click();
    await p.getByRole("button", { name: "Insert footnote at cursor" }).click();
    await expect(editor.locator("[data-footnote-id]")).toHaveCount(1);
    // Fail here, with a clear message, if the marker landed anywhere else.
    const textBeforeMarker = await editor.evaluate((el) => {
      const marker = el.querySelector("[data-footnote-id]")!;
      const range = el.ownerDocument.createRange();
      range.setStart(el, 0);
      range.setEndBefore(marker);
      return range.toString();
    });
    expect(textBeforeMarker, "the footnote marker must sit right after 'gamma.' before Views is opened").toBe("Alpha beta gamma.");
  });
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const before = await editor.innerHTML();
  const bars = views.locator(".sentence-bar");
  await expect(bars).toHaveCount(3);
  await bars.nth(2).click();
  await expect.poll(selected(page)).toBe("Zeta eta theta.");
  await bars.nth(1).click();
  await expect.poll(selected(page)).toBe("Delta epsilon.");
  await bars.nth(0).click();
  await expect.poll(selected(page)).toContain("Alpha beta gamma.");
  expect(await editor.innerHTML()).toBe(before);
});

test("a real hard break does not shift the selected sentence", async ({ page }) => {
  const views = await openViews(page, "Alpha beta gamma.", async (p) => {
    const editor = p.getByRole("textbox", { name: "Writing editor" });
    await editor.press("End");
    await p.keyboard.press("ControlOrMeta+Enter");
    await p.keyboard.type("Delta epsilon. Zeta eta theta.");
  });
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor.locator("br:not(.ProseMirror-trailingBreak)")).toHaveCount(1);
  const before = await editor.innerHTML();
  const bars = views.locator(".sentence-bar");
  await expect(bars).toHaveCount(3);
  await bars.nth(2).click();
  await expect.poll(selected(page)).toBe("Zeta eta theta.");
  await bars.nth(1).click();
  await expect.poll(selected(page)).toBe("Delta epsilon.");
  expect(await editor.innerHTML()).toBe(before);
});

test("switching section while Views is open shows the new section", async ({ page }) => {
  const views = await openViews(page);
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill("Second");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("textbox", { name: "Writing editor" }).fill("Zebra zebra zebra stripes.");
  const again = page.getByRole("region", { name: "Language views" });
  if (!(await again.isVisible().catch(() => false))) {
    await page.getByRole("button", { name: "Prose check", exact: true }).click();
    await page.getByRole("tab", { name: "Views" }).click();
  }
  await expect(again.getByText("zebra", { exact: true })).toBeVisible();
  await expect(again.getByText("lantern", { exact: true })).toHaveCount(0);
  void views;
});

const LONG = Array.from({ length: 300 }, (_, i) => `Sentence number ${i + 1} has ${"word ".repeat(1 + (i % 9))}inside it.`).join(" ");
for (const scheme of ["light", "dark"] as const) {
  test(`a long section keeps the Views popover inside a 1440x600 window (${scheme})`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 600 });
    await page.emulateMedia({ colorScheme: scheme });
    const views = await openViews(page, LONG);
    const bars = views.locator(".sentence-bar");
    await expect(bars).toHaveCount(300);
    const popover = page.locator(".toolbar-popover").filter({ has: views }).first();
    const box = (await popover.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(600);
    await bars.last().scrollIntoViewIfNeeded();
    const last = (await bars.last().boundingBox())!;
    expect(last.y).toBeGreaterThanOrEqual(box.y);
    expect(last.y + last.height).toBeLessThanOrEqual(box.y + box.height);
    expect(last.y + last.height).toBeLessThanOrEqual(600);
    await page.waitForTimeout(800);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/views-long-600-${scheme}.png` });
    await page.setViewportSize({ width: 1440, height: 900 });
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/views-long-900-${scheme}.png` });
  });
}

test("the Checks tab is the issue list as before", async ({ page }) => {
  await openViews(page);
  await page.getByRole("tab", { name: "Checks" }).click();
  await expect(page.getByRole("region", { name: "Prose issues" })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test(`Views tab screenshot (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await openViews(page);
    await page.waitForTimeout(800); // after the popover's open animation
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/views-${scheme}.png` });
  });
}
