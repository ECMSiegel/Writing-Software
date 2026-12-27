import { expect, test, type Page } from "@playwright/test";
import { chooseColumnMenuItem, props, ROOT, seedWith } from "./helpers/columns";

const LIBRARY = "folio.preview.library";

async function seed(page: Page) {
  await seedWith(page, {
    library: { properties: props, values: { [ROOT]: { status: "Draft", due: "2026-12-24" } } },
    prefs: { columns: ["edited", "prop:status", "prop:due"] },
  });
  await expect(page.locator(".project-row")).toHaveCount(3);
}

async function stored(page: Page) {
  return page.evaluate(
    (key) => JSON.parse(localStorage.getItem(key)!),
    LIBRARY,
  );
}

// NOTE13: the Enter that accepts a suggested word of an input method does not leave a column's box.
test("an input method's Enter leaves a column's box in the typing", async ({ page }) => {
  await seed(page);
  await page.evaluate((key) => {
    const lib = JSON.parse(localStorage.getItem(key)!);
    lib.properties.push({ id: "note", name: "Note", kind: "text" });
    localStorage.setItem(key, JSON.stringify(lib));
    localStorage.setItem("folio.workspace.library", JSON.stringify({ columns: ["edited", "prop:note"] }));
  }, LIBRARY);
  await page.reload();
  const first = page.locator('.project-row .outline-cell[data-prop="note"] input').first();
  await first.click();
  await first.fill("Half typed");
  await first.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await first.dispatchEvent("keydown", { key: "Enter", keyCode: 229 });
  await expect(first).toBeFocused();
  await first.press("Enter");
  await expect(first).not.toBeFocused();
});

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
  // The warning is still drawn once the box is left (BUG060, BUG061): a colour for a border of no width draws nothing.
  await expect(due).not.toBeFocused();
  const redMark = () =>
    due.evaluate((el) => {
      const probe = document.createElement("i");
      probe.style.color = "var(--danger)";
      el.parentElement!.append(probe);
      const danger = getComputedStyle(probe).color;
      probe.remove();
      const style = getComputedStyle(el);
      const border = style.borderBottomStyle !== "none" && parseFloat(style.borderBottomWidth) > 0;
      return (border && style.borderBottomColor === danger) || style.boxShadow.includes(danger);
    });
  await expect.poll(redMark).toBe(true);
  // The Enter that ends a word typed with an input method stays in the box (BUG059).
  await due.focus();
  await due.dispatchEvent("keydown", { key: "Enter", isComposing: true });
  await expect(due).toBeFocused();
});

test("date, choice, and Add-column controls are styled and keyboard-operable", async ({
  page,
}) => {
  await seed(page);
  const date = page.getByRole("textbox", { name: "Due for Root draft" });
  const choice = page.getByRole("button", { name: "Status for Root draft" });
  await date.focus();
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
  await page.keyboard.press("Escape");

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
  await dialog
    .getByRole("textbox", { name: "Column choices" })
    .fill("Draft\nFinal");
});

test("FP35: a custom column's value starts where its header text starts, with no line under the cell", async ({
  page,
}) => {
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
});
