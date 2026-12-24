// K2: the shared tip under a bar icon, a menu trigger and the zoom dropdown, all three on the bar at every width.
import { expect, type Page } from "@playwright/test";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const surface = (name: string, button: string, words: string): LookSurface => ({
  name,
  async open(page: Page) {
    await openProjectWithEntry(page, "Look");
    const target = page.locator(".format-bar").getByRole("button", { name: button, exact: true });
    await target.hover();
    const tip = page.getByRole("tooltip");
    await expect(tip).toHaveText(words);
    const [under, over] = [(await tip.boundingBox())!, (await target.boundingBox())!];
    expect(under.y).toBeGreaterThanOrEqual(over.y + over.height);
  },
  checks: [{ kind: "inside", items: [".overflow-tip"] }],
});

const surfaces: LookSurface[] = [
  surface("Toolbar tip on an icon", "Bold (⌘B)", "Bold (⌘B)"),
  surface("Toolbar tip on a menu", "Insert", "Insert"),
  surface("Toolbar tip on the zoom", "Editor zoom", "Editor zoom"),
];

export default surfaces;
