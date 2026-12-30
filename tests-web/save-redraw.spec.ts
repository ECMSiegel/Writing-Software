import { expect, type Page, test } from "@playwright/test";
import { keepBusy, letBusyGo } from "./busy";
import { openDoor } from "./door";

// The browser version's own store (IndexedDB): a save draws its mark and not the whole app, and closing the tab in the
// middle of a save asks first. tests/save-redraw.spec.ts has the rest. Set PW_BROWSER=webkit for WebKit.

type Seen = Window & { __appRenders: number; __seen: string[]; __from: number };
const renders = (page: Page) => page.evaluate(() => (window as unknown as Seen).__appRenders);
const mark = (page: Page) => page.locator(".save-status");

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

test("a slow save shows each state once and draws the app for none; closing in the middle of it asks", async ({ page, context }) => {
  await page.addInitScript(() => {
    const w = window as unknown as Seen & Record<string, unknown>;
    w.__appRenders = w.__from = 0;
    w.__seen = [];
    type Fiber = { type: unknown; flags: number; child: Fiber | null };
    const renderers = new Map<number, unknown>();
    w.__REACT_DEVTOOLS_GLOBAL_HOOK__ = {
      supportsFiber: true, isDisabled: false, renderers,
      inject: (r: unknown) => renderers.set(renderers.size + 1, r).size,
      checkDCE() {}, onScheduleFiberRoot() {}, onCommitFiberUnmount() {}, onPostCommitFiberRoot() {},
      onCommitFiberRoot(_id: number, root: { current: Fiber }) {
        // The first component is WebRoot; the next one under it is App.
        let f = root.current.child;
        for (let components = 0; f; f = f.child) if (typeof f.type === "function" && ++components === 2) break;
        if (f && f.flags & 1) w.__appRenders++;
      },
    };
    new MutationObserver(() => {
      const now = document.querySelector(".save-status .visually-hidden")?.textContent ?? "";
      if (now === w.__seen.at(-1)) return;
      w.__seen.push(now);
      if (now === "Unsaved edits") w.__from = w.__appRenders;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Tides");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await page.getByRole("textbox", { name: /^Writing editor/ }).first().click();
  await page.keyboard.type("alpha");
  await expect(mark(page)).toHaveText("Saved");
  await page.waitForTimeout(400);
  await page.evaluate(() => void ((window as unknown as Seen).__seen = ["Saved"]));

  // The database answers nobody, so the save waits.
  const busy = await context.newPage();
  await openDoor(busy);
  await keepBusy(busy);
  await page.bringToFront();
  const before = await renders(page);
  await page.keyboard.type("x");
  await expect(mark(page)).toHaveText("Saving…");
  expect(await renders(page), "the counter sees App").toBeGreaterThan(before);
  expect(await closing(page)).toBe("beforeunload");
  await letBusyGo(busy);
  await expect(mark(page)).toHaveText("Saved");
  await page.waitForTimeout(200);
  expect(await page.evaluate(() => (window as unknown as Seen).__seen)).toEqual(["Saved", "Unsaved edits", "Saving…", "Saved"]);
  // One is allowed: the goals' clock draws the app once a minute. "Saving…" and "Saved" drew it once each.
  expect(await page.evaluate(() => (window as unknown as Seen).__appRenders - (window as unknown as Seen).__from), "App redraws from Unsaved edits on").toBeLessThanOrEqual(1);
  expect(await closing(page)).toBeNull();
});
