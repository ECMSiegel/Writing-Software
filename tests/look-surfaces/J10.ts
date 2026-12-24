// J10: the lists Settings > Writing opens from a "Choose..." button.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const surfaces: LookSurface[] = [
  ["settings-list-popover", "toolbar.order"],
  ["settings-list-popover-footer", "footer.items"],
].map(([name, id]) => {
  const row = `.settings-panel [data-setting="${id}"]`;
  const rows = `${row} .popover [role="listitem"]`;
  return {
    name: name!,
    async open(page) {
      await openProjectWithEntry(page, "Look");
      const dialog = await openSettings(page, "Writing");
      await dialog.locator(`[data-setting="${id}"] button[aria-expanded]`).click();
    },
    checks: [
      { kind: "rows", height: "control", items: [rows] },
      { kind: "edge", side: "left", of: "box", items: [`${rows} input`] },
      // The list's left edge is the control column's, where its button stands.
      { kind: "edge", side: "left", of: "box", items: [`${row} button[aria-expanded]`, `${row} .popover`] },
      { kind: "apart", items: [rows] },
      { kind: "inside", items: [`${rows} input`, `${rows} label`] },
    ],
  };
});

export default surfaces;
