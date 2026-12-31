// Tapping and hovering on an iPad (card T3): nothing may need a hover, nothing may stay lit after a tap, and a
// mouse or a trackpad on the same screen still hovers. Playwright's WebKit with a touch flag is not iPad Safari.
import { readFileSync } from "node:fs";
import { test, expect, type Locator, type Page } from "@playwright/test";
import { openDoor } from "./door";
import { addPdf } from "./carry-pages";
import { finger } from "./finger";

const PORTRAIT = { width: 834, height: 1194 };
const LANDSCAPE = { width: 1194, height: 834 };

/** A project "Tides" on the screen, with the sections Opening and `names`; `footnote` adds one, with a source, to Opening. */
async function open(page: Page, { names = ["Second", "Third"], footnote = false, mouse = false, unwritten = false } = {}) {
  await openDoor(page);
  const { version } = JSON.parse(readFileSync("package.json", "utf8")) as { version: string };
  await page.evaluate((seen) => localStorage.setItem("personal-word.lastSeenVersion", seen), version);
  await page.evaluate(async ({ names, footnote, unwritten }) => {
    const { webHome, newProject, entry } = window.door;
    const project = newProject("Tides");
    const text = (words: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: words }] }] });
    for (const name of names) {
      const section = entry("section", name);
      section.text = `The words of ${name}.`;
      section.content = text(section.text);
      project.entries.push(section);
      project.order.push(section.id);
    }
    if (footnote) {
      project.research!.sources.push({ id: "s", kind: "book", title: "A book of tides", authors: ["Ada Example"] });
      project.research!.footnotes.push({ id: "n1", text: "A note.", sourceId: "s" });
      project.entries[0].text = "Tides.";
      project.entries[0].content = { type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text: "Tides." }, { type: "footnoteReference", attrs: { id: "n1" } }] }] };
    }
    if (unwritten) {
      project.entries = [];
      project.order = [];
      project.research!.sources.push({ id: "s", kind: "book", title: "A book of tides", authors: ["Ada Example"] });
    }
    await webHome.createProject(project, []);
  }, { names, footnote, unwritten });
  await page.goto("/");
  const tides = page.locator("[data-key]", { hasText: "Tides" }).first();
  if (mouse) await tides.click(); else await tides.tap();
  await expect(unwritten ? page.getByRole("button", { name: "Create a section" }) : page.getByRole("textbox", { name: "Writing editor" }).first()).toBeVisible();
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

/** A pencil that hovers (iPad Pro from 2022): held over the glass it sends moves with nothing down. So does the pen of a
 *  drawing tablet at a computer. Chromium only. */
async function pencil(page: Page) {
  const cdp = await page.context().newCDPSession(page);
  const send = (type: "mouseMoved" | "mousePressed" | "mouseReleased", x: number, y: number, buttons = 0) =>
    cdp.send("Input.dispatchMouseEvent", { type, x, y, buttons, pointerType: "pen", clickCount: 1, button: type === "mouseMoved" ? "none" : "left" });
  const down = (x: number, y: number) => send("mousePressed", x, y, 1);
  const up = (x: number, y: number) => send("mouseReleased", x, y);
  return {
    over: (x: number, y: number) => send("mouseMoved", x, y),
    down, up,
    async tap(x: number, y: number) { await down(x, y); await up(x, y); },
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

  test("a held finger shows the tip once it lifts, and does not press", async ({ page }) => {
    await open(page);
    const toggle = page.getByRole("button", { name: "Toggle sidebar" });
    await expect(shell(page)).not.toHaveClass(/is-revealed|is-pinned/);
    const f = await finger(page);
    await f.hold(...await middle(toggle));
    await f.up();
    await expect(page.locator(".overflow-tip")).toContainText("sidebar", { ignoreCase: true });
    await expect(shell(page)).not.toHaveClass(/is-pinned|is-revealed/);
    // The next tap presses as ever, and puts the tip away.
    await f.tap(...await middle(toggle));
    await expect(page.locator(".overflow-tip")).toHaveCount(0);
    await expect(shell(page)).toHaveClass(/is-revealed|is-pinned/);
  });

  test("a key pressed after a held finger still presses", async ({ page }) => {
    await open(page);
    const toggle = page.getByRole("button", { name: "Toggle sidebar" });
    // The stand-in as a Safari that sends no click after a long touch: nothing has used up what the hold swallows.
    const f = await finger(page, { standIn: true, lateClick: false });
    await f.hold(...await middle(toggle));
    await f.up();
    await expect(page.locator(".overflow-tip")).toBeVisible();
    // Return on a button under a keyboard: a click with no press before it.
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(shell(page)).toHaveClass(/is-revealed|is-pinned/);
  });

  test("a tip and a hold menu never show together", async ({ page }) => {
    // Names too long for the sidebar: each has a tip, and each row has a menu.
    const names = ["A first section whose name is far too long to fit", "A second section whose name is far too long to fit"];
    await open(page, { names });
    await showSidebar(page);
    await page.waitForTimeout(400);
    const f = await finger(page);
    const held = async (name: string) => {
      // On the cut-off words themselves: the tip belongs to them.
      const box = (await row(page, name).locator(".entry-main span").boundingBox())!;
      await f.hold(box.x + 40, box.y + box.height / 2);
      await f.up();
      await page.waitForTimeout(400);
      return { menu: await page.getByRole("menu").count(), tip: await page.locator(".overflow-tip").count() };
    };
    // The lower one first, so that its menu does not lie over the other row.
    expect(await held(names[1]!)).toEqual({ menu: 1, tip: 0 });
    // With that menu open, this press only closes it, or opens its own row's: no tip either way.
    expect((await held(names[0]!)).tip).toBe(0);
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

  test("Open and Open beside from a hold menu put the hidden sidebar away, as a tap on the row does", async ({ page }) => {
    await open(page);
    const f = await finger(page);
    const item = (name: string | RegExp) => page.getByRole("menuitem", { name, exact: true });
    const chooseOn = async (name: string, choice: string | RegExp) => {
      await showSidebar(page);
      // The sheet has finished sliding in.
      await page.waitForTimeout(400);
      const box = (await row(page, name).locator(".entry-main").boundingBox())!;
      await f.hold(box.x + 60, box.y + box.height / 2);
      await f.up();
      await f.tap(...await middle(item(choice)));
      await expect(item("Rename")).toHaveCount(0);
    };
    const revealed = page.locator(".sidebar-shell.is-revealed");
    // Anything that goes nowhere leaves it.
    await chooseOn("Second", "Select");
    await expect(revealed).toHaveCount(1);
    await chooseOn("Third", "Move up");
    await expect(revealed).toHaveCount(1);
    await chooseOn("Second", "Open");
    await expect(current(page)).toHaveText("Second");
    await expect(revealed).toHaveCount(0);
    await chooseOn("Third", /^Open beside/);
    await expect(page.locator(".split-pane")).toHaveCount(2);
    await expect(revealed).toHaveCount(0);
    // By a key, also after fingers, and by a mouse, it stays. Looked at at once: a mouse that moved off would hide it.
    await showSidebar(page);
    await row(page, "Opening").locator(".entry-main").focus();
    await page.keyboard.press("Shift+F10");
    await expect(item("Open")).toBeVisible();
    await page.keyboard.press("Enter");
    await expect(item("Rename")).toHaveCount(0);
    expect(await revealed.count()).toBe(1);
    await row(page, "Second").locator(".entry-main").click({ button: "right" });
    await item("Open").click();
    expect(await revealed.count()).toBe(1);
  });

  test("Undo in a notice takes one tap while the sidebar lies over the page", async ({ page }) => {
    // The session's notice of what puts the writing at risk would stand where Undo's comes.
    await page.addInitScript(() => sessionStorage.setItem("folio.web.warned", "1"));
    await open(page);
    await showSidebar(page);
    // The sheet has finished sliding in.
    await page.waitForTimeout(400);
    const f = await finger(page);
    const box = (await row(page, "Third").locator(".entry-main").boundingBox())!;
    await f.hold(box.x + 60, box.y + box.height / 2);
    await f.up();
    await f.tap(...await middle(page.getByRole("menuitem", { name: "Delete", exact: true })));
    await expect(row(page, "Third")).toHaveCount(0);
    const undo = page.locator(".notice").getByRole("button", { name: "Undo" });
    await expect(undo).toBeVisible();
    await page.waitForTimeout(400);
    await f.tap(...await middle(undo));
    await expect(row(page, "Third")).toHaveCount(1);
    await expect(page.locator(".sidebar-shell.is-revealed")).toHaveCount(1);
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

  test("a mouse that comes in right after a finger still finds the edge", async ({ page }) => {
    await open(page);
    await page.touchscreen.tap(PORTRAIT.width / 2, PORTRAIT.height - 300);
    await page.waitForTimeout(300);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await page.mouse.move(2, 600);
    await expect(shell(page)).toHaveClass(/is-revealed/);
  });

  test("the tap that closes the hidden sidebar does nothing else", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    await page.waitForTimeout(400);
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const f = await finger(page);
    // On the writing: it does not get the caret, which on an iPad would bring the keyboard.
    await f.tap(PORTRAIT.width - 60, PORTRAIT.height / 2);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await page.waitForTimeout(300);
    expect(await page.evaluate(() => !!document.activeElement?.closest(".ProseMirror"))).toBe(false);
    // On a button: it is not pressed, and the next tap presses it.
    await showSidebar(page);
    await page.waitForTimeout(400);
    const setup = page.getByRole("button", { name: "Document setup", exact: true }).first();
    const at = await middle(setup);
    await f.tap(...at);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await page.waitForTimeout(300);
    await expect(setup).toHaveAttribute("aria-pressed", "false");
    await f.tap(...at);
    await expect(setup).toHaveAttribute("aria-pressed", "true");
  });

  test("a name being typed in the sidebar is kept when a tap outside closes it", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    await page.waitForTimeout(400);
    const f = await finger(page);
    // The project's own name is typed in the sidebar itself.
    const title = page.locator(".sidebar-title-row .project-switch").first();
    await f.tap(...await middle(title));
    const field = page.getByRole("textbox", { name: "Project title" });
    await expect(field).toBeFocused();
    await field.fill("Renamed");
    await f.tap(PORTRAIT.width - 60, PORTRAIT.height / 2);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await expect(field).toHaveCount(0);
    await showSidebar(page);
    await expect(title).toHaveText("Renamed");
  });

  test("a changed setting's Reset is there to tap", async ({ page }) => {
    await open(page);
    await showSidebar(page);
    await page.waitForTimeout(400);
    await page.locator(".sidebar .group-title", { hasText: /^Settings$/ }).tap();
    await page.getByRole("tab", { name: "Appearance", exact: true }).tap();
    await page.getByRole("dialog").getByRole("checkbox").first().tap();
    const reset = page.getByRole("dialog").locator(".settings-reset:not(:disabled)").first();
    await expect(reset).toBeAttached();
    // Its row no longer in hand.
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.waitForTimeout(400);
    expect(await opacity(reset)).toBe("1");
  });

  test("a project's hidden trash cannot be tapped", async ({ page }) => {
    await open(page);
    await page.getByRole("button", { name: "Projects", exact: true }).first().tap();
    const trash = page.locator(".project-row .delete-entry").first();
    await expect(trash).toBeAttached();
    const at = await middle(trash);
    expect(await trash.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), at)).toBe(false);
  });

  test("a footnote's Source details can be tapped only once it shows", async ({ page }) => {
    await open(page, { footnote: true });
    const source = page.locator(".footnote-source").first();
    await expect(source).toBeAttached();
    await source.scrollIntoViewIfNeeded();
    const hit = async () => source.evaluate((el, [x, y]) => el.contains(document.elementFromPoint(x, y)), await middle(source));
    expect(await hit()).toBe(false);
    // The footnote in hand shows it.
    await page.locator(".footnote-body").first().tap();
    await expect.poll(hit).toBe(true);
  });

  for (const pen of [false, true]) test(`a ${pen ? "pencil" : "finger"} moving over the toolbar magnifies nothing`, async ({ page }) => {
    await open(page);
    const icons = page.locator(".writer > .format-bar .toolbar-icon");
    const [x, y] = await middle(icons.nth(1));
    const [to] = await middle(icons.nth(3));
    const f = await finger(page, { pen });
    await f.down(x, y);
    await f.slide(to, y);
    await page.waitForTimeout(200);
    expect(await icons.evaluateAll((all) => all.filter((el) => (el as HTMLElement).style.getPropertyValue("--dock-scale")).length)).toBe(0);
    await f.up();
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

/** Every control whose own drawn box answers for another when the larger touch areas are on: none may. */
const stolen = (page: Page) => page.evaluate(() => {
  const controls = "button, a[href], input, select, textarea, label, summary, [role='button'], [role='tab'], [role='menuitem'], [role='option'], [role='checkbox'], [data-popover-item]";
  const name = (el: Element) => (el.getAttribute("aria-label") || el.textContent || el.tagName).trim().slice(0, 30);
  const reaches: CSSStyleRule[] = [];
  const walk = (list: CSSRuleList) => {
    for (const rule of Array.from(list)) {
      if (rule instanceof CSSStyleRule && rule.selectorText.includes("::before") && rule.cssText.includes("--hit-h")) reaches.push(rule);
      if ("cssRules" in rule) walk((rule as CSSGroupingRule).cssRules);
    }
  };
  for (const sheet of Array.from(document.styleSheets)) walk(sheet.cssRules);
  if (!reaches.length) return ["no touch areas found"];
  // Just inside each edge (to the half pixel: hit testing rounds), and across the middle: a neighbour's area comes in
  // from outside.
  const along = (from: number, to: number) => {
    const out = [from + 0.5, from + 2.5, (from + to) / 2, to - 2.5, to - 0.5];
    for (let v = from + 5; v < to - 4; v += 4) out.push(v);
    return out;
  };
  const points = [...document.querySelectorAll(controls)].flatMap((el) => {
    const box = el.getBoundingClientRect();
    if (!box.width || !box.height || box.bottom < 0 || box.top > innerHeight || box.right < 0 || box.left > innerWidth) return [];
    return along(box.left, box.right).flatMap((x) => along(box.top, box.bottom).map((y) => ({ x, y, el })));
  });
  const at = () => points.map(({ x, y }) => document.elementFromPoint(x, y)?.closest(controls) ?? null);
  const reached = at();
  for (const rule of reaches) rule.style.setProperty("content", "none");
  const drawn = at();
  for (const rule of reaches) rule.style.setProperty("content", '""');
  // A notice is opaque and lets a tap through: what stands under its box is not seen, so its buttons lie on nothing there.
  const hidden = (el: Element, to: Element, x: number, y: number) => {
    const notice = to.closest(".notice");
    if (!notice || notice.contains(el)) return false;
    const box = notice.getBoundingClientRect();
    return x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  };
  const found = points.flatMap(({ el, x, y }, i) => {
    const to = reached[i];
    return drawn[i] === el && to && to !== el && !hidden(el, to, x, y) ? [`${name(el)} <- ${name(to)}`] : [];
  });
  return [...new Set(found)];
});

/** The sweep once what was opened has stopped moving. */
async function expectNoneStolen(page: Page, where: string) {
  await page.waitForTimeout(500);
  expect.soft(await stolen(page), where).toEqual([]);
}

/** A comment on the words of the open section, made as a writer makes one. */
async function comment(page: Page) {
  await page.getByRole("textbox", { name: "Writing editor" }).first().tap();
  await page.keyboard.type("Words to remark on.");
  await page.keyboard.press("Meta+a");
  await page.getByRole("button", { name: "Comment on selection" }).first().tap();
  await page.getByLabel("Comment", { exact: true }).fill("A remark on these words that runs on for a line or two.");
  await page.getByRole("button", { name: "Save", exact: true }).tap();
}

for (const [how, size] of [["upright", PORTRAIT], ["on its side", LANDSCAPE]] as const) {
  test.describe(`no touch area lies on a neighbour, ${how}`, () => {
    test.use({ viewport: size, screen: size, hasTouch: true });

    test("the toolbar, its menus and panels, and a comment's card", async ({ page }) => {
      test.setTimeout(180_000);
      await open(page);
      await expectNoneStolen(page, "the writing");
      const more = page.getByRole("button", { name: "More formatting" }).first();
      if (await more.isVisible()) {
        await more.tap();
        await expectNoneStolen(page, "More formatting");
        await page.keyboard.press("Escape");
      }
      for (const name of ["Document setup", "Export"]) {
        const button = page.getByRole("button", { name, exact: true }).first();
        if (!(await button.isVisible())) continue;
        await button.tap();
        await expectNoneStolen(page, name);
        await page.keyboard.press("Escape");
      }
      await comment(page);
      await expectNoneStolen(page, "a comment's card");
      await showSidebar(page);
      await expectNoneStolen(page, "the sidebar");
    });

    test("the Research panel and the PDF reader", async ({ page }) => {
      test.setTimeout(180_000);
      await open(page);
      await showSidebar(page);
      await page.locator(".sidebar .group-title", { hasText: /^Research$/ }).tap();
      await expectNoneStolen(page, "Research, empty");
      const tab = (name: string) => page.locator(".research-tabs").getByRole("button", { name, exact: true });
      await tab("Notes").tap();
      await page.getByRole("button", { name: "Add note", exact: true }).tap();
      await expectNoneStolen(page, "the Notes tab");
      await tab("Sources").tap();
      await showSidebar(page);
      await addPdf(page);
      await expectNoneStolen(page, "a source");
      const scrollTo = (at: number) => page.locator(".research-aside").first().evaluate((el, at) => {
        for (const part of [el, ...el.querySelectorAll("*")]) if (part.scrollHeight > part.clientHeight + 40) part.scrollTop = at;
      }, at);
      for (const at of [400, 1e5]) {
        await scrollTo(at);
        await expectNoneStolen(page, `the source, scrolled to ${at}`);
      }
      await scrollTo(0);
      await page.getByRole("button", { name: "Open beside" }).first().tap();
      await expect(page.locator(".pdf-toolbar, .pdf-reader").first()).toBeVisible();
      await expectNoneStolen(page, "the PDF reader");
    });

    test("every tab of Settings", async ({ page }) => {
      test.setTimeout(180_000);
      await open(page);
      await showSidebar(page);
      await page.locator(".sidebar .group-title", { hasText: /^Settings$/ }).tap();
      for (const tab of ["General", "Appearance", "Writing", "Shortcuts", "Goals", "Storage"]) {
        await page.getByRole("tab", { name: tab, exact: true }).tap();
        await expectNoneStolen(page, tab);
        const scrolled = await page.locator(".settings-dialog-body").first().evaluate((el) => {
          let moved = false;
          for (const part of [el, el.parentElement!, ...el.querySelectorAll("*")]) {
            if (part.scrollHeight <= part.clientHeight + 40 || !/auto|scroll/.test(getComputedStyle(part).overflowY)) continue;
            part.scrollTop = part.clientHeight - 60;
            moved = true;
          }
          return moved;
        });
        if (scrolled) await expectNoneStolen(page, `${tab}, scrolled`);
      }
    });
  });
}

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

test.describe("a large iPad on its side", () => {
  const WIDE = { width: 1366, height: 1024 };
  test.use({ viewport: WIDE, screen: WIDE, hasTouch: true });

  for (const pen of [false, true]) test(`a ${pen ? "pencil" : "finger"} on a comment's dash shows no card, and grows no line`, async ({ page }) => {
    await open(page);
    await comment(page);
    const dash = page.locator(".comment-rail .spy-line").first();
    await expect(dash).toBeVisible();
    // CDP's pen hovers before it comes down, which rightly shows a tip: the stand-in's comes straight down.
    const f = await finger(page, { pen, standIn: pen });
    const [x, y] = await middle(dash);
    await f.down(x, y);
    await page.waitForTimeout(150);
    await f.slide(x, y + 3);
    await page.waitForTimeout(150);
    expect.soft(await page.locator(".comment-rail-tip").count()).toBe(0);
    expect.soft(await dash.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--spy-mag"))).toBe("");
    await f.up();
  });

  test("a floating sidebar goes by a tap outside", async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("folio.workspace.sidebar", JSON.stringify({ floating: true, pinned: false })));
    await open(page);
    await page.locator(".sidebar-edge").tap();
    await expect(shell(page)).toHaveClass(/is-floating/);
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await page.waitForTimeout(400);
    await page.touchscreen.tap(WIDE.width - 40, WIDE.height / 2);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
  });
});

/** A column of dates on the Projects page, and a word in it that is not one. */
async function refusedDate(page: Page) {
  await page.getByRole("button", { name: "Projects", exact: true }).first().click();
  await page.locator(".outline-heading.col-name").getByRole("button", { name: "Name", exact: true }).click({ button: "right" });
  await page.getByRole("menuitem", { name: "Add column…" }).click();
  const dialog = page.getByRole("dialog", { name: "Add column" });
  await dialog.getByRole("textbox", { name: "Column name" }).fill("Due");
  await dialog.getByRole("button", { name: "Column type" }).click();
  await page.getByRole("option", { name: "Date" }).click();
  await dialog.getByRole("button", { name: "Save", exact: true }).click();
  const box = page.getByRole("textbox", { name: "Due for Tides" });
  await box.fill("soon");
  await box.blur();
  await expect(box).toHaveAttribute("aria-invalid", "true");
}
const reason = (page: Page) => page.locator(".touch-reason").first();

test.describe("words only a tooltip had", () => {
  test.use({ viewport: LANDSCAPE, screen: LANDSCAPE, hasTouch: true });

  test("why a date is refused is written out", async ({ page }) => {
    await open(page);
    await refusedDate(page);
    await expect(reason(page)).toBeVisible();
    await expect(reason(page)).toContainText("YYYY-MM-DD");
  });

  test("why Cite here is greyed is written out", async ({ page }) => {
    await open(page, { unwritten: true });
    await page.locator(".sidebar .group-title", { hasText: /^Research$/ }).tap();
    const source = page.locator(".source-item").filter({ hasText: "A book of tides" });
    const cite = source.getByRole("button", { name: "Cite here" });
    await source.locator("button").first().click();
    await expect(cite).toBeDisabled();
    await expect(source.locator(".touch-reason").first()).toBeVisible();
    await expect(source.locator(".touch-reason").first()).toHaveText("Open a section to cite");
  });
});

test.describe("a computer", () => {
  const DESK = { width: 1440, height: 900 };
  test.use({ viewport: DESK, screen: DESK, hasTouch: false });

  test("a mouse is told why a date is refused only by its tooltip, as before", async ({ page }) => {
    await open(page, { mouse: true });
    await refusedDate(page);
    await expect(reason(page)).toBeHidden();
  });

  test("a mouse press on a dialog's backdrop closes a sidebar brought out by key, as before", async ({ page }) => {
    await page.setViewportSize(PORTRAIT);
    await open(page, { mouse: true });
    await page.locator(".sidebar-edge").focus();
    await page.keyboard.press("Enter");
    const revealed = page.locator(".sidebar-shell.is-revealed");
    await expect(revealed).toHaveCount(1);
    await page.keyboard.press("Meta+,");
    await expect(page.locator(".modal-backdrop")).toBeVisible();
    await page.mouse.click(PORTRAIT.width - 8, PORTRAIT.height - 8);
    await expect(revealed).toHaveCount(0);
  });

  test("a drawing tablet's pen takes a bar's button as a mouse does", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can be given a pen");
    await open(page, { mouse: true });
    await page.getByRole("textbox", { name: "Writing editor" }).first().click();
    const italic = page.getByRole("button", { name: /^Italic/ }).first();
    const at = await middle(italic);
    const pen = await pencil(page);
    await pen.over(...at);
    await pen.down(...at);
    // The button has the press, as before the iPad work; a finger would leave the focus in the writing.
    await expect(italic).toBeFocused();
    await pen.up(...at);
  });

  test("a drawing tablet's pen is a mouse: the edge, moving away, Focus mode's bar and a slow press", async ({ page, browserName }) => {
    test.skip(browserName !== "chromium", "only Chromium can be given a pen");
    await open(page, { mouse: true });
    await page.getByRole("button", { name: "Toggle sidebar" }).click();
    await page.mouse.move(700, 600);
    await expect(shell(page)).not.toHaveClass(/is-pinned|is-revealed/);
    const pen = await pencil(page);
    await pen.over(700, 500);
    await pen.over(2, 500);
    await expect(shell(page)).toHaveClass(/is-revealed/);
    await pen.over(900, 500);
    await expect(shell(page)).not.toHaveClass(/is-revealed/);
    await page.getByRole("textbox", { name: "Writing editor" }).first().click();
    await page.keyboard.press("Meta+Shift+f");
    const bar = page.locator(".writer > .format-bar").first();
    await expect(bar).toHaveAttribute("data-focus-hidden", "");
    await page.waitForTimeout(800);
    await pen.over(700, 500);
    const top = (await page.locator(".writer").first().boundingBox())!.y;
    await pen.over(700, top + 20);
    await expect(bar).toHaveAttribute("data-toolbar-revealed", "");
    const setup = page.getByRole("button", { name: "Document setup", exact: true }).first();
    await page.waitForTimeout(400);
    const at = await middle(setup);
    await pen.over(...at);
    await pen.down(...at);
    await page.waitForTimeout(700);
    await pen.up(...at);
    await expect(setup).toHaveAttribute("aria-pressed", "true");
  });
});
