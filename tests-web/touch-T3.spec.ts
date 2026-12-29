// Tapping and hovering on an iPad (card T3): nothing may need a hover, nothing may stay lit after a tap, and a
// mouse or a trackpad on the same screen still hovers. Playwright's WebKit with a touch flag is not iPad Safari.
import { readFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { openDoor } from "./door";
import { finger } from "./finger";

const PORTRAIT = { width: 834, height: 1194 };
const LANDSCAPE = { width: 1194, height: 834 };

async function open(page: Page) {
  await openDoor(page);
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await page.evaluate((seen) => localStorage.setItem("personal-word.lastSeenVersion", seen), version);
  await page.evaluate(async () => {
    const { webHome, newProject, entry } = window.door;
    const project = newProject("Tides");
    const text = (words: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
    for (const name of ["Second", "Third"]) {
      const section = entry("section", name);
      section.text = `The words of ${name}.`;
      section.content = text(section.text);
      project.entries.push(section);
      project.order.push(section.id);
    }
    await webHome.createProject(project, []);
  });
  await page.goto("/");
  await page.locator("[data-key]", { hasText: "Tides" }).first().tap();
  await expect(page.getByRole("textbox", { name: "Writing editor" }).first()).toBeVisible();
}

const shell = (page: Page) => page.locator(".sidebar-shell");
const row = (page: Page, name: string) => page.locator(".sidebar .entry-row", { hasText: name });
const header = (page: Page, name: string) => page.locator(".sidebar .group-title", { hasText: name }).first();
const current = (page: Page) => page.locator(".breadcrumb-title");

/** The sidebar as a sheet over the page, as on an iPad held upright. */
async function showSidebar(page: Page) {
  if (!(await page.locator(".sidebar-shell.is-pinned, .sidebar-shell.is-revealed").count())) await page.locator(".sidebar-edge").tap();
  await expect(row(page, "Opening")).toBeInViewport();
}

/** What a finger set down this far from the middle of a control would press: true when it is that control. */
const reaches = (control: Locator, dx: number, dy: number) => control.evaluate((el, [x, y]) => {
  const box = el.getBoundingClientRect();
  const hit = document.elementFromPoint(box.left + box.width / 2 + x, box.top + box.height / 2 + y);
  return !!hit && el.contains(hit);
}, [dx, dy] as const);

const opacity = (at: Locator) => at.evaluate((el) => getComputedStyle(el).opacity);
const weight = (at: Locator) => at.evaluate((el) => getComputedStyle(el).textShadow);

/** A finger (or, with "pen", a pencil on the glass) resting on a control, then lifted. Chromium only. */
async function hold(page: Page, control: Locator, ms: number) {
  const box = (await control.boundingBox())!;
  const touch = await page.context().newCDPSession(page);
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await touch.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [at] });
  await page.waitForTimeout(ms);
  await touch.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}

/** A pencil that hovers (iPad Pro from 2022): held over the glass it sends moves with nothing down. Chromium only. */
async function pencil(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "mouseMoved" | "mousePressed" | "mouseReleased", x: number, y: number, buttons = 0) =>
    cdp.send("Input.dispatchMouseEvent", { type, x, y, buttons, pointerType: "pen", clickCount: 1, button: type === "mouseMoved" ? "none" : "left" });
  return {
    over: (x: number, y: number) => send("mouseMoved", x, y),
    async tap(x: number, y: number) { await send("mousePressed", x, y, 1); await send("mouseReleased", x, y); },
    /** Out of reach of the glass. CDP has no such thing, so the event a browser sends for it. */
    away: () => page.evaluate(() => { document.body.dispatchEvent(new PointerEvent("pointerout", { pointerType: "pen", bubbles: true })); }),
  };
}

const middle = async (at: Locator) => {
  const box = (await at.boundingBox())!;
  return [box.x + box.width / 2, box.y + box.height / 2] as const;
};

test.describe("upright", () => {
  test.use({ viewport: PORTRAIT, screen: PORTRAIT, hasTouch: true });

  test("a tap leaves no hover look behind, and a mouse or trackpad still hovers", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    const fold = header(page, "Fragments");
    const resting = await weight(fold);
    expect(resting).toBe("none");
    await fold.tap();
    await page.waitForTimeout(200);
    expect(await weight(fold)).toBe("none");
    // The same screen with a trackpad.
    await showSidebar(page);
    await page.mouse.move(0, 600);
    await fold.hover();
    await expect.poll(() => weight(fold)).not.toBe("none");
    // And the finger again.
    await page.getByRole("button", { name: "Snapshot", exact: true }).tap({ force: true });
    await expect.poll(() => weight(fold)).toBe("none");
  });

  test("what only a hover showed is there to tap", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    for (const at of [
      page.locator(".sidebar .sidebar-group", { hasText: "Fragments" }).locator(".group-actions").first(),
      page.locator(".sidebar-pin"),
    ]) expect(await opacity(at)).toBe("1");
    await row(page, "Second").locator(".entry-main").tap();
    expect(await opacity(page.locator(".breadcrumb .delete-entry"))).toBe("1");
  });

  test("a row's buttons are on the open row only, and a tap at another row's end opens that row", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    const openRow = row(page, "Opening");
    await expect(openRow.locator(".reorder")).toHaveCSS("opacity", "1");
    await expect(row(page, "Third").locator(".reorder")).toHaveCSS("opacity", "0");
    // The label leaves room for them.
    const room = await openRow.locator(".entry-main").evaluate((el) => parseFloat(getComputedStyle(el).paddingRight));
    expect(room).toBe(48);
    // The sheet has finished sliding in.
    await page.waitForTimeout(400);
    // Where Third's "open beside" would be.
    const third = (await row(page, "Third").boundingBox())!;
    const end = (await openRow.locator(".reorder button").last().boundingBox())!;
    const there = { x: end.x + end.width / 2, y: third.y + third.height / 2 };
    await page.touchscreen.tap(there.x, there.y);
    await expect(current(page)).toHaveText("Third");
    await expect(page.locator(".split-divider")).toHaveCount(0);
  });

  test("the hidden sidebar: a tap on its edge shows it, a tap outside or on a row puts it away", async ({ page }) => {
    await open(page);
    await expect(shell(page)).not.toHaveClass(/is-revealed|is-pinned/);
    await page.locator(".sidebar-edge").tap();
    await expect(shell(page)).toHaveClass(/is-revealed/);
    // It stays while nothing else is touched.
    await page.waitForTimeout(700);
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await page.touchscreen.tap(PORTRAIT.width - 40, PORTRAIT.height / 2);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await page.locator(".sidebar-edge").tap();
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await row(page, "Second").locator(".entry-main").tap();
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await expect(current(page)).toHaveText("Second");
    await page.locator(".sidebar-edge").tap();
    await expect(shell(page)).toHaveClass(/is-revealed/);
  });

  test("Focus mode's bar comes for a tap near the top and goes for a tap below", async ({ page }) => {
    await open(page);
    await page.getByRole("textbox", { name: "Writing editor" }).first().tap();
    await page.keyboard.press("Meta+Shift+f");
    const bar = page.locator(".writer > .format-bar").first();
    await expect(bar).toHaveAttribute("data-focus-hidden", "");
    await expect(bar).not.toHaveAttribute("data-toolbar-revealed", "");
    await page.waitForTimeout(400);
    const top = (await page.locator(".writer").first().boundingBox())!.y;
    await page.touchscreen.tap(PORTRAIT.width / 2, top + 20);
    await expect(bar).toHaveAttribute("data-toolbar-revealed", "");
    await page.touchscreen.tap(PORTRAIT.width / 2, PORTRAIT.height / 2);
    await expect(bar).not.toHaveAttribute("data-toolbar-revealed", "");
  });

  test("a hovering pencil opens no sidebar, and does not shut the one it tapped open", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can be given a pencil");
    await open(page);
    const pen = await pencil(page);
    // Passing the left edge, as a hand does while it writes.
    await pen.over(2, 600);
    await page.waitForTimeout(500);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await pen.tap(2, 600);
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await page.waitForTimeout(400);
    await pen.over(700, 600);
    await page.waitForTimeout(1000);
    await expect(shell(page)).toHaveClass(/is-revealed/);
  });

  test("a pencil's hover lights, stays through its tap, goes with it, and takes no second tap", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can be given a pencil");
    await open(page);
    const pen = await pencil(page);
    // The open project's tab: a tap on it moves nothing.
    const tab = page.locator(".project-tab button", { hasText: "Tides" }).first();
    const [x, y] = await middle(tab);
    await pen.over(x, y);
    await expect.poll(() => weight(tab)).not.toBe("none");
    await pen.tap(x, y);
    expect.soft(await weight(tab), "no blink as it touches").not.toBe("none");
    await pen.over(x + 1, y);
    await pen.away();
    expect.soft(await weight(tab), "nothing lit once it is gone").toBe("none");
    // A row that is not open: its buttons come under the pencil, and the first tap presses the one aimed at.
    await showSidebar(page);
    await page.waitForTimeout(400);
    const at = await middle(row(page, "Third").locator(".reorder button").first());
    await pen.over(...at);
    await expect(row(page, "Third").locator(".reorder")).toHaveCSS("opacity", "1");
    await pen.tap(...at);
    await expect(page.getByRole("menu")).toBeVisible();
    await expect(current(page)).toHaveText("Opening");
  });

  test("a pencil passing over the top of the writing does not bring Focus mode's bar, and a tap does", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can be given a pencil");
    await open(page);
    await page.getByRole("textbox", { name: "Writing editor" }).first().tap();
    await page.keyboard.press("Meta+Shift+f");
    const bar = page.locator(".writer > .format-bar").first();
    await expect(bar).toHaveAttribute("data-focus-hidden", "");
    await page.waitForTimeout(400);
    const top = (await page.locator(".writer").first().boundingBox())!.y;
    const pen = await pencil(page);
    await pen.over(PORTRAIT.width / 2, top + 20);
    await page.waitForTimeout(400);
    await expect(bar).not.toHaveAttribute("data-toolbar-revealed", "");
    await pen.tap(PORTRAIT.width / 2, top + 20);
    await expect(bar).toHaveAttribute("data-toolbar-revealed", "");
  });

  test("a tap shows no tip", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Toggle sidebar" }).tap();
    await page.waitForTimeout(1200);
    await expect(page.getByRole("tooltip")).toHaveCount(0);
    await expect(page.locator(".overflow-tip")).toHaveCount(0);
  });

  test("a held finger shows the tip once it lifts, and does not press", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can be given a real held finger");
    await open(page);
    const toggle = page.getByRole("button", { name: "Toggle sidebar" });
    await expect(shell(page)).not.toHaveClass(/is-revealed|is-pinned/);
    await hold(page, toggle, 900);
    await expect(page.locator(".overflow-tip")).toContainText("sidebar", { ignoreCase: true });
    await expect(shell(page)).not.toHaveClass(/is-pinned/);
    // The next tap presses as ever, and puts the tip away.
    await toggle.tap();
    await expect(page.locator(".overflow-tip")).toHaveCount(0);
    await expect(shell(page)).toHaveClass(/is-revealed|is-pinned/);
  });

  test("a row's hold menu has Select for a finger, and not for a mouse", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    // The sheet has finished sliding in.
    await page.waitForTimeout(400);
    const second = row(page, "Second").locator(".entry-main");
    const third = row(page, "Third").locator(".entry-main");
    const f = await finger(page);
    const held = async (at: Locator) => {
      const box = (await at.boundingBox())!;
      await f.hold(box.x + 60, box.y + box.height / 2);
      await f.up();
    };
    const items = page.getByRole("menuitem");
    // The menu's rows are tapped with the same finger: Playwright's own WebKit tap does not press them.
    const touched = async (at: Locator) => {
      const box = (await at.boundingBox())!;
      await f.tap(box.x + box.width / 2, box.y + box.height / 2);
    };
    for (const at of [second, third]) {
      await held(at);
      // Where the Projects page has it: after the first.
      await expect(items.nth(1)).toHaveText("Select");
      await touched(items.nth(1));
      await expect(at).toHaveAttribute("aria-selected", "true");
    }
    await expect(second).toHaveAttribute("aria-selected", "true");
    // Holding opened nothing by itself.
    await expect(current(page)).toHaveText("Opening");
    // With two picked, the menu of one of them is the menu of both, and can let one go.
    await held(second);
    await touched(page.getByRole("menuitem", { name: "Deselect", exact: true }));
    await expect(second).toHaveAttribute("aria-selected", "false");
    await expect(third).toHaveAttribute("aria-selected", "true");
    // A mouse's menu is as it was.
    await page.mouse.move(600, 600);
    await showSidebar(page);
    await second.click({ button: "right" });
    await expect(items.first()).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /^(Select|Deselect)$/ })).toHaveCount(0);
  });

  test("a tap outside an open menu closes the menu only, and the sidebar stays", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    await page.waitForTimeout(400);
    const box = (await row(page, "Second").locator(".entry-main").boundingBox())!;
    const f = await finger(page);
    await f.hold(box.x + 60, box.y + box.height / 2);
    await f.up();
    await expect(page.getByRole("menu")).toBeVisible();
    await page.touchscreen.tap(PORTRAIT.width - 40, PORTRAIT.height / 2);
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await page.touchscreen.tap(PORTRAIT.width - 40, PORTRAIT.height / 2);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
  });

  test("small buttons reach further than they are drawn, and no reach lies on a neighbour", async ({ page }) => {
    await open(page);
    // In a bar: the whole bar's height. Alone among its neighbours: 44 px.
    const toggle = page.getByRole("button", { name: "Toggle sidebar" });
    expect(await reaches(toggle, 0, -18)).toBe(true);
    expect(await reaches(toggle, 0, 18)).toBe(true);
    await showSidebar(page);
    // The sheet has finished sliding in.
    await page.waitForTimeout(400);
    const fragments = page.locator(".sidebar .sidebar-group", { hasText: "Fragments" });
    expect(await reaches(fragments.locator(".group-actions button").first(), -28, 0)).toBe(true);
    // Every control's drawn box still answers for itself. A row's label runs under the row's own buttons.
    const taken = await page.evaluate(() => {
      const controls = "button, a[href], input, select, [role='button'], [role='tab'], [role='menuitem']";
      return [...document.querySelectorAll<HTMLElement>(controls)].flatMap((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        if (!box.width || style.visibility === "hidden" || style.pointerEvents === "none" || el.closest("[inert]")) return [];
        const mine = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
        if (!mine || !el.contains(mine)) return [];
        for (const x of [0.08, 0.5, 0.92]) for (const y of [0.08, 0.5, 0.92]) {
          const other = document.elementFromPoint(box.left + box.width * x, box.top + box.height * y)?.closest(controls);
          if (!other || other === el || other.contains(el) || el.contains(other)) continue;
          if (el.matches(".entry-main") && other.closest(".entry-trail")) continue;
          return [`${el.getAttribute("aria-label") ?? el.textContent} <- ${other.getAttribute("aria-label") ?? other.textContent}`];
        }
        return [];
      });
    });
    expect(taken).toEqual([]);
  });
});

test.describe("on its side", () => {
  test.use({ viewport: LANDSCAPE, screen: LANDSCAPE, hasTouch: true });

  test("a pinned sidebar stays put under taps", async ({ page }) => {
    await open(page);
    await expect(shell(page)).toHaveClass(/is-pinned/);
    await row(page, "Second").locator(".entry-main").tap();
    await expect(current(page)).toHaveText("Second");
    await page.touchscreen.tap(LANDSCAPE.width - 40, LANDSCAPE.height / 2);
    await expect(shell(page)).toHaveClass(/is-pinned/);
  });
});
