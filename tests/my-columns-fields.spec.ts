import { expect, test, type Page } from "@playwright/test";
import { mkdirSync } from "node:fs";

const ROOT = "dddd0001-0000-4000-8000-000000000001";
const FIRST = "dddd0002-0000-4000-8000-000000000002";
const DEEP = "dddd0003-0000-4000-8000-000000000003";
const LIBRARY = "folio.preview.library";
const SHOTS = "my14b-shots";
const projects = [
  {
    id: ROOT,
    title: "Root draft",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-03-01T00:00:00.000Z",
  },
  {
    id: FIRST,
    title: "Essay",
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-03-02T00:00:00.000Z",
  },
  {
    id: DEEP,
    title: "Deep draft",
    createdAt: "2026-01-03T00:00:00.000Z",
    updatedAt: "2026-03-03T00:00:00.000Z",
  },
];

async function seed(page: Page) {
  await page.setViewportSize({ width: 1280, height: 850 });
  await page.goto("/");
  await page.evaluate(
    ([items, key, root, first, deep]) => {
      for (const project of items as typeof projects)
        localStorage.setItem(
          `folio.preview.project.${project.id}`,
          JSON.stringify({ ...project, revision: 1, order: [], entries: [] }),
        );
      localStorage.setItem(
        key as string,
        JSON.stringify({
          version: 1,
          folders: [
            { id: "essays", name: "Essays", parent: null },
            { id: "drafts", name: "Drafts", parent: "essays" },
          ],
          placement: {
            [first as string]: "essays",
            [deep as string]: "drafts",
          },
          order: {},
          properties: [
            {
              id: "status",
              name: "Status",
              kind: "choice",
              options: ["Draft", "Done"],
            },
            { id: "due", name: "Due", kind: "date" },
          ],
          values: { [root as string]: { status: "Draft", due: "2026-12-24" } },
        }),
      );
      localStorage.setItem(
        "folio.workspace.library",
        JSON.stringify({ columns: ["edited", "prop:status", "prop:due"] }),
      );
    },
    [projects, LIBRARY, ROOT, FIRST, DEEP] as const,
  );
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(3);
}

async function stored(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    LIBRARY,
  );
}

async function chooseColumnMenuItem(page: Page, label: string) {
  const menu = page.getByRole("menu", { name: "Columns" });
  const rows = await menu
    .locator('[role="menuitem"], [role="menuitemcheckbox"]')
    .allTextContents();
  const index = rows.findIndex((text) => text.trim() === label);
  if (index < 0)
    throw new Error(
      `Column menu item not found: ${label}; found: ${rows.join(" | ")}`,
    );
  await menu.press("Home");
  for (let i = 0; i < index; i++) await menu.press("ArrowDown");
  await menu.press("Enter");
}

test("date and choice cells use accessible app controls and keep their stored values", async ({
  page,
}) => {
  await seed(page);
  const status = page.getByRole("button", { name: "Status for Root draft" });
  await status.focus();
  await status.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(status).toContainText("Done");

  const due = page.getByRole("textbox", { name: "Due for Root draft" });
  await expect(due).toHaveAttribute("placeholder", "YYYY-MM-DD");
  await due.fill("2026-12-31");
  await due.press("Enter");
  await expect
    .poll(async () => (await stored(page)).values[ROOT].due)
    .toBe("2026-12-31");
  await due.fill("2026-02-30");
  await due.press("Enter");
  await expect(due).toHaveAttribute("aria-invalid", "true");
  expect((await stored(page)).values[ROOT].due).toBe("2026-12-31");
});

test("date, choice, and Add-column controls are styled and keyboard-operable", async ({
  page,
}, testInfo) => {
  await seed(page);
  mkdirSync(testInfo.outputPath(SHOTS), { recursive: true });
  const date = page.getByRole("textbox", { name: "Due for Root draft" });
  const choice = page.getByRole("button", { name: "Status for Root draft" });
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await date.focus();
    await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/date-row-${scheme}.png`) });
    await choice.focus();
    await choice.press("Enter");
    await expect(
      page.getByRole("listbox", { name: "Status for Root draft" }),
    ).toBeVisible();
    expect(
      await choice.evaluate(
        (button) => getComputedStyle(button.closest(".outline-cell")!).overflow,
      ),
    ).toBe("visible");
    await page.waitForTimeout(250);
    await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/choice-row-${scheme}.png`) });
    await page.keyboard.press("Escape");
  }

  await seed(page);
  await page
    .locator(".outline-heading.col-name")
    .getByRole("button", { name: "Name", exact: true })
    .click({ button: "right" });
  await chooseColumnMenuItem(page, "Add column…");
  const dialog = page.getByRole("dialog", { name: "Add column" });
  await dialog.getByRole("textbox", { name: "Column name" }).fill("Format");
  const type = dialog.getByRole("button", { name: "Column type" });
  await type.focus();
  await type.press("Enter");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(
    dialog.getByRole("textbox", { name: "Column choices" }),
  ).toBeVisible();
  await expect(page.getByRole("listbox", { name: "Column type" })).toBeHidden();
  await page.waitForTimeout(250);
  await dialog
    .getByRole("textbox", { name: "Column choices" })
    .fill("Draft\nFinal");
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await page.screenshot({ path: testInfo.outputPath(`${SHOTS}/add-column-${scheme}.png`) });
  }
});

test("FP35: a custom column's value starts where its header text starts, with no line under the cell", async ({
  page,
}, testInfo) => {
  await seed(page);
  await page.evaluate((key) => {
    const lib = JSON.parse(localStorage.getItem(key)!);
    lib.properties.push(
      { id: "note", name: "Note", kind: "text" },
      { id: "kw", name: "Keywords", kind: "tags" },
    );
    localStorage.setItem(key, JSON.stringify(lib));
    localStorage.setItem(
      "folio.workspace.library",
      JSON.stringify({ columns: ["edited", "prop:note", "prop:kw", "prop:status", "prop:due"] }),
    );
  }, LIBRARY);
  await page.reload();
  await expect(page.locator(".project-row")).toHaveCount(3);

  for (const id of ["note", "kw", "status", "due"]) {
    const headX = await page
      .locator(`.outline-heading[data-prop="${id}"] .outline-sort-label`)
      .evaluate((el) => el.getBoundingClientRect().left);
    const cells = page.locator(`.project-row .outline-cell[data-prop="${id}"]`);
    expect(await cells.count()).toBe(3);
    for (let i = 0; i < 3; i++) {
      const x = await cells.nth(i).evaluate((cell) => {
        const el = cell.querySelector<HTMLElement>("input, .dropdown-value")!;
        const r = el.getBoundingClientRect();
        if (el.tagName !== "INPUT") return r.left;
        const s = getComputedStyle(el);
        return r.left + parseFloat(s.borderLeftWidth) + parseFloat(s.paddingLeft);
      });
      expect(Math.abs(x - headX), `${id} row ${i}: value x ${x}, header x ${headX}`).toBeLessThanOrEqual(1);
    }
    const borders = await cells
      .locator("input, .dropdown-button")
      .evaluateAll((els) => els.map((el) => getComputedStyle(el).borderBottomWidth));
    for (const b of borders) expect(b, `${id} cell border-bottom`).toBe("0px");
  }
  // FP35 repair: a choice cell's chevron follows its value at the button's own gap, not at the
  // column's far end where it reads as part of the next column.
  const choices = page.locator('.project-row .outline-cell[data-prop="status"] .dropdown-button');
  for (let i = 0; i < 3; i++) {
    const { gapPx, valueRight, chevronLeft } = await choices.nth(i).evaluate((button) => ({
      gapPx: parseFloat(getComputedStyle(button).columnGap),
      valueRight: button.querySelector(".dropdown-value")!.getBoundingClientRect().right,
      chevronLeft: button.querySelector("svg")!.getBoundingClientRect().left,
    }));
    expect(
      Math.abs(chevronLeft - valueRight - gapPx),
      `status row ${i}: chevron x ${chevronLeft}, value end ${valueRight}, gap ${gapPx}`,
    ).toBeLessThanOrEqual(1);
  }
  // The row's own line still spans the row.
  const row = page.locator(".project-row").first();
  expect(await row.evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("1px");
  for (const width of [900, 1280, 1600]) {
    await page.setViewportSize({ width, height: 850 });
    for (const scheme of ["light", "dark"] as const) {
      await page.emulateMedia({ colorScheme: scheme });
      await page.screenshot({ path: testInfo.outputPath(`fp35-columns-${width}-${scheme}.png`) });
    }
  }
});
