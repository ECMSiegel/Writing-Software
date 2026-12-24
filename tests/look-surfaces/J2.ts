// J2: the two columns of Settings. Where the window has room for one only, the same checks hold in that one.
import { openSettings } from "../helpers/settings";
import { openProjectWithEntry } from "../layout-helpers";
import type { LookSurface } from "./types";

const GROUP = ".settings-panel .columns-2 > .settings-section";

const surfaces: LookSurface[] = [
  {
    name: "settings-columns",
    async open(page) {
      await openProjectWithEntry(page, "Look");
      await openSettings(page, "Writing");
      // Marks the groups by column, and each column's first group. With one column, the last group stands for the second.
      await page.locator(GROUP).first().evaluate((first) => {
        const groups = [...first.parentElement!.children] as HTMLElement[];
        const left = groups[0]!.getBoundingClientRect().left;
        const second = groups.filter((g) => g.getBoundingClientRect().left > left + 1);
        const other = second.length ? second : [groups.at(-1)!];
        for (const g of groups) g.dataset.lookColumn = other.includes(g) ? "second" : "first";
        groups[0]!.dataset.lookTop = "";
        if (second.length) second[0]!.dataset.lookTop = "";
      });
    },
    checks: [
      // The two columns' first names stand on one line.
      { kind: "edge", side: "top", of: "box", items: [`${GROUP}[data-look-top] .fold-row`] },
      // Each column: its group names and its setting names share one left edge.
      { kind: "edge", side: "left", of: "ink", items: [`${GROUP}[data-look-column="first"] .fold-title`, `${GROUP}[data-look-column="first"] .settings-field > .settings-label:not([aria-hidden])`] },
      { kind: "edge", side: "left", of: "ink", items: [`${GROUP}[data-look-column="second"] .fold-title`, `${GROUP}[data-look-column="second"] .settings-field > .settings-label:not([aria-hidden])`] },
      { kind: "rows", height: "control", items: [`${GROUP} .settings-field > .dropdown .dropdown-button`] },
      { kind: "apart", items: [`${GROUP}`] },
      { kind: "apart", items: [`${GROUP} .settings-field > .dropdown`, `${GROUP} .settings-field .settings-reach`] },
      // Every dropdown and its "This project" mark is whole.
      { kind: "inside", items: [`${GROUP} .settings-field > .dropdown .dropdown-button`, `${GROUP} .settings-field .settings-reach`] },
    ],
  },
];

export default surfaces;
