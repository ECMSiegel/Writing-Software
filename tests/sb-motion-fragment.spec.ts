import { test, expect, type Page } from "@playwright/test";
import { watch } from "./motion-helpers";
import { create } from "./pages-helpers";

// M3: Move to Fragments -- the snip is visible. A pointer click on the scissors
// turns the icon and slides the new Fragments row in; every other path is still.

// What `watch` calls each target.
const NAMES: [string, string][] = [
  ['[data-toolbar-button="fragments"] svg', "icon"],
  ['[data-group="fragments"] .entry-row', "fragment-row"],
  ['[data-group="fragments"] .group-heading', "fragments-heading"],
  [".writing-surface, .writing-surface *, .editor-paper, .writer-scroll", "editor"],
];

async function setup(page: Page, title: string) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await create(page, title);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  await expect(editor).toBeVisible();
  await editor.fill("alpha beta gamma delta");
  await editor.press("ControlOrMeta+a");
  await page.waitForFunction(() => document.getAnimations().length === 0);
  return editor;
}

const scissors = (page: Page) => page.getByRole("button", { name: "Move to Fragments" });

test("a pointer click turns the icon and slides the new row in, transform only", async ({ page }) => {
  await setup(page, "Fragment motion pointer");
  const anims = await watch(page, NAMES, () => scissors(page).click());
  const icon = anims.filter((a) => a.target === "icon");
  const row = anims.filter((a) => a.target === "fragment-row");
  expect(icon.length).toBe(2);
  expect(icon.every((a) => a.duration === 80)).toBe(true);
  expect(icon.flatMap((a) => a.all).join(" ")).toContain("rotate(-12deg)");
  expect(row).toHaveLength(1);
  expect(row[0].props).toEqual(["transform", "transform"]);
  expect(String(row[0].first.transform)).toMatch(/translateY/);
  for (const a of anims.filter((x) => x.target === "icon" || x.target === "fragment-row")) {
    expect([...new Set(a.props)]).toEqual(["transform"]);
  }
  expect(anims.filter((a) => a.target === "editor")).toHaveLength(0);
  expect(anims.filter((a) => a.target === "fragments-heading")).toHaveLength(0);
});

test("a collapsed Fragments group nudges its heading instead of a row", async ({ page }) => {
  await setup(page, "Fragment motion collapsed");
  await page.getByRole("button", { name: "Hide Fragments" }).click();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const anims = await watch(page, NAMES, () => scissors(page).click());
  expect(anims.filter((a) => a.target === "fragments-heading")).toHaveLength(1);
  expect(anims.filter((a) => a.target === "fragment-row")).toHaveLength(0);
  expect(anims.filter((a) => a.target === "icon").length).toBe(2);
  expect(anims.filter((a) => a.target === "editor")).toHaveLength(0);
});

test("the shortcut runs no animation on the icon, row or heading", async ({ page }) => {
  const editor = await setup(page, "Fragment motion shortcut");
  await editor.press("ControlOrMeta+Shift+m");
  await expect(editor).not.toContainText("alpha");
  await expect(page.locator('[data-group="fragments"] .entry-row')).toHaveCount(1);
  await page.waitForFunction(() => document.getAnimations().length === 0);
  // Second take, watched: the shortcut again after the pointer has moved.
  await editor.fill("one two three");
  await editor.press("ControlOrMeta+a");
  await page.mouse.move(0, 0);
  const anims = await watch(page, NAMES, () => editor.press("ControlOrMeta+Shift+m"));
  expect(anims.filter((a) => ["icon", "fragment-row", "fragments-heading", "editor"].includes(a.target))).toHaveLength(0);
  await expect(page.locator('[data-group="fragments"] .entry-row')).toHaveCount(2);
});

test("Reduce Motion: a pointer click runs no animation", async ({ page }) => {
  await setup(page, "Fragment motion reduced");
  await page.emulateMedia({ reducedMotion: "reduce" });
  const anims = await watch(page, NAMES, () => scissors(page).click());
  expect(anims.filter((a) => ["icon", "fragment-row", "fragments-heading", "editor"].includes(a.target))).toHaveLength(0);
  await expect(page.locator('[data-group="fragments"] .entry-row')).toHaveCount(1);
});
