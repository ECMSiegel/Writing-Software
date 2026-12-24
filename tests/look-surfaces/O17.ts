// O17: key hints off the Mac are words ("Ctrl+Alt+M"), longer than the Mac's signs. In the three places a row
// shows one (the Paragraph style menu, the command palette and Settings > Shortcuts) every hint stays inside its
// row and nothing is cut. The browser is told it runs on Windows.
import { expect, type Page } from "@playwright/test";
import { openSettings } from "../helpers/settings";
import { create } from "../pages-helpers";
import type { LookSurface } from "./types";

/** Tells the page, before it loads, that it runs on Windows. */
export async function offMac(page: Page) {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "platform", { get: () => "Win32" });
    Object.defineProperty(navigator, "userAgentData", { get: () => ({ platform: "Windows" }) });
  });
}

async function writing(page: Page) {
  await offMac(page);
  await create(page, "Look");
}

/** Every visible `hint` ends inside its `row`, and there is at least one that says Ctrl. */
async function endInRow(page: Page, row: string, hint: string) {
  await expect(page.locator(hint).filter({ hasText: /(Ctrl|Control)\+/ }).first()).toBeVisible();
  const past = await page.locator(row).evaluateAll((rows, selector) => rows.flatMap((element) => {
    const found = element.querySelector(selector);
    if (!found) return [];
    const over = found.getBoundingClientRect().right - element.getBoundingClientRect().right;
    return over > 0.5 || element.scrollWidth > element.clientWidth + 1 ? [`${element.textContent}: ${over.toFixed(1)}`] : [];
  }), hint);
  expect(past).toEqual([]);
}

const surfaces: LookSurface[] = [
  {
    name: "key-hints-paragraph-style",
    async open(page) {
      await writing(page);
      await page.getByRole("button", { name: "Paragraph style" }).click();
      await endInRow(page, ".dropdown-option", ".popover-shortcut");
    },
    checks: [
      { kind: "edge", side: "right", of: "box", items: [".dropdown-option .popover-shortcut"] },
      { kind: "apart", items: [".dropdown-option .row-label", ".dropdown-option .popover-shortcut"] },
      { kind: "inside", items: [".dropdown-option", ".dropdown-option .row-label", ".dropdown-option .popover-shortcut"] },
    ],
  },
  {
    name: "key-hints-palette",
    async open(page) {
      await writing(page);
      await page.getByRole("textbox", { name: "Writing editor" }).click();
      await page.keyboard.press("Control+Shift+p");
      await endInRow(page, ".command-palette-option", ".command-palette-hint");
    },
    checks: [
      { kind: "rows", height: "row", items: [".command-palette-option"] },
      { kind: "edge", side: "right", of: "box", items: [".command-palette-hint"] },
      { kind: "inside", items: [".command-palette-label", ".command-palette-hint"] },
    ],
  },
  {
    // The longest key the recorder takes on one row, and the note about a key some browsers keep on another.
    name: "key-hints-shortcuts",
    async open(page) {
      await writing(page);
      const section = (await openSettings(page, "Shortcuts")).getByRole("region", { name: "Shortcuts" });
      for (const group of ["File", "Edit", "Format"]) await section.getByRole("button", { name: group, exact: true }).click();
      for (const [id, key] of [["bold", "Control+Alt+Shift+Backspace"], ["newSection", "Control+Shift+n"]]) {
        await section.locator(`li[data-shortcut="${id}"]`).getByRole("button", { name: "Change" }).click();
        await page.keyboard.press(key);
      }
      await expect(section.locator(".shortcut-clash")).toContainText("Some browsers keep");
      await endInRow(page, ".shortcuts-settings li[data-shortcut]", ".shortcut-chord");
    },
    checks: [
      { kind: "apart", items: [".shortcuts-settings li[data-shortcut] > span:first-child", ".shortcuts-settings .shortcut-chord"] },
      { kind: "inside", items: [".shortcuts-settings li[data-shortcut] > span:first-child", ".shortcuts-settings .shortcut-chord", ".shortcuts-settings .shortcut-clash"] },
    ],
  },
];

export default surfaces;
