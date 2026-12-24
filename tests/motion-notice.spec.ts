import { expect, test, type Page } from "@playwright/test";
import { closeSettings, openSettings } from "./helpers/settings";
import { create } from "./pages-helpers";

// M2: a notice fades, waits while it is pointed at or focused, waits unseen while a dialog or Settings
// covers the page, and notices come one at a time.

declare global {
  interface Window {
    __faded: string[];
    __most: number;
    __said: string[];
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__faded = [];
    window.__most = 0;
    window.__said = [];
    const animate = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, frames, options) {
      if (this.classList.contains("notice")) {
        const list = frames as Keyframe[];
        const props = [...new Set(list.flatMap((frame) => Object.keys(frame)))].join();
        window.__faded.push(`${(options as KeyframeAnimationOptions).duration} ${props} ${list.map((frame) => frame.opacity).join(">")}`);
      }
      return animate.call(this, frames, options);
    };
    new MutationObserver(() => {
      window.__most = Math.max(window.__most, document.querySelectorAll(".notice").length);
      for (const line of document.querySelectorAll(".notice > span"))
        if (!window.__said.includes(line.textContent!)) window.__said.push(line.textContent!);
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });
  await page.clock.install();
});

const notice = (page: Page) => page.locator(".notice");
const undo = (page: Page) => notice(page).getByRole("button", { name: "Undo", exact: true });
const dismiss = (page: Page) => notice(page).getByRole("button", { name: "Dismiss notification" });
const row = (page: Page, title: string) => page.locator(".sidebar .entry-row").filter({ hasText: title });
const deleteSection = (page: Page) => page.getByRole("button", { name: "Delete section", exact: true });
const faded = (page: Page) => page.evaluate(() => window.__faded.splice(0));
const most = (page: Page) => page.evaluate(() => window.__most);
const fadedIn = (page: Page) => page.waitForFunction(() => !document.querySelector(".notice")?.getAnimations().length);
/** Real time, which the clock does not run: a fade is over, so what is read next is what stayed. */
const fadesOver = (page: Page) => page.waitForTimeout(400);

async function addSection(page: Page, title: string) {
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(row(page, title)).toBeVisible();
}

/** A project with the sections "Two" and "Three" after its own; "Three" is open. */
async function setUp(page: Page) {
  await create(page, "Motion notice");
  await addSection(page, "Two");
  await addSection(page, "Three");
}

/** Deletes the open section with a click: a notice with Undo. */
async function deleteOpen(page: Page, title: string) {
  await row(page, title).locator(".entry-main").click();
  await deleteSection(page).click();
  await expect(notice(page)).toContainText(`Deleted “${title}”.`);
}

/** Saves a snapshot: a notice with no button but the X. */
async function snapshot(page: Page, name: string) {
  await page.getByRole("button", { name: "Snapshot", exact: true }).click();
  await page.getByLabel("Snapshot name").fill(name);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}
const saved = (name: string) => `Snapshot “${name}” saved.`;

test("the notice waits while the pointer is on Undo, and Undo then works", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  await undo(page).hover();
  await page.clock.runFor(12_000);
  await expect(undo(page)).toBeVisible();
  await undo(page).click();
  await expect(row(page, "Three")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("the notice waits while the pointer is on the X", async ({ page }) => {
  await setUp(page);
  await snapshot(page, "one");
  await dismiss(page).hover();
  await page.clock.runFor(8_000);
  await expect(notice(page)).toHaveText(saved("one"));
});

test("moving off the button starts a fresh ten seconds", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  await undo(page).hover();
  await page.clock.runFor(5_000);
  await page.mouse.move(5, 300);
  await page.clock.runFor(8_500);
  await expect(undo(page)).toBeVisible();
  await page.clock.runFor(2_000);
  await expect(notice(page)).toHaveCount(0);
});

test("focus inside the notice holds it, and leaving starts a fresh ten seconds", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  await undo(page).focus();
  await page.clock.runFor(12_000);
  await expect(undo(page)).toBeVisible();
  await page.evaluate(() => (document.activeElement as HTMLElement).blur());
  await page.clock.runFor(8_500);
  await expect(undo(page)).toBeVisible();
  await page.clock.runFor(2_000);
  await expect(notice(page)).toHaveCount(0);
});

test("made by the pointer, it fades in once and out once: opacity only, 120 ms", async ({ page }) => {
  await setUp(page);
  await faded(page);
  await deleteOpen(page, "Three");
  expect(await faded(page)).toEqual(["120 opacity 0>1"]);
  await fadedIn(page); // a notice that leaves mid-fade turns the same animation round
  await page.clock.runFor(10_100);
  await expect(notice(page)).toHaveCount(0);
  expect(await faded(page)).toEqual(["120 opacity 1>0"]);
});

test("made by a key, it arrives and leaves at once", async ({ page }) => {
  await setUp(page);
  await faded(page);
  await deleteSection(page).focus();
  await page.keyboard.press("Enter");
  await expect(undo(page)).toBeVisible();
  await dismiss(page).click();
  await expect(notice(page)).toHaveCount(0);
  expect(await faded(page)).toEqual([]);
});

test("with Reduce Motion nothing fades", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setUp(page);
  await faded(page);
  await deleteOpen(page, "Three");
  await page.clock.runFor(10_100);
  await expect(notice(page)).toHaveCount(0);
  expect(await faded(page)).toEqual([]);
});

test("a second plain notice waits until the first has been up long enough to be read, and has left", async ({ page }) => {
  await setUp(page);
  const first = "first, before a rewrite"; // read in about three and a half seconds
  await snapshot(page, first);
  await expect(notice(page)).toHaveText(saved(first));
  await snapshot(page, "second");
  await fadesOver(page);
  await page.clock.runFor(1_500);
  await expect(notice(page)).toHaveText(saved(first));
  await page.clock.runFor(1_700);
  await expect(notice(page)).toHaveText(saved("second"), { timeout: 1_000 });
  await page.clock.runFor(4_000); // nothing waits behind it: it has its six seconds
  await fadesOver(page);
  await expect(notice(page)).toHaveText(saved("second"));
  await dismiss(page).click();
  await expect(notice(page)).toHaveCount(0);
  expect(await most(page)).toBe(1);
});

test("an Undo offer waits only until the plain notice before it has been read, unless that is pointed at", async ({ page }) => {
  await setUp(page);
  await snapshot(page, "one");
  await page.clock.runFor(3_000);
  await dismiss(page).hover();
  await deleteSection(page).evaluate((el) => (el as HTMLButtonElement).click());
  await expect(row(page, "Three")).toHaveCount(0);
  await page.clock.runFor(8_000);
  await fadesOver(page);
  await expect(notice(page)).toHaveText(saved("one"));
  await page.mouse.move(5, 300);
  await page.clock.runFor(2_300);
  await expect(undo(page)).toBeVisible({ timeout: 1_000 });
});

test("a refused Undo key is answered at once, and the Undo offer it stood before comes back whole", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  await page.clock.runFor(5_000);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await editor.focus();
  await editor.dispatchEvent("compositionstart");
  await page.keyboard.press("ControlOrMeta+z");
  await expect(notice(page)).toHaveText("Finish the letter you are typing, then try again.");
  await editor.dispatchEvent("compositionend");
  await page.clock.runFor(4_100);
  await expect(undo(page)).toBeVisible();
  await page.clock.runFor(8_000);
  await fadesOver(page);
  await undo(page).click();
  await expect(row(page, "Three")).toBeVisible();
  expect(await most(page)).toBe(1);
});

test("a newer Undo notice replaces an older one at once", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  await faded(page);
  await page.clock.runFor(6_000);
  await deleteOpen(page, "Two");
  expect(await faded(page)).toEqual([]); // in place: no fade out and in
  await page.clock.runFor(8_000); // past the first one's time: the new one has its own
  await expect(notice(page)).toContainText("Deleted “Two”.");
  expect(await most(page)).toBe(1);
});

test("a newer Undo notice replaces the older one even while a plain notice waits", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  await snapshot(page, "waits");
  await expect(notice(page)).toContainText("Deleted “Three”.");
  await deleteOpen(page, "Two");
  await dismiss(page).click();
  await expect(notice(page)).toHaveText(saved("waits"));
});

test("behind Settings the notice is not counted down", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  // Its key is the Mac menu's; this runs the same handler, and counts as a key.
  await page.evaluate(() => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "openSettings" })));
  await expect(page.getByRole("dialog", { name: "Settings" })).toBeVisible();
  await page.clock.runFor(15_000);
  await fadesOver(page);
  await closeSettings(page);
  await fadesOver(page);
  await expect(undo(page)).toBeVisible();
  await page.clock.runFor(8_500);
  await fadesOver(page);
  await expect(undo(page)).toBeVisible();
  await page.clock.runFor(2_000);
  await expect(notice(page)).toHaveCount(0);
});

test("behind Settings it is not drawn, and a dialog closed over Settings does not bring it back", async ({ page }) => {
  await setUp(page);
  await deleteOpen(page, "Three");
  const settings = await openSettings(page, "General");
  await expect(notice(page)).toHaveCount(0);
  await settings.getByRole("button", { name: "Reset everything", exact: true }).click();
  const ask = page.getByRole("dialog", { name: "Reset everything to defaults?" });
  await ask.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(ask).toHaveCount(0);
  await expect(settings).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

test("a plain notice behind Settings starts its full six seconds after it", async ({ page }) => {
  await setUp(page);
  await snapshot(page, "one");
  await openSettings(page, "General");
  await expect(notice(page)).toHaveCount(0);
  await page.clock.runFor(15_000);
  await closeSettings(page);
  await page.clock.runFor(4_500);
  await expect(notice(page)).toHaveText(saved("one"));
  await page.clock.runFor(2_000);
  await expect(notice(page)).toHaveCount(0);
});

/** Two projects; "Kept away" is set aside from the Projects page, so its notice stays with its Undo. */
async function setAside(page: Page) {
  await create(page, "Kept away");
  await create(page, "Stays");
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  const gone = page.locator(".project-row").filter({ has: page.getByRole("button", { name: "Kept away", exact: true }) });
  await gone.click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
  await expect(undo(page)).toBeVisible();
}

/** Whether the notice and the footer are apart. */
async function clearOfFooter(page: Page) {
  const a = (await notice(page).boundingBox())!;
  const b = (await page.locator(".pane-footer").boundingBox())!;
  return a.y + a.height <= b.y || a.x + a.width <= b.x || b.x + b.width <= a.x;
}

test("a notice that was there before the project opened stays off its footer", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await setAside(page);
  await page.getByRole("button", { name: "Stays", exact: true }).first().click();
  await expect(page.locator(".pane-footer")).toBeVisible();
  await expect(undo(page)).toBeVisible();
  await expect.poll(() => clearOfFooter(page)).toBe(true);
});

// The same with nothing else changing at that moment (at launch, a restored tab arrives that way).
test("a footer that arrives under a notice moves the notice above it", async ({ page }) => {
  await setAside(page);
  await expect(page.locator(".popover")).toHaveCount(0); // a menu still closing would place the notice again
  await page.evaluate(() => {
    const footer = document.body.appendChild(document.createElement("footer"));
    footer.className = "pane-footer";
    footer.style.cssText = "position:fixed;left:0;right:0;bottom:0;height:60px";
  });
  await expect.poll(() => clearOfFooter(page)).toBe(true);
});

test("the Projects page's own Undo notice goes with the page", async ({ page }) => {
  for (const title of ["Alpha", "Bravo", "Stays"]) await create(page, title);
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await page.evaluate(() =>
    localStorage.setItem("folio.preview.library", JSON.stringify({ version: 1, folders: [{ id: "f", name: "Essays", parent: null }], placement: {}, order: {} })),
  );
  await page.reload();
  const projectRow = (title: string) => page.locator(".project-row").filter({ hasText: title });
  for (const title of ["Alpha", "Bravo"]) await projectRow(title).locator(".outline-open").click({ modifiers: ["Meta"] });
  await projectRow("Alpha").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Move 2 items to folder…", exact: true }).click();
  await page.getByRole("menuitem", { name: "Essays", exact: true }).click();
  await expect(notice(page)).toContainText("Moved 2 items to Essays");
  await expect(undo(page)).toBeVisible();
  await projectRow("Stays").locator(".outline-open").click();
  await expect(page.locator(".pane-footer")).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
});

// The app's own snapshot before a Replace says nothing: its notice would hold the Undo back for its six seconds.
test("Replace in project offers its Undo at once, and keeps the safety snapshot without a word", async ({ page }) => {
  await create(page, "Motion notice");
  await page.getByRole("textbox", { name: "Writing editor" }).fill("The cat sat.");
  await page.getByRole("textbox", { name: "Search project" }).fill("cat");
  await page.locator(".find-hits").getByRole("button", { name: "Replace in project..." }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Replace with").fill("dog");
  await dialog.getByRole("button", { name: "Replace all" }).click();
  await expect(undo(page)).toBeVisible({ timeout: 2_000 });
  expect(await page.evaluate(() => window.__said)).toEqual(["Replaced 1."]);
  await page.getByRole("button", { name: "Snapshots & history", exact: true }).click();
  await expect(page.locator(".versions").getByRole("button", { name: /Before replacing “cat” in project/ })).toBeVisible();
});
