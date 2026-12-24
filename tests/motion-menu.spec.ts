import { test, expect, type Locator, type Page } from "@playwright/test";

// M3: right-click menus fade in and out (120 ms, opacity + transform, 4 px up,
// top-left origin). A menu opened by a key, closed by Escape or Tab, or under
// Reduce Motion is instant both ways. ContextMenuSlot keeps the leaving menu
// inert and aria-hidden and replaces it at once on a second opening.

const TAB = process.env.PW_BROWSER === "webkit" ? "Alt+Tab" : "Tab";

type RecordedAnim = {
  duration: number;
  easing: string;
  fill: string;
  props: string[];
  transformOrigin: string;
  inert: boolean;
  ariaHidden: string | null;
};

declare global {
  interface Window {
    __menuAnims: RecordedAnim[];
    __maxMenus: number;
  }
}

const menuEl = (page: Page) => page.locator(".context-menu");
const menuRole = (page: Page) => page.getByRole("menu");
const sidebarRow = (page: Page, index = 0) =>
  page.locator('[data-group="manuscript"] .entry-main').nth(index);
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });

async function installProbes(page: Page) {
  await page.addInitScript(() => {
    window.__menuAnims = [];
    window.__maxMenus = 0;
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (
      this: Element,
      keyframes: Keyframe[] | PropertyIndexedKeyframes | null,
      options?: number | KeyframeAnimationOptions,
    ) {
      if (this.classList?.contains("context-menu")) {
        const frames = Array.isArray(keyframes) ? keyframes : [];
        const props = Array.from(
          new Set(
            frames.flatMap((f) =>
              Object.keys(f).filter((k) => k !== "offset" && k !== "easing" && k !== "composite"),
            ),
          ),
        ).sort();
        const opts = typeof options === "number" ? { duration: options } : (options ?? {});
        window.__menuAnims.push({
          duration: Number(opts.duration ?? 0),
          easing: String(opts.easing ?? "linear"),
          fill: String(opts.fill ?? "none"),
          props,
          transformOrigin: getComputedStyle(this).transformOrigin,
          inert: (this as HTMLElement).hasAttribute("inert"),
          ariaHidden: this.getAttribute("aria-hidden"),
        });
      }
      const made = orig.call(this, keyframes, options);
      // A leaving menu goes ten times slower, so a busy machine still finds it on its way out.
      if (this.classList?.contains("context-menu") && this.hasAttribute("inert")) made.playbackRate = 0.1;
      return made;
    };
    const recordCount = () => {
      const n = document.querySelectorAll(".context-menu").length;
      if (n > window.__maxMenus) window.__maxMenus = n;
    };
    document.addEventListener("DOMContentLoaded", () => {
      new MutationObserver(recordCount).observe(document.body, { childList: true, subtree: true });
      recordCount();
    });
  });
}

async function clearProbes(page: Page) {
  await page.evaluate(() => {
    window.__menuAnims = [];
    window.__maxMenus = document.querySelectorAll(".context-menu").length;
  });
}

const anims = (page: Page) => page.evaluate(() => window.__menuAnims.slice());
const maxMenus = (page: Page) => page.evaluate(() => window.__maxMenus);

async function waitMenuSettled(page: Page) {
  await menuEl(page).evaluate(async (el) => {
    await Promise.all(el.getAnimations().map((a) => a.finished.catch(() => {})));
  });
}

async function createProject(page: Page, title: string, extraSection = false) {
  await page.setViewportSize({ width: 1240, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(editor(page)).toBeVisible();
  if (extraSection) {
    await page.getByRole("button", { name: "New section", exact: true }).click();
    await page.getByLabel("Title", { exact: true }).fill("Second section");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.locator('[data-group="manuscript"] .entry-main')).toHaveCount(2);
  }
}

async function rightClick(page: Page, target: Locator) {
  const box = (await target.boundingBox())!;
  await page.mouse.click(box.x + 24, box.y + box.height / 2, { button: "right" });
}

test("pointer-opened menu arrives and leaves in 120 ms opacity+transform; inert while leaving", async ({ page }) => {
  await installProbes(page);
  await createProject(page, "Menu fade", true);
  await clearProbes(page);

  await rightClick(page, sidebarRow(page, 0));
  await expect(menuRole(page)).toBeVisible();
  const enterAnims = await anims(page);
  expect(enterAnims).toHaveLength(1);
  expect(enterAnims[0].duration).toBe(120);
  expect(enterAnims[0].easing).toBe("cubic-bezier(0.2, 0, 0, 1)");
  expect(enterAnims[0].props).toEqual(["opacity", "transform"]);
  expect(enterAnims[0].transformOrigin).toBe("0px 0px");
  expect(enterAnims[0].inert).toBe(false);

  await waitMenuSettled(page);
  await clearProbes(page);

  // Outside click closes with a 120 ms fade out, inert and aria-hidden.
  await editor(page).click();
  await expect(menuRole(page)).toHaveCount(0);
  const leaveState = await page.evaluate(() => {
    const el = document.querySelector(".context-menu");
    return {
      present: Boolean(el),
      inert: el?.hasAttribute("inert") ?? false,
      ariaHidden: el?.getAttribute("aria-hidden") ?? null,
      running: el ? el.getAnimations().filter((a) => a.playState === "running" || a.pending).length : 0,
    };
  });
  const leaveAnims = await anims(page);
  expect(leaveAnims).toHaveLength(1);
  expect(leaveAnims[0].duration).toBe(120);
  expect(leaveAnims[0].easing).toBe("cubic-bezier(0.4, 0, 1, 1)");
  expect(leaveAnims[0].props).toEqual(["opacity", "transform"]);
  expect(leaveAnims[0].inert).toBe(true);
  expect(leaveAnims[0].ariaHidden).toBe("true");
  expect(leaveState.present).toBe(true);
  expect(leaveState.inert).toBe(true);
  expect(leaveState.ariaHidden).toBe("true");
  expect(leaveState.running).toBe(1);
  await expect(editor(page)).toBeFocused();

  await expect(menuEl(page)).toHaveCount(0);
  await expect(editor(page)).toBeFocused();
});

test("Escape and Tab close a pointer-opened menu in the same frame with no animation", async ({ page }) => {
  await installProbes(page);
  await createProject(page, "Menu instant close", true);

  for (const key of ["Escape", TAB]) {
    await rightClick(page, sidebarRow(page, 0));
    await expect(menuRole(page)).toBeVisible();
    await waitMenuSettled(page);
    await clearProbes(page);
    await expect(menuRole(page), `${key}: menu focused before key`).toBeFocused();

    await page.keyboard.press(key);
    expect(await menuEl(page).count(), `${key}: removed immediately`).toBe(0);
    expect(await anims(page), `${key}: no leave animation`).toEqual([]);
    if (key === "Escape") {
      await expect(sidebarRow(page, 0)).toBeFocused();
    }
  }
});

test("ContextMenu key makes no animation on open or on pointer close", async ({ page }) => {
  await installProbes(page);
  await createProject(page, "Menu key", true);

  // Outside click close after ContextMenu key open.
  await sidebarRow(page, 0).focus();
  await clearProbes(page);
  await page.keyboard.press("ContextMenu");
  await expect(menuRole(page)).toBeVisible();
  await expect(menuRole(page)).toBeFocused();
  expect(await anims(page), "key open has no animation").toEqual([]);

  await editor(page).click();
  expect(await menuEl(page).count(), "key-opened menu removed immediately on pointer close").toBe(0);
  expect(await anims(page), "pointer close of key-opened menu has no animation").toEqual([]);

  // Picking a row by click after ContextMenu key open is also instant.
  await sidebarRow(page, 0).focus();
  await clearProbes(page);
  await page.keyboard.press("ContextMenu");
  await expect(menuRole(page)).toBeVisible();
  await menuRole(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
  expect(await menuEl(page).count()).toBe(0);
  expect(await anims(page), "row pick on key-opened menu has no animation").toEqual([]);
  await expect(page.getByRole("dialog").getByLabel("Title", { exact: true })).toBeFocused();
});

test("picking a row fades out and keeps focus where the action put it", async ({ page }) => {
  await installProbes(page);
  await createProject(page, "Menu row focus", true);

  await rightClick(page, sidebarRow(page, 0));
  await expect(menuRole(page)).toBeVisible();
  await waitMenuSettled(page);
  await clearProbes(page);

  await menuRole(page).getByRole("menuitem", { name: "Rename", exact: true }).click();
  const titleInput = page.getByRole("dialog").getByLabel("Title", { exact: true });
  await expect(titleInput).toBeFocused();
  const leaveAnims = await anims(page);
  expect(leaveAnims).toHaveLength(1);
  expect(leaveAnims[0].duration).toBe(120);
  expect(leaveAnims[0].easing).toBe("cubic-bezier(0.4, 0, 1, 1)");
  expect(leaveAnims[0].props).toEqual(["opacity", "transform"]);
  expect(leaveAnims[0].inert).toBe(true);
  expect(leaveAnims[0].ariaHidden).toBe("true");

  await expect(menuEl(page)).toHaveCount(0);
  await expect(titleInput).toBeFocused();
});

test("second right-click while leaving shows one menu only and leaving menu ignores clicks", async ({ page }) => {
  await installProbes(page);
  await createProject(page, "Menu single", true);
  await clearProbes(page);

  const row0 = sidebarRow(page, 0);
  const row1 = sidebarRow(page, 1);
  const row1Title = (await row1.textContent())!.trim();

  await rightClick(page, row0);
  await expect(menuRole(page)).toBeVisible();
  await waitMenuSettled(page);

  const leavingBox = (await menuEl(page).boundingBox())!;
  // Start leaving via outside click, then immediately click inside the leaving menu area (should not run any item).
  await editor(page).click();
  await expect(menuRole(page)).toHaveCount(0);
  expect(await menuEl(page).count()).toBe(1);
  await page.mouse.click(leavingBox.x + leavingBox.width / 2, leavingBox.y + 12);
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(menuEl(page)).toHaveCount(0);

  // Now open row 0, start leaving, and immediately right-click row 1 mid-leave.
  await clearProbes(page);
  await rightClick(page, row0);
  await expect(menuRole(page)).toBeVisible();
  await waitMenuSettled(page);
  const r1 = (await row1.boundingBox())!;
  await editor(page).click();
  const wasLeaving = await page.evaluate((pt) => {
    const leaving = document.querySelector(".context-menu")?.hasAttribute("inert") ?? false;
    const el = document.elementFromPoint(pt.x, pt.y);
    el?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: pt.x, clientY: pt.y }));
    return leaving;
  }, { x: r1.x + 24, y: r1.y + r1.height / 2 });
  expect(wasLeaving, "second open arrived while the first menu was leaving").toBe(true);

  await expect(menuRole(page)).toBeVisible();
  await expect(menuRole(page)).toHaveAccessibleName(`${row1Title} actions`);
  await expect(menuEl(page)).toHaveCount(1);
  await expect(menuEl(page)).not.toHaveAttribute("inert", "");
  expect(await maxMenus(page)).toBe(1);
});

test("Reduce Motion makes pointer open and close instant", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await installProbes(page);
  await createProject(page, "Menu reduced", true);
  await clearProbes(page);

  await rightClick(page, sidebarRow(page, 0));
  await expect(menuRole(page)).toBeVisible();
  expect(await anims(page)).toEqual([]);

  await editor(page).click();
  expect(await menuEl(page).count()).toBe(0);
  expect(await anims(page)).toEqual([]);
});

test("Projects page menu fades in and out and never shows two menus", async ({ page }) => {
  await installProbes(page);
  await page.setViewportSize({ width: 1240, height: 800 });
  await page.goto("/");
  for (const title of ["First", "Second"]) {
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await expect(page.locator(".library")).toBeVisible();
  }
  await expect(page.locator(".project-row")).toHaveCount(2);
  await clearProbes(page);

  const first = page.locator(".project-row").filter({ hasText: "First" }).locator(".outline-open");
  const second = page.locator(".project-row").filter({ hasText: "Second" }).locator(".outline-open");

  await rightClick(page, first);
  await expect(menuRole(page)).toBeVisible();
  const enterAnims = await anims(page);
  expect(enterAnims).toHaveLength(1);
  expect(enterAnims[0].duration).toBe(120);
  expect(enterAnims[0].easing).toBe("cubic-bezier(0.2, 0, 0, 1)");
  expect(enterAnims[0].props).toEqual(["opacity", "transform"]);

  await waitMenuSettled(page);
  await clearProbes(page);

  // Outside click on the logo starts leave, then right-click second mid-leave.
  const secondBox = (await second.boundingBox())!;
  await page.locator(".brand").click();
  await expect(menuRole(page)).toHaveCount(0);
  const leaveAnims = await anims(page);
  expect(leaveAnims).toHaveLength(1);
  expect(leaveAnims[0].duration).toBe(120);
  expect(leaveAnims[0].easing).toBe("cubic-bezier(0.4, 0, 1, 1)");
  expect(leaveAnims[0].props).toEqual(["opacity", "transform"]);
  expect(leaveAnims[0].inert).toBe(true);
  expect(leaveAnims[0].ariaHidden).toBe("true");

  const wasLeaving = await page.evaluate((pt) => {
    const leaving = document.querySelector(".context-menu")?.hasAttribute("inert") ?? false;
    const el = document.elementFromPoint(pt.x, pt.y);
    el?.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true, clientX: pt.x, clientY: pt.y }));
    return leaving;
  }, { x: secondBox.x + 24, y: secondBox.y + secondBox.height / 2 });
  expect(wasLeaving, "second open arrived while the first menu was leaving").toBe(true);
  await expect(menuRole(page)).toBeVisible();
  await expect(menuRole(page)).toHaveAccessibleName("Second actions");
  await expect(menuEl(page)).toHaveCount(1);
  await expect(menuEl(page)).not.toHaveAttribute("inert", "");
  expect(await maxMenus(page)).toBe(1);
});
