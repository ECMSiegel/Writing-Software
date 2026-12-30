import { expect, test, type Locator, type Page } from "@playwright/test";
import { defaultDocumentSettings } from "../src/research/types";
import { create } from "./pages-helpers";
import { openList, openSettings } from "./helpers/settings";
import { tabKey } from "./helpers/tab";

// A press in Settings that takes its own control away, or switches it off, must not drop the keyboard out of the
// dialog: the next Tab would walk the page behind it (0.8.0 final review, area 3, finding 9).

/** Where the keyboard is once the page has drawn twice: a browser drops it from a switched-off button only then. */
const inDialog = (page: Page) => page.evaluate(() => new Promise<boolean>((done) => requestAnimationFrame(() =>
  requestAnimationFrame(() => setTimeout(() => done(!!document.activeElement?.closest('[role="dialog"]')))))));
/** In the dialog, on a control that is seen, and never on a red one. */
const onSafeControl = (page: Page) => page.evaluate(() => {
  const at = document.activeElement as HTMLElement | null;
  return !!at?.matches("button, input, [tabindex='0']") && !!at.closest('[role="dialog"]') && at.getClientRects().length > 0 && !at.matches(":disabled, .text-danger, .destructive");
});
async function kept(page: Page, how: "keyboard" | "mouse") {
  expect(await inDialog(page)).toBe(true);
  // A press with the mouse gives a button no focus in WebKit: there the dialog itself holds the keyboard.
  if (how === "keyboard") expect(await onSafeControl(page)).toBe(true);
}
/** By keyboard: the control is focused and Enter is pressed, as after Tab. */
async function press(page: Page, control: Locator, how: "keyboard" | "mouse") {
  if (how === "mouse") return control.click();
  await control.focus();
  await page.keyboard.press("Enter");
}

for (const how of ["keyboard", "mouse"] as const) {
  if (how === "keyboard") test(`the "Keyboard shortcuts" search result keeps the keyboard in Settings (${how})`, async ({ page }) => {
    await create(page, "Keeps keyboard");
    const dialog = await openSettings(page);
    await dialog.getByRole("searchbox", { name: "Search settings" }).fill("keyboard");
    const results = dialog.getByRole("region", { name: "Search results" });
    await press(page, results.getByRole("button", { name: "Keyboard shortcuts", exact: true }), how);
    await expect(dialog.getByRole("tab", { name: "Shortcuts", exact: true })).toHaveAttribute("aria-selected", "true");
    expect(await inDialog(page)).toBe(true);
    // The chosen tab holds the keyboard, so one Tab reaches the tab's first field.
    await expect(dialog.getByRole("tab", { name: "Shortcuts", exact: true })).toBeFocused();
    await page.keyboard.press(tabKey(page));
    await expect(dialog.getByRole("searchbox", { name: "Filter shortcuts" })).toBeFocused();
  });

  test(`a search result that leads to another tab keeps the keyboard in Settings (${how})`, async ({ page }) => {
    await create(page, "Keeps keyboard");
    const dialog = await openSettings(page, "Shortcuts");
    await dialog.getByRole("searchbox", { name: "Search settings" }).fill("typeface");
    const results = dialog.getByRole("region", { name: "Search results" });
    await press(page, results.getByRole("button", { name: "Interface font", exact: true }), how);
    await expect(dialog.getByRole("tab", { name: "Appearance", exact: true })).toHaveAttribute("aria-selected", "true");
    expect(await inDialog(page)).toBe(true);
  });

  test(`a shortcut's Reset, and Reset all, keep the keyboard in Settings (${how})`, async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem("folio.workspace.shortcuts", JSON.stringify({
        focusMode: { key: "g", meta: true, shift: true }, snapshot: { key: "j", meta: true, shift: true },
      }));
    });
    await create(page, "Keeps keyboard");
    const dialog = await openSettings(page, "Shortcuts");
    await dialog.getByRole("searchbox", { name: "Filter shortcuts" }).fill("focus mode");
    const row = dialog.locator('li[data-shortcut="focusMode"]');
    const reset = row.getByRole("button", { name: "Reset", exact: true });
    await press(page, reset, how);
    await expect(reset).toBeDisabled();
    expect(await inDialog(page)).toBe(true);
    const all = dialog.getByRole("button", { name: "Reset all", exact: true });
    await press(page, all, how);
    await expect(all).toBeDisabled();
    expect(await inDialog(page)).toBe(true);
  });
}

// Every other button of Settings that switches off or goes away under its own press (round 2, area 3, fault 3).
const seedOwn = (page: Page) => page.addInitScript((settings) => {
  const template = { id: "a", name: "Alpha", description: "", custom: true, settings, sections: [{ title: "One", content: { type: "doc", content: [{ type: "paragraph" }] } }] };
  if (!localStorage.getItem("personal-word.templates")) localStorage.setItem("personal-word.templates", JSON.stringify([template]));
  if (!localStorage.getItem("folio.workspace.looks")) localStorage.setItem("folio.workspace.looks", JSON.stringify([{ id: "mine", name: "Mine", base: "auto", tokens: { "--paper": "#fffaf0" } }]));
}, defaultDocumentSettings);

for (const how of ["keyboard", "mouse"] as const) {
  test(`a sidebar row's Reset and a goal's Reset keep the keyboard (${how})`, async ({ page }) => {
    await create(page, "Keeps keyboard");
    const dialog = await openSettings(page, "Appearance");
    const row = dialog.locator(".settings-row", { has: page.getByRole("checkbox", { name: "Show Fragments" }) });
    await row.getByRole("checkbox").click();
    const reset = row.getByRole("button", { name: "Reset", exact: true });
    await press(page, reset, how);
    await expect(reset).toBeDisabled();
    await kept(page, how);
    if (how === "keyboard") await expect(row.getByRole("checkbox")).toBeFocused();

    await dialog.getByRole("tab", { name: "Goals", exact: true }).click();
    await dialog.getByRole("spinbutton", { name: "Total word goal" }).fill("500");
    await dialog.getByRole("spinbutton", { name: "Total word goal" }).press("Enter");
    const goalReset = dialog.locator(".settings-field", { hasText: "Total word goal" }).getByRole("button", { name: "Reset", exact: true });
    await press(page, goalReset, how);
    await expect(goalReset).toBeDisabled();
    await kept(page, how);
    if (how === "keyboard") await expect(dialog.getByRole("spinbutton", { name: "Total word goal" })).toBeFocused();
  });

  test(`Back to standard, a template's Delete and "Delete this look" keep the keyboard (${how})`, async ({ page }) => {
    await seedOwn(page);
    await create(page, "Keeps keyboard");
    const dialog = await openSettings(page, "General");
    await dialog.getByRole("button", { name: "Start them like this project", exact: true }).click();
    const clear = dialog.getByRole("button", { name: "Back to standard", exact: true });
    await press(page, clear, how);
    await expect(clear).toBeDisabled();
    await kept(page, how);

    await dialog.getByRole("button", { name: "My templates", exact: true }).click();
    await page.getByRole("option", { name: "Alpha", exact: true }).click();
    const remove = dialog.getByRole("button", { name: "Delete template", exact: true });
    await press(page, remove, how);
    await expect(remove).toHaveCount(0);
    await kept(page, how);

    await dialog.getByRole("tab", { name: "Appearance", exact: true }).click();
    await dialog.getByRole("button", { name: /^Look\b/ }).first().click();
    await page.getByRole("option", { name: "Mine", exact: true }).click();
    const look = dialog.getByRole("button", { name: "Delete this look", exact: true });
    await press(page, look, how);
    await expect(look).toHaveCount(0);
    await kept(page, how);
    const undo = dialog.getByRole("button", { name: "Undo", exact: true });
    await press(page, undo, how);
    await expect(undo).toHaveCount(0);
    await kept(page, how);
  });

  test(`Undo after "Reset everything" keeps the keyboard (${how})`, async ({ page }) => {
    await create(page, "Keeps keyboard");
    const dialog = await openSettings(page, "General");
    await dialog.getByRole("button", { name: "Reset everything to defaults", exact: true }).click();
    await page.getByRole("dialog").last().locator(".destructive").click();
    const undo = dialog.getByRole("button", { name: "Undo", exact: true });
    await press(page, undo, how);
    await expect(undo).toHaveCount(0);
    await kept(page, how);
  });
}

test("a press beside Settings with a menu open leaves the keyboard on the dialog, not in its search", async ({ page }) => {
  await create(page, "Keeps keyboard");
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("button", { name: /^Look\b/ }).first().click();
  await expect(page.getByRole("listbox")).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(page.getByRole("listbox")).toHaveCount(0);
  await expect(dialog).toBeFocused();
});

test("a ticked row of the footer list that is built anew takes the keyboard back in one move", async ({ page }) => {
  await create(page, "Keeps keyboard");
  await openSettings(page, "Writing");
  await openList(page, "footer.items");
  await page.locator("[data-footer-item] input").nth(1).focus();
  await page.evaluate(() => {
    const went: string[] = [];
    Object.assign(window, { went });
    document.addEventListener("focusin", (e) => went.push((e.target as HTMLElement).closest<HTMLElement>("[data-footer-item]")?.dataset.footerItem ?? "elsewhere"));
  });
  const id = await page.locator("[data-footer-item]").nth(1).getAttribute("data-footer-item");
  await page.keyboard.press("Space");
  expect(await inDialog(page)).toBe(true);
  expect(await page.evaluate(() => (window as unknown as { went: string[] }).went)).toEqual([id]);
});

test("Recently deleted: after Delete the keyboard is on no red button", async ({ page }) => {
  for (const title of ["Alpha", "Beta"]) {
    await create(page, title);
    await page.getByRole("button", { name: "Projects", exact: true }).click();
    await page.getByRole("button", { name: `Delete project ${title}` }).click();
  }
  await page.getByRole("button", { name: /Recently deleted \(2\)/ }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  await dialog.getByRole("button", { name: "Delete now", exact: true }).last().click();
  await dialog.getByRole("button", { name: "Delete", exact: true }).focus();
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("alert")).toBeVisible(); // the browser has no Trash; the button is gone all the same
  // The row's own buttons are new ones: the nearest that was there before and is not red is the row above's Restore.
  await expect(dialog.getByRole("button", { name: "Restore", exact: true }).first()).toBeFocused();
});
