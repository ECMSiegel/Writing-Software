import { test, expect, type Page } from "@playwright/test";
import { backTabKey, tabKey } from "./helpers/tab";
import { showAids } from "./helpers/toolbarMenus";
import { create } from "./pages-helpers";

test.use({ viewport: { width: 1440, height: 900 } });

async function openProseCheck(page: Page, title = "Prose menu layout", text = "The the cat.") {
  await create(page, title);
  await page.getByRole("textbox", { name: "Writing editor" }).fill(text);
  await showAids(page);
  await page.getByRole("button", { name: "Prose check", exact: true }).click();
  await page.getByRole("checkbox", { name: "On", exact: true }).check();
  return page.getByRole("region", { name: "Prose issues" });
}

test("the status line is one short line and pagination is hidden on one page", async ({ page }) => {
  const issues = await openProseCheck(page);
  await expect(issues.getByText("1 issue", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Previous issue page" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Next issue page" })).toHaveCount(0);
});

test("issue list focus rings are not clipped by the scroller", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  const issues = await openProseCheck(page);
  const scroller = issues.locator(".prose-issues");
  const targets = [
    issues.locator(".prose-issue-select").first(),
    issues.locator(".prose-issue-dismiss").first(),
  ];
  for (const target of targets) {
    // Arrive by keyboard, so the ring is the :focus-visible one (a scripted focus after a click is not).
    await target.focus();
    await page.keyboard.press(backTabKey(page));
    await page.keyboard.press(tabKey(page));
    await expect(target).toBeFocused();
    expect(await target.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    // Outline box = the element's border box grown by outline-offset + outline-width.
    const { ring, view } = await target.evaluate((el) => {
      const style = getComputedStyle(el);
      const grow = parseFloat(style.outlineOffset) + parseFloat(style.outlineWidth);
      const rect = el.getBoundingClientRect();
      const box = el.closest(".prose-issues")!;
      const scroll = box.getBoundingClientRect();
      return {
        ring: { left: rect.left - grow, top: rect.top - grow, right: rect.right + grow, bottom: rect.bottom + grow },
        // The scroller's visible client rect: its border box minus borders and scrollbars.
        view: {
          left: scroll.left + box.clientLeft,
          top: scroll.top + box.clientTop,
          right: scroll.left + box.clientLeft + box.clientWidth,
          bottom: scroll.top + box.clientTop + box.clientHeight,
        },
      };
    });
    await expect(scroller).toBeVisible();
    expect(ring.left).toBeGreaterThanOrEqual(view.left - 0.01);
    expect(ring.top).toBeGreaterThanOrEqual(view.top - 0.01);
    expect(ring.right).toBeLessThanOrEqual(view.right + 0.01);
    expect(ring.bottom).toBeLessThanOrEqual(view.bottom + 0.01);
  }
});

test("FP3A: five issues are flat rows, no card borders, short, still select the words", async ({ page }) => {
  const issues = await openProseCheck(page, "Flat issue rows", "The the cat. A a dog. To to bird. In in fish. Of of cow.");
  const rows = issues.locator(".prose-issue-row");
  await expect(rows).toHaveCount(5);
  const info = await issues.evaluate((el) => {
    const px = (v: string) => parseFloat(v) || 0;
    const sel = [...el.querySelectorAll<HTMLElement>(".prose-issue-select")].map((b) => {
      const s = getComputedStyle(b);
      return { l: px(s.borderLeftWidth), r: px(s.borderRightWidth), t: px(s.borderTopWidth) };
    });
    const list = el.querySelector<HTMLElement>(".prose-issues")!;
    const rs = [...list.querySelectorAll<HTMLElement>(".prose-issue-row")].map((r) => {
      const s = getComputedStyle(r);
      return { l: px(s.borderLeftWidth), r: px(s.borderRightWidth), t: px(s.borderTopWidth), b: px(s.borderBottomWidth) };
    });
    // TB-7 puts each reason on its own line under its excerpt: count each part's drawn lines and take one line's height.
    const lines = (span: Element) => {
      const range = document.createRange();
      range.selectNodeContents(span);
      return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
    };
    const parts = [...list.querySelectorAll<HTMLElement>(".prose-issue-select")].map((b) => [...b.children].map(lines));
    const messageLine = list.querySelector<HTMLElement>(".prose-issue-select span:last-child")!.getBoundingClientRect().height;
    return { sel, rs, parts, messageLine, height: list.getBoundingClientRect().height, maxHeight: getComputedStyle(list).maxHeight, scrolls: list.scrollHeight > list.clientHeight };
  });
  for (const b of info.sel) expect(b).toEqual({ l: 0, r: 0, t: 0 });
  for (const [i, b] of info.rs.entries()) {
    expect([b.l, b.r, b.t]).toEqual([0, 0, 0]);
    expect(b.b).toBe(i < info.rs.length - 1 ? 1 : 0);
  }
  expect(info.scrolls).toBe(false);
  // Short rows: one line of excerpt and one line of reason under it (TB-7 stacks the reason there so every reason
  // starts at the same x). Pitch: the compact row height (28 px) plus that one reason line, and the 1 px line under
  // every row but the last. (Before TB-7 the reason sat beside the excerpt and the pitch was 28 px.)
  expect(info.parts, "each excerpt and each reason is one line").toEqual(Array(5).fill([1, 1]));
  expect(info.messageLine).toBeGreaterThan(0);
  expect(info.height).toBeLessThanOrEqual(5 * (28 + info.messageLine) + 4 + 1);
  await rows.nth(1).locator(".prose-issue-select").click();
  await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe("a");
  await expect(rows.nth(1).getByRole("button", { name: "Dismiss this issue once" })).toBeVisible();
});

// FP3A repair: a long issue list stays inside the window and scrolls inside the list.
async function openLongList(page: any, title: string) {
  const issues = await openProseCheck(page, title, "The the cat sat. ".repeat(40));
  await expect(issues.locator(".prose-issue-row").nth(39)).toBeAttached();
  return issues;
}

async function expectInsideWindow(issues: any) {
  // Wait for the popover's reveal to settle before measuring.
  await issues.evaluate((el: HTMLElement) => Promise.all(el.closest(".popover")!.getAnimations({ subtree: true }).map((a) => a.finished)));
  const m = await issues.evaluate((el: HTMLElement) => {
    const list = el.querySelector<HTMLElement>(".prose-issues")!;
    // The outermost popover is the box the window holds: at 900 px wide Prose check opens inside More, whose own
    // window-bounded box scrolls the nested panel.
    let pop = el.closest<HTMLElement>(".popover")!;
    for (let up = pop.parentElement?.closest<HTMLElement>(".popover"); up; up = up.parentElement?.closest<HTMLElement>(".popover")) pop = up;
    return { bottom: pop.getBoundingClientRect().bottom, inner: window.innerHeight, scroll: list.scrollHeight, client: list.clientHeight };
  });
  expect(m.bottom, "popover bottom inside the window").toBeLessThanOrEqual(m.inner);
  expect(m.scroll, "the list scrolls inside itself").toBeGreaterThan(m.client);
}

test("FP3A: 40 issues stay inside the window; the list scrolls", async ({ page }) => {
  const issues = await openLongList(page, "Long issue list");
  await expectInsideWindow(issues);
  // The last issue can be reached by scrolling the list.
  const last = issues.locator(".prose-issue-row").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last.getByRole("button", { name: "Dismiss this issue once" })).toBeInViewport();
});

test("FP3A shot: long issue list (light, 900)", async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  const issues = await openLongList(page, "Long list shots");
  await expectInsideWindow(issues);
  const last = issues.locator(".prose-issue-row").last();
  await last.scrollIntoViewIfNeeded();
  await expect(last.getByRole("button", { name: "Dismiss this issue once" })).toBeInViewport();
});
