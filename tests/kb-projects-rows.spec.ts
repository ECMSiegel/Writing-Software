import { expect, test, type Page } from "@playwright/test";

// KB-19: the Projects rows are one Tab stop. Up and Down move between rows, Right and Left move
// between a row's own buttons, Home and End go to the ends. Browser preview storage only.

async function createProject(page: Page, title: string) {
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.getByRole("button", { name: "Projects", exact: true }).click();
  await expect(page.locator(".library")).toBeVisible();
}

async function seed(page: Page, titles: string[], folder = false) {
  await page.setViewportSize({ width: 2560, height: 1415 });
  await page.goto("/");
  for (const title of titles) await createProject(page, title);
  await expect(page.locator(".project-row")).toHaveCount(titles.length);
  if (folder) {
    await page.getByRole("button", { name: "New folder", exact: true }).click();
    const input = page.getByRole("textbox", { name: "Folder name" });
    await expect(input).toBeFocused();
    await page.keyboard.type("Essays");
    await page.keyboard.press("Enter");
    await expect(page.locator("[data-folder-heading]")).toHaveCount(1);
    // The page puts focus back on the new folder a frame later (focusLater); under load that lands mid-test.
    await expect(page.locator(".folder-row .folder-chevron")).toBeFocused();
  }
}

const TITLES = ["One", "Two", "Three", "Four", "Five"];

/** The accessible name of the focused control and the row it sits in. */
const where = (page: Page) =>
  page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    const row = el?.closest<HTMLElement>(".outline-row");
    return {
      label: el?.getAttribute("aria-label") || el?.textContent?.trim() || "",
      row: row?.querySelector(".project-name, .folder-name")?.textContent?.trim() ?? null,
    };
  });
const stopsInBody = (page: Page, body = ".outline-body") =>
  page.evaluate(
    (selector) =>
      Array.from(document.querySelectorAll<HTMLElement>(`${selector} button, ${selector} [tabindex], ${selector} input`)).filter(
        (el) => el.tabIndex >= 0,
      ).length,
    body,
  );
const lastHeaderStop = (page: Page) =>
  page.locator(".outline-header").locator("button, [tabindex]").last();
const rowButton = (page: Page, title: string) =>
  page.locator(".project-row").filter({ hasText: title }).locator(".outline-open");

test("the rows are one Tab stop; Up, Down, Home and End move between rows", async ({ page }) => {
  await seed(page, TITLES, true);
  expect(await stopsInBody(page)).toBe(1);

  await lastHeaderStop(page).focus();
  await page.keyboard.press("Tab");
  const first = await where(page);
  expect(first.row).not.toBeNull();
  // Tab again leaves the list: the 5 projects and the folder are one stop, not six.
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".outline-body")))).toBe(false);
  await page.keyboard.press("Shift+Tab");
  expect((await where(page)).row).toBe(first.row);

  await page.keyboard.press("ArrowDown");
  const second = await where(page);
  expect(second.row).not.toBe(first.row);
  await page.keyboard.press("ArrowUp");
  expect((await where(page)).row).toBe(first.row);
  await page.keyboard.press("End");
  const last = await where(page);
  expect(last.row).not.toBe(first.row);
  await page.keyboard.press("Home");
  expect((await where(page)).row).toBe(first.row);

  // After an arrow move, Tab and Shift+Tab both leave the list.
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".outline-body")))).toBe(false);
  await lastHeaderStop(page).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".outline-body")))).toBe(false);
});

test("Right on a project row reaches its cells and then Delete, and Left comes back", async ({ page }) => {
  await seed(page, TITLES);
  await rowButton(page, "Three").focus();
  const names: string[] = [];
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("ArrowRight");
    const at = await where(page);
    names.push(at.label);
    expect(at.row).toBe("Three");
    if (at.label.startsWith("Delete project")) break;
  }
  expect(names[names.length - 1]).toBe("Delete project Three");
  await page.keyboard.press("ArrowLeft");
  expect((await where(page)).label).not.toBe("Delete project Three");
  // Down from a cell goes to the next row's first stop.
  await page.keyboard.press("ArrowDown");
  const down = await where(page);
  expect(down.row).not.toBe("Three");
  expect(await page.evaluate(() => document.activeElement?.classList.contains("outline-open"))).toBe(true);
});

test("a folder row: Right opens a closed folder, Left closes an open one", async ({ page }) => {
  await seed(page, TITLES, true);
  const chevron = page.locator(".folder-row .folder-chevron");
  await chevron.focus();
  const expanded = () => chevron.getAttribute("aria-expanded");
  const before = await expanded();
  await page.keyboard.press(before === "true" ? "ArrowLeft" : "ArrowRight");
  await expect(chevron).toHaveAttribute("aria-expanded", before === "true" ? "false" : "true");
  await expect(chevron).toBeFocused();
  await page.keyboard.press(before === "true" ? "ArrowRight" : "ArrowLeft");
  await expect(chevron).toHaveAttribute("aria-expanded", before ?? "true");
});

test("the keys that must survive: Space peeks, Shift+Space picks, Alt+ArrowDown reorders, Shift+F10 menu, Enter opens", async ({ page }) => {
  await seed(page, TITLES);
  await lastHeaderStop(page).focus();
  await page.keyboard.press("Tab");
  const focusedRow = (await where(page)).row!;

  await page.keyboard.press(" ");
  await expect(page.locator(".peek, [data-peek], [role=dialog]").first()).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(rowButton(page, focusedRow)).toBeFocused();

  await page.keyboard.press("Shift+Space");
  await expect(page.locator(".outline-row[data-selected]")).toHaveCount(1);
  await page.keyboard.press("Shift+Space");
  await expect(page.locator(".outline-row[data-selected]")).toHaveCount(0);

  const order = () =>
    page.locator(".project-row .project-name").evaluateAll((els) => els.map((e) => e.textContent!.trim()));
  const before = await order();
  await page.keyboard.press("Alt+ArrowDown");
  await expect.poll(order).not.toEqual(before);
  await expect(rowButton(page, focusedRow)).toBeFocused();

  // The reorder puts focus back on the moved row a frame later (focusLater); a menu opened before that loses the focus.
  await page.waitForTimeout(400);
  await expect(rowButton(page, focusedRow)).toBeFocused();
  await page.keyboard.press("Shift+F10");
  await expect(page.getByRole("menu")).toBeVisible();
  // The menu holds the focus itself (its rows are marked by aria-activedescendant); Escape only works once it has it.
  await expect(page.locator('[role="menu"]:focus, [role="menu"]:focus-within')).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);

  await rowButton(page, focusedRow).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".library")).toHaveCount(0);
});

test("with pins, the band is its own Tab stop", async ({ page }) => {
  await seed(page, TITLES);
  await page.locator(".project-row").filter({ hasText: "Two" }).locator(".row-label").click({ button: "right" });
  await page.getByRole("menuitem", { name: "Pin to top", exact: true }).click();
  await expect(page.locator(".outline-band")).toHaveCount(1);
  expect(await stopsInBody(page, ".outline-band")).toBe(1);
  expect(await stopsInBody(page, ".outline-body:not(.outline-band)")).toBe(1);
  await lastHeaderStop(page).focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".outline-band")))).toBe(true);
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".outline-body:not(.outline-band)")))).toBe(true);
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement?.closest(".outline-body")))).toBe(false);
});

test("with two rows picked, ArrowDown moves the ring only; Delete names the focused row", async ({ page }, testInfo) => {
  await seed(page, TITLES);
  await lastHeaderStop(page).focus();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Shift+Space");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Shift+Space");
  const picked = async () =>
    page.locator(".outline-row[data-selected] .project-name").evaluateAll((els) => els.map((e) => e.textContent!.trim()));
  const pickedBefore = await picked();
  expect(pickedBefore).toHaveLength(2);
  await page.keyboard.press("ArrowDown");
  const ring = await where(page);
  expect(await picked()).toEqual(pickedBefore);
  expect(pickedBefore).not.toContain(ring.row);
  for (let i = 0; i < 8; i++) {
    await page.keyboard.press("ArrowRight");
    if ((await where(page)).label.startsWith("Delete project")) break;
  }
  expect((await where(page)).label).toBe(`Delete project ${ring.row}`);
  await page.screenshot({ path: testInfo.outputPath("delete-focused.png") });
});

// Pictures for the reviewer: which row has the ring, and which project would Delete name?
test("pictures: a focused project row, its Delete button focused, a focused folder row", async ({ page }, testInfo) => {
  await seed(page, TITLES, true);
  const sizes = [[2560, 1415], [1240, 840], [862, 682], [850, 600]] as const;
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      const tag = `${width}x${height}-${scheme}`;
      await rowButton(page, "Three").focus();
      await page.keyboard.press("ArrowDown");
      await page.screenshot({ path: testInfo.outputPath(`${tag}-row.png`) });
      for (let i = 0; i < 8; i++) {
        await page.keyboard.press("ArrowRight");
        if ((await where(page)).label.startsWith("Delete project")) break;
      }
      expect((await where(page)).label).toMatch(/^Delete project /);
      await page.screenshot({ path: testInfo.outputPath(`${tag}-delete.png`) });
      await page.locator(".folder-row .folder-chevron").focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowUp");
      await page.screenshot({ path: testInfo.outputPath(`${tag}-folder.png`) });
    }
  }
});
