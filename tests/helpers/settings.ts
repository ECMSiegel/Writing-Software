import { expect, type Locator, type Page } from "@playwright/test";

/**
 * WS-17: when the workspace fit has tucked the sidebar (WS-1), shows it as an overlay so a control inside it
 * can be clicked. "Tucked" is read from the class, not from visibility: an overlay sliding out still reads as
 * visible. Does nothing where there is no sidebar (the Projects page) or where it is docked or already shown.
 * The overlay hides again when the mouse leaves it with focus outside it: call this before each sidebar step.
 */
export async function showTuckedSidebar(page: Page) {
  // Let a resize or a just-opened project reach the fit (ResizeObserver, then React) before the check.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  if ((await page.locator(".sidebar-shell.is-overlay:not(.is-revealed)").count()) === 0) return;
  await page.getByRole("button", { name: "Show sidebar" }).click();
  await expect(page.locator(".sidebar-shell.is-revealed .sidebar")).toBeVisible();
}

// WS-17: below about 996 px the workspace fit tucks the sidebar (WS-1), which gives the bar the whole window, and a
// window resize tucks it again. "Toggle sidebar" brings it back docked for the session (W3), so the bar is as narrow
// as these widths had it.
export async function dockTuckedSidebar(page: Page) {
  await expect(page.locator(".sidebar-shell.is-overlay:not(.is-revealed)")).toHaveCount(1);
  await page.getByRole("button", { name: "Toggle sidebar", exact: true }).click();
  await expect(page.locator(".sidebar-shell.is-pinned")).toHaveCount(1);
}

/** Shortcuts' groups start closed: open every one so any row can be reached. */
export async function openAllGroups(section: Locator) {
  const closed = section.locator('button[aria-expanded="false"]');
  while ((await closed.count()) > 0) await closed.first().click();
}

/** Lays `patch` over the stored settings before every page load. */
export const seedSettings = (page: Page, patch: Record<string, unknown>) =>
  page.addInitScript((patch) => {
    localStorage.setItem("folio.workspace.settings", JSON.stringify({ ...JSON.parse(localStorage.getItem("folio.workspace.settings") ?? "{}"), ...patch }));
  }, patch);

/** Settings is one dialog, over the Projects page and over a project. Opens it from the visible Settings button. */
export async function openSettings(page: Page, tab?: string) {
  await showTuckedSidebar(page);
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("tablist", { name: "Settings tabs" })).toBeVisible();
  if (tab) await dialog.getByRole("tab", { name: tab, exact: true }).click();
  return dialog;
}

/** Closes it with the X and waits until it is gone. */
export async function closeSettings(page: Page) {
  const dialog = page.getByRole("dialog", { name: "Settings" });
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  await expect(dialog).toHaveCount(0);
}

/** Opens one group of one tab (opening Settings first if it is shut), unfolds it if it is folded, and returns it. */
export async function openSettingsGroup(page: Page, tab: string, group: string): Promise<Locator> {
  let dialog = page.getByRole("dialog", { name: "Settings" });
  if (await dialog.isVisible()) await dialog.getByRole("tab", { name: tab, exact: true }).click();
  else dialog = await openSettings(page, tab);
  const heading = page.getByRole("heading", { name: group, exact: true });
  const section = dialog.locator(".settings-section").filter({ has: heading });
  await expect(section).toBeVisible();
  const fold = section.getByRole("heading", { name: group, exact: true }).getByRole("button");
  if ((await fold.count()) && (await fold.getAttribute("aria-expanded")) === "false") await fold.click();
  return section;
}

/** J10: opens the list behind a Settings row's "Choose..." button (with Settings already on its tab). */
export async function openList(page: Page, setting: "toolbar.order" | "footer.items") {
  const button = page.locator(`[data-setting="${setting}"] button[aria-expanded]`);
  await button.click();
  await expect(button).toHaveAttribute("aria-expanded", "true");
  // It grows in from the button; a pointer aimed before it has finished lands on what is under it.
  await page.locator(`[data-setting="${setting}"] .popover`).evaluate((list) => Promise.all(list.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => {}))));
}

/** Switches on the sidebar's Contents row, which a new project has off (it shows while the text has a heading). */
export async function showContentsRow(page: Page) {
  const dialog = await openSettings(page, "Appearance");
  await dialog.getByRole("checkbox", { name: "Show Contents" }).check();
  await closeSettings(page);
}
