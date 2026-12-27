import { test, expect, type Page } from "@playwright/test";
import { editorCaughtUp } from "./editor-sync";
import { create } from "./pages-helpers";

async function openProject(page: Page) {
  await page.addInitScript(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await create(page, "Search project");
}

const field = (page: Page) => page.getByRole("textbox", { name: "Search project" });
const clear = (page: Page) => page.getByRole("button", { name: "Clear search" });

test("clear button is absent when empty and clears while the field keeps focus", async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 850 });
  await openProject(page);
  await expect(clear(page)).toBeHidden();
  await field(page).fill("intro");
  await expect(clear(page)).toBeVisible();
  await clear(page).click();
  await expect(field(page)).toHaveValue("");
  await expect(field(page)).toBeFocused();
  await expect(clear(page)).toBeHidden();
});

test("clear button is icon-only, flat, square, colour hover at the search end", async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 850 });
  await openProject(page);
  await field(page).fill("x");
  const b = clear(page);
  await expect(b).toBeVisible();
  const box = await b.boundingBox();
  const input = await field(page).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(input!.x + input!.width - 1);
  expect(box!.width).toBeGreaterThanOrEqual(24);
  const style = (sel: "color" | "backgroundColor" | "borderRadius") =>
    b.evaluate((el, k) => getComputedStyle(el)[k as "color"], sel);
  expect(await style("backgroundColor")).toBe("rgba(0, 0, 0, 0)");
  expect(await style("borderRadius")).toBe("0px");
  expect(await b.textContent()).toBe("");
  const rest = await style("color");
  await b.hover();
  await expect.poll(() => style("color")).not.toBe(rest);
  expect(await style("backgroundColor")).toBe("rgba(0, 0, 0, 0)");
  await expect(b).toHaveCSS("text-shadow", "none");
});

test("Escape clears a non-empty query without leaving the field; the second Escape gives focus back to the writing", async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 850 });
  await openProject(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" }).first();
  await editor.click();
  await page.keyboard.press("ControlOrMeta+k");
  await expect(field(page)).toBeFocused();
  await page.keyboard.type("abc");
  await page.keyboard.press("Escape");
  await expect(field(page)).toHaveValue("");
  await expect(field(page)).toBeFocused();
  // KB-7 (ledger KB-g): Escape on the empty field lets go; the pinned sidebar stays.
  await page.keyboard.press("Escape");
  await expect(editor).toBeFocused();
  await expect(page.locator(".sidebar")).toBeVisible();
});

test("Escape on an empty field in the overlay sidebar still closes it", async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 850 });
  await openProject(page);
  await page.getByRole("button", { name: "Unpin sidebar" }).click();
  await page.locator(".sidebar-edge").hover();
  await field(page).focus();
  await field(page).fill("zz");
  await page.keyboard.press("Escape");
  await expect(field(page)).toHaveValue("");
  await expect(page.locator(".sidebar")).toHaveJSProperty("inert", false);
  await page.keyboard.press("Escape");
  await expect(page.locator(".sidebar")).toHaveJSProperty("inert", true);
});

test("fade uses opacity with the fast duration; Reduce Motion is instant", async ({ page }) => {
  await page.setViewportSize({ width: 1300, height: 850 });
  await openProject(page);
  // getByRole skips visibility:hidden, and the empty-state button is hidden.
  const t = () =>
    page.locator('[aria-label="Clear search"]').evaluate((el) => {
      const s = getComputedStyle(el);
      return { p: s.transitionProperty, d: s.transitionDuration };
    });
  const normal = await t();
  expect(normal.p).toContain("opacity");
  expect(normal.p).not.toContain("all");
  expect(normal.d).toContain("0.12s");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const reduced = await t();
  expect(reduced.d.split(",").every((d) => parseFloat(d) === 0)).toBe(true);
  await field(page).fill("q");
  await expect(clear(page)).toHaveCSS("opacity", "1");
});

// AR6: the field cannot take the keyboard while the sidebar is away, so the letters went over the selected words.
for (const how of ["pinned", "unpinned", "tucked"] as const)
  test(`Cmd-K with the sidebar ${how} shows it for the search; Escape gives the writing back its words`, async ({ page }) => {
    await page.setViewportSize({ width: 1300, height: 850 });
    await openProject(page);
    const shell = page.locator(".sidebar-shell");
    if (how === "unpinned") await page.getByRole("button", { name: "Unpin sidebar" }).click();
    const editor = page.getByRole("textbox", { name: "Writing editor" }).first();
    await editor.click();
    await page.keyboard.type("alpha beta");
    if (how === "tucked") await page.setViewportSize({ width: 850, height: 600 });
    await page.mouse.move(700, 500);
    if (how === "pinned") await expect(shell).toHaveClass(/is-pinned/);
    else await expect(shell).toHaveClass(/is-overlay/);
    if (how !== "pinned") await expect(shell).not.toHaveClass(/is-revealed/);
    const pinned = () => page.evaluate(() => JSON.parse(localStorage.getItem("folio.workspace.sidebar")!).pinned);
    const stored = await pinned();
    await page.keyboard.press("Shift+Alt+ArrowLeft");
    await editorCaughtUp(editor);
    await page.keyboard.press("ControlOrMeta+k");
    await expect(field(page)).toBeFocused();
    await expect(page.locator(".sidebar")).toBeVisible();
    await page.keyboard.type("alp");
    await expect(field(page)).toHaveValue("alp");
    await expect(page.locator(".find-hit").first()).toBeVisible();
    await expect(editor).toHaveText("alpha beta");
    expect(await pinned()).toBe(stored);
    // Again with the field in use: it keeps the keyboard and the words.
    await page.keyboard.press("ControlOrMeta+k");
    await expect(field(page)).toBeFocused();
    await expect(field(page)).toHaveValue("alp");
    await page.keyboard.press("Escape");
    await page.keyboard.press("Escape");
    if (how !== "pinned") await expect(shell).not.toHaveClass(/is-revealed/);
    await expect(editor).toBeFocused();
    await page.keyboard.type("two");
    await expect(editor).toHaveText("alpha two");
  });
