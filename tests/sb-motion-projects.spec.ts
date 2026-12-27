import { test, expect, type Page } from "@playwright/test";
import { watch, type Anim } from "./motion-helpers";

// M2: Projects <-> document -- the page comes forward. A pointer open fades and
// raises only the sheet; a pointer return to Projects fades the library and
// staggers its rows. Keyboard, the palette and Reduce Motion: nothing.

// What `watch` calls each target.
const CHROME = "[data-group], aside, .project-sidebar, nav, .tabs, header";
const NAMES: [string, string][] = [
  [".library", "library"],
  [".project-row", "row"],
  [".editor-paper", "sheet"],
  [".writing-surface, .writing-surface *", "editor-content"],
  [`:is(${CHROME}), :is(${CHROME}) *`, "chrome"],
];

async function seed(page: Page, titles: string[]) {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  for (const title of titles) {
    await page.getByRole("button", { name: "Start new project" }).click();
    await page.getByRole("button", { name: "Blank", exact: true }).click();
    await page.getByLabel("Project title").fill(title);
    await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
    await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await expect(page.locator(".library")).toBeVisible();
  }
  await expect(page.locator(".project-row")).toHaveCount(titles.length);
  await page.waitForFunction(() => document.getAnimations().length === 0);
}

const known = (anims: Anim[]) => anims.filter((a) => ["library", "row", "sheet", "chrome", "editor-content"].includes(a.target));
const rowButton = (page: Page, title: string) => page.locator(".project-row").filter({ hasText: title }).locator(".row-label");
const toProjects = (page: Page) => page.getByRole("button", { name: "Projects", exact: true });
const TITLES = ["Alpha draft", "Beta notes", "Gamma"];

test("a pointer open fades and raises only the sheet", async ({ page }) => {
  await seed(page, TITLES);
  const anims = await watch(page, NAMES, () => rowButton(page, "Beta notes").click());
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  const sheet = anims.filter((a) => a.target === "sheet");
  expect(sheet).toHaveLength(1);
  expect(sheet[0].duration).toBe(180);
  expect([...new Set(sheet[0].props)].sort()).toEqual(["opacity", "transform"]);
  expect(Number(sheet[0].first.opacity)).toBe(0);
  expect(String(sheet[0].first.transform)).toContain("translateY(4px)");
  expect(anims.filter((a) => a.target === "chrome")).toHaveLength(0);
  expect(anims.filter((a) => a.target === "editor-content")).toHaveLength(0);
  expect(anims.filter((a) => a.target === "library" || a.target === "row")).toHaveLength(0);
});

test("opening with Enter runs no animation", async ({ page }) => {
  await seed(page, TITLES);
  await rowButton(page, "Beta notes").focus();
  const anims = await watch(page, NAMES, () => page.keyboard.press("Enter"));
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(known(anims)).toHaveLength(0);
});

test("Reduce Motion: a pointer open runs no animation", async ({ page }) => {
  await seed(page, TITLES);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const anims = await watch(page, NAMES, () => rowButton(page, "Beta notes").click());
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  expect(known(anims)).toHaveLength(0);
});

test("a pointer return fades the library in and staggers its rows", async ({ page }) => {
  await seed(page, TITLES);
  await rowButton(page, "Beta notes").click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  const anims = await watch(page, NAMES, () => toProjects(page).click());
  await expect(page.locator(".project-row")).toHaveCount(3);
  const lib = anims.filter((a) => a.target === "library");
  expect(lib).toHaveLength(1);
  expect(lib[0].duration).toBe(120);
  expect([...new Set(lib[0].props)]).toEqual(["opacity"]);
  expect(Number(lib[0].first.opacity)).toBe(0);
  const rows = anims.filter((a) => a.target === "row");
  expect(rows).toHaveLength(3);
  expect(rows.every((r) => [...new Set(r.props)].join() === "transform")).toBe(true);
  expect(rows.map((r) => r.delay).sort((a, b) => a - b)).toEqual([0, 15, 30]);
  expect(anims.filter((a) => a.target === "chrome" || a.target === "sheet")).toHaveLength(0);
});

test("returning with the keyboard runs no animation", async ({ page }) => {
  await seed(page, TITLES);
  await rowButton(page, "Beta notes").click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await toProjects(page).focus();
  const anims = await watch(page, NAMES, () => page.keyboard.press("Enter"));
  await expect(page.locator(".project-row")).toHaveCount(3);
  expect(known(anims)).toHaveLength(0);
});

test("Reduce Motion: a pointer return runs no animation", async ({ page }) => {
  await seed(page, TITLES);
  await rowButton(page, "Beta notes").click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  const anims = await watch(page, NAMES, () => toProjects(page).click());
  await expect(page.locator(".project-row")).toHaveCount(3);
  expect(known(anims)).toHaveLength(0);
});
