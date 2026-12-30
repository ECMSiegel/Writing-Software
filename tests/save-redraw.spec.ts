import { expect, test, type Page } from "@playwright/test";

// A save draws its own mark and nothing else. Before, "Saving…" and "Saved" each drew the whole app again (115 ms in
// WebKit with 500,000 words), and so did leaving the window with nothing to save. The other cases hold what a writer
// sees and a screen reader is told of a save to what it was. The Mac's store is stood in for: this proves nothing
// about the real one.

type Store = {
  /** How long a save takes, and what it is refused with. */
  wait: number;
  refuses: string;
  saves: number;
  /** App redraws from the moment each save was asked for until 200 ms after its answer. */
  redraws: number[];
  /** Localstorage takes no recovery copy. */
  noJournal: boolean;
};
type Seen = Window & { __store: Store; __appRenders: number; __seen: string[] };
const store = (page: Page, now: Partial<Store>) => page.evaluate((n) => void Object.assign((window as unknown as Seen).__store, n), now);
const saves = (page: Page) => page.evaluate(() => (window as unknown as Seen).__store.saves);
const seen = (page: Page) => page.evaluate(() => (window as unknown as Seen).__seen.slice(1));
/** Keeps what is shown now, which `seen` leaves out. */
const forget = (page: Page) => page.evaluate(() => void (window as unknown as Seen).__seen.splice(0, (window as unknown as Seen).__seen.length - 1));
const mark = (page: Page) => page.locator(".save-status");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const leaveWindow = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event("blur")));

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Seen & Record<string, unknown>;
    w.__appRenders = 0;
    w.__seen = [];
    const m: Store = (w.__store = { wait: 0, refuses: "", saves: 0, redraws: [], noJournal: false });
    // App renders, by the hook React calls for its developer tools (as in sc-progress-redraw.spec.ts).
    type Fiber = { type: unknown; flags: number; child: Fiber | null };
    const renderers = new Map<number, unknown>();
    w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true, isDisabled: false, renderers,
      inject: (r: unknown) => renderers.set(renderers.size + 1, r).size,
      checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
      onCommitFiberRoot(_id: number, root: { current: Fiber }) {
        let f = root.current.child;
        while (f && typeof f.type !== "function") f = f.child;
        if (f && f.flags & 1) w.__appRenders++;
      },
    };
    // Each thing shown of a save, in order: the mark's words, and the alert's. The same alert put up again counts again.
    let alert: Element | null = null;
    new MutationObserver(() => {
      const banner = document.querySelector(".error-banner");
      const now = (document.querySelector(".save-status .visually-hidden")?.textContent ?? "") + (banner ? " | " + banner.querySelector("span")!.textContent : "");
      if (now !== w.__seen.at(-1) || (banner && banner !== alert)) w.__seen.push(now);
      alert = banner;
    }).observe(document, { subtree: true, childList: true, characterData: true });
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (m.noJournal && key.startsWith("folio.recovery")) throw new DOMException("The quota has been exceeded.", "QuotaExceededError");
      return setItem.call(this, key, value);
    };
    let next = 1;
    const commands: Record<string, () => unknown> = {
      "plugin:event|listen": () => next++,
      list_projects: () => ({ projects: [], damaged: [] }),
      storage_path: () => "/Projects",
      default_backup_folder: () => "/Backups",
      list_backups: () => [], list_trash: () => ({ items: [], unreadable: 0 }), list_versions: () => [], font_list: () => [], system_font_families: () => [], take_open_links: () => [],
      save_changes: async () => {
        m.saves++;
        const [before, refusal] = [w.__appRenders, m.refuses];
        await new Promise((done) => setTimeout(done, m.wait));
        setTimeout(() => m.redraws.push(w.__appRenders - before), 200);
        if (refusal) throw refusal;
        return null;
      },
    };
    Object.assign(window, {
      isTauri: true,
      __TAURI_EVENT_PLUGIN_INTERNALS__: { unregisterListener: () => {} },
      __TAURI_INTERNALS__: {
        metadata: { currentWindow: { label: "main" }, currentWebview: { label: "main", windowLabel: "main" } },
        transformCallback: () => next++, unregisterCallback: () => {}, convertFileSrc: (path: string) => path,
        invoke: async (name: string) => (await commands[name]?.()) ?? null,
      },
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Tides");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await editor(page).click();
  await page.keyboard.type("Kept. ");
  await expect.poll(() => saves(page)).toBeGreaterThan(0);
  await expect(mark(page)).toHaveText("Saved");
  await page.waitForTimeout(400);
  await forget(page);
});

/** Closes the window as the writer does, and answers what the browser asks first: null when it just closes. */
async function closing(page: Page): Promise<string | null> {
  const asks = page.waitForEvent("dialog").then(async (dialog) => {
    const type = dialog.type();
    await dialog.dismiss(); // stay
    return type;
  }, () => null);
  const closes = page.waitForEvent("close").then(() => null, () => null);
  await page.close({ runBeforeUnload: true });
  return Promise.race([asks, closes]);
}

test("a save, and leaving the window with nothing to save, do not draw the app again", async ({ page }) => {
  await store(page, { wait: 40, redraws: [] });
  for (let i = 1; i <= 3; i++) {
    await page.keyboard.type("x");
    await expect.poll(() => page.evaluate(() => (window as unknown as Seen).__store.redraws.length)).toBe(i);
  }
  const saving = await page.evaluate(() => (window as unknown as Seen).__store.redraws);
  const before = await page.evaluate(() => (window as unknown as Seen).__appRenders);
  await forget(page);
  for (let i = 0; i < 3; i++) {
    await leaveWindow(page);
    await page.waitForTimeout(100);
  }
  const leaving = (await page.evaluate(() => (window as unknown as Seen).__appRenders)) - before;
  // One is allowed: the goals' clock draws the app once a minute.
  expect(saving.reduce((n, x) => n + x, 0), `App redraws by three saves: ${saving}`).toBeLessThanOrEqual(1);
  expect(leaving, "App redraws by leaving the window three times").toBeLessThanOrEqual(1);
  expect(await seen(page)).toEqual([]);
  // The counter sees App.
  await page.keyboard.type("y");
  await expect.poll(() => page.evaluate(() => (window as unknown as Seen).__appRenders)).toBeGreaterThan(before + leaving);
});

for (const wait of [40, 2_000])
  test(`a store that takes ${wait} ms: Unsaved edits, Saving…, Saved, each once, with a letter typed meanwhile too`, async ({ page }) => {
    await store(page, { wait });
    const from = await saves(page);
    await page.keyboard.type("x");
    await expect.poll(() => saves(page)).toBe(from + 1);
    await expect(mark(page)).toHaveText("Saved");
    expect(await seen(page)).toEqual(["Unsaved edits", "Saving…", "Saved"]);
    if (wait < 1_000) return;
    await forget(page);
    await page.keyboard.type("y");
    await expect(mark(page)).toHaveText("Saving…");
    await mark(page).click();
    const saved = page.getByRole("dialog", { name: "Storage health" }).locator(".row").first();
    await expect(saved).toContainText("Saving now");
    await expect(saved).not.toContainText("Saving now");
    await page.keyboard.press("Escape");
    await editor(page).click();
    await forget(page);
    await page.keyboard.type("z");
    await expect(mark(page)).toHaveText("Saving…");
    await page.keyboard.type("z");
    await expect(mark(page)).toHaveText("Saved", { timeout: 10_000 });
    expect(await seen(page)).toEqual(["Unsaved edits", "Saving…", "Unsaved edits", "Saving…", "Saved"]);
  });

test("a store that refuses, refuses again when the window is left, and then works: the alert is put up twice and goes", async ({ page }) => {
  await store(page, { wait: 40, refuses: "database or disk is full" });
  await page.keyboard.type("x");
  const failed = "Save failed | database or disk is full";
  await expect.poll(() => seen(page)).toEqual(["Unsaved edits", "Saving…", failed]);
  await expect(page.getByRole("alert")).toHaveText(/database or disk is full/);
  await page.waitForTimeout(300);
  await leaveWindow(page);
  await expect.poll(() => seen(page)).toEqual(["Unsaved edits", "Saving…", failed, "Saving…", failed]);
  await store(page, { refuses: "" });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(mark(page)).toHaveText("Saved");
  expect(await seen(page)).toEqual(["Unsaved edits", "Saving…", failed, "Saving…", failed, "Saving…", "Saved"]);
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("no room for the recovery copy while a save runs: that is said until the save after it", async ({ page }) => {
  await store(page, { wait: 600 });
  await page.keyboard.type("x");
  await expect(mark(page)).toHaveText("Saving…");
  await store(page, { noJournal: true });
  await page.keyboard.type("y");
  await expect(mark(page)).toHaveText("Save failed");
  await expect(mark(page)).toHaveText("Saved");
  expect(await seen(page)).toEqual([
    "Unsaved edits", "Saving…", "Save failed | Recovery journal is full or unavailable. Saving directly to disk…", "Saving…", "Saved",
  ]);
});

test("closing asks first in the middle of a save, from the letter on, and after a failure; not once it is saved", async ({ page }) => {
  await store(page, { wait: 2_000 });
  // In the very task of the letter, before anything is drawn.
  const atOnce = await editor(page).evaluate((el: any) => {
    el.editor.commands.insertContent("x");
    return !window.dispatchEvent(new Event("beforeunload", { cancelable: true }));
  });
  expect(atOnce).toBe(true);
  await expect(mark(page)).toHaveText("Saving…");
  expect(await closing(page)).toBe("beforeunload");
  await store(page, { refuses: "locked", wait: 40 });
  await page.keyboard.type("y");
  await expect(mark(page)).toHaveText("Save failed", { timeout: 10_000 });
  expect(await closing(page)).toBe("beforeunload");
  await store(page, { refuses: "" });
  await page.getByRole("button", { name: "Retry", exact: true }).click();
  await expect(mark(page)).toHaveText("Saved");
  expect(await closing(page)).toBeNull();
});
