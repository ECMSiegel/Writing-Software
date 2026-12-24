import { expect, test, type Page } from "@playwright/test";

// M5: the hidden sidebar forgives a slip of the mouse (300 ms wait before hiding,
// cancelled on return, pin, tuck or unmount, re-checked when it fires).

declare global {
  interface Window {
    __sidebarRan: string[];
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__sidebarRan = [];
    document.addEventListener(
      "transitionrun",
      (event) => {
        const target = event.target as Element;
        if (target.matches?.(".sidebar")) window.__sidebarRan.push(event.propertyName);
      },
      true,
    );
  });
});

const shell = (page: Page) => page.locator(".sidebar-shell");
const sidebar = (page: Page) => page.locator(".sidebar-shell .sidebar");
const duration = (page: Page) => sidebar(page).evaluate((el) => getComputedStyle(el).transitionDuration);

async function ran(page: Page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
  return page.evaluate(() => window.__sidebarRan.splice(0));
}

async function quiet(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await ran(page);
}

async function createAndUnpin(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Sidebar Leave");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.getByRole("button", { name: "Unpin sidebar" }).click();
  await page.mouse.move(700, 400);
  await expect(shell(page)).not.toHaveClass(/is-revealed/);
  await quiet(page);
}

async function revealFromEdge(page: Page) {
  await page.mouse.move(600, 400);
  await page.mouse.move(3, 400);
  await expect(shell(page)).toHaveClass(/is-revealed/);
}

test("leaving for 100 ms and returning keeps the sidebar open; leaving for 400 ms hides it", async ({ page }) => {
  await createAndUnpin(page);
  await revealFromEdge(page);

  // Slip out for 100 ms and return: stays revealed, and the cancelled timer does not fire later.
  await page.mouse.move(700, 400);
  await page.waitForTimeout(100);
  expect(await shell(page).evaluate((el) => el.classList.contains("is-revealed")), "still revealed at 100 ms").toBe(true);
  await page.mouse.move(3, 400);
  await page.waitForTimeout(350);
  expect(await shell(page).evaluate((el) => el.classList.contains("is-revealed")), "timer cancelled after return").toBe(true);

  // Leave and stay away: hidden.
  await page.mouse.move(700, 400);
  await expect(shell(page), "hidden after the wait").not.toHaveClass(/is-revealed/, { timeout: 1000 });
});

test("when the leave timer fires it re-checks keep-open (focus entering during wait)", async ({ page }) => {
  await createAndUnpin(page);
  await revealFromEdge(page);

  // Leave to start the timer, then focus the search input before 300 ms elapses.
  await page.mouse.move(700, 400);
  await page.waitForTimeout(50);
  await page.locator('.sidebar input[aria-label="Search project"]').focus();
  await page.waitForTimeout(450);
  expect(await shell(page).evaluate((el) => el.classList.contains("is-revealed")), "kept open by focus entering during wait").toBe(true);
});

test("leaving with a menu open, then closing the menu, keeps the sidebar open", async ({ page }) => {
  await createAndUnpin(page);
  await revealFromEdge(page);
  const opening = page.locator('[data-group="manuscript"] .entry-row').filter({ hasText: "Opening" }).locator(".entry-main");
  await opening.click({ button: "right" });
  await expect(page.getByRole("menu")).toBeVisible();

  await page.mouse.move(700, 400);
  await page.waitForTimeout(450);
  await expect(shell(page)).toHaveClass(/is-revealed/);

  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await page.waitForTimeout(450);
  await expect(shell(page)).toHaveClass(/is-revealed/);
});

test("pinning during the leave wait cancels it and keeps the sidebar shown", async ({ page }) => {
  await createAndUnpin(page);
  await revealFromEdge(page);

  await page.mouse.move(700, 400);
  await page.waitForTimeout(50);
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(shell(page)).toHaveClass(/is-pinned/);
  await expect(shell(page)).toHaveClass(/is-revealed/);
  await page.waitForTimeout(450);
  await expect(shell(page)).toHaveClass(/is-pinned/);
  await expect(shell(page)).toHaveClass(/is-revealed/);
});

test("Cmd+\\ in both directions runs no transition or animation", async ({ page }) => {
  await createAndUnpin(page);

  // Overlay/hidden -> pinned.
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(shell(page)).toHaveClass(/is-pinned/);
  expect(await duration(page)).toBe("0s");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await ran(page)).toEqual([]);

  // Pinned -> overlay/hidden.
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(shell(page)).toHaveClass(/is-overlay/);
  await expect(shell(page)).not.toHaveClass(/is-revealed/);
  expect(await duration(page)).toBe("0s");
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await ran(page)).toEqual([]);
});

test("Escape hides the unpinned sidebar in the same frame", async ({ page }) => {
  await createAndUnpin(page);
  await page.getByRole("button", { name: "Show sidebar" }).focus();
  await page.keyboard.press("Enter");
  await expect(shell(page)).toHaveClass(/is-revealed/);
  await quiet(page);

  const sameFrame = await page.evaluate(async () => {
    const pin = document.querySelector<HTMLElement>(".sidebar-pin")!;
    pin.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
    await new Promise((r) => requestAnimationFrame(() => r(undefined)));
    const sh = document.querySelector(".sidebar-shell")!;
    const side = document.querySelector(".sidebar-shell .sidebar")!;
    return {
      revealed: sh.classList.contains("is-revealed"),
      duration: getComputedStyle(side).transitionDuration,
      animations: document.getAnimations().length,
    };
  });
  expect(sameFrame.revealed).toBe(false);
  expect(sameFrame.duration).toBe("0s");
  expect(sameFrame.animations).toBe(0);
  expect(await ran(page)).toEqual([]);
});

test("with Reduce Motion revealing and hiding are instant while the 300 ms leave wait still holds", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await createAndUnpin(page);

  await revealFromEdge(page);
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await ran(page)).toEqual([]);

  await page.mouse.move(700, 400);
  await page.waitForTimeout(100);
  expect(await shell(page).evaluate((el) => el.classList.contains("is-revealed")), "still revealed at 100 ms (reduced motion)").toBe(true);
  await page.mouse.move(3, 400);
  await page.waitForTimeout(350);
  expect(await shell(page).evaluate((el) => el.classList.contains("is-revealed")), "timer cancelled after return (reduced motion)").toBe(true);

  await page.mouse.move(700, 400);
  await expect(shell(page), "hidden after the wait (reduced motion)").not.toHaveClass(/is-revealed/, { timeout: 1000 });
  expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  expect(await ran(page)).toEqual([]);
});
