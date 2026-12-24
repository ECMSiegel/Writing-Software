import type { PaletteCommand } from "../components/CommandPalette";
import type { Project } from "../model";
import { allActions, hintFor, runAction } from "../actions/registry";
import type { PaletteOrigin } from "../actions/core";
import type { AppContext } from "../actions/context";
import { bottomRows, builtInBottomRows } from "../organization/groups";
import { rank, readRecentActions, rememberAction } from "./paletteRecents";
import { wordsFor } from "../search/words";

type Input = {
  project: Project | null;
  actionCtx: AppContext;
  appCtx: () => AppContext;
  selectEntry: (id: string) => void;
};

export function buildPaletteCommands({ project, actionCtx, appCtx, selectEntry }: Input): PaletteCommand[] {
  const recent = readRecentActions();
  const goActionForRow: Record<string, string> = Object.fromEntries(
    builtInBottomRows.map((row) => [row, row === "settings" ? "openSettings" : "go:" + row]),
  );
  const bottomRowOrder = project ? bottomRows(project) : builtInBottomRows;
  const bottomActionIds = bottomRowOrder.flatMap((row) => goActionForRow[row] ?? []).map((id) => "action:" + id);
  // Applied before the recents sort (which is stable), so a recent destination still lifts to the top.
  const orderBottomRows = <T extends { id: string }>(list: T[]): T[] => {
    const slots = list.flatMap((c, i) => (bottomActionIds.includes(c.id) ? [i] : []));
    const ordered = bottomActionIds.flatMap((id) => list.filter((c) => c.id === id));
    const out = [...list];
    slots.forEach((slot, i) => { out[slot] = ordered[i]; });
    return out;
  };
  return [
    ...orderBottomRows(allActions()
      .filter((a) => a.id !== "commandPalette" && (!a.enabled || a.enabled(actionCtx)))
      .map((a) => ({
        id: "action:" + a.id,
        label: a.menuLabel ?? a.label,
        group: a.group,
        hint: hintFor(a.id),
        // The name as listed and as the menus word it both find it ("Duplicate project" is listed as "Duplicate...").
        words: [a.label, ...(a.words ?? []), ...wordsFor(a.id)],
        run: (origin: PaletteOrigin) => { rememberAction(a.id); runAction(a.id, appCtx(), undefined, origin); },
      })))
      .sort((x, y) => rank(recent, x.id) - rank(recent, y.id)),
    ...(!project ? [] : [
    ...project.order.flatMap((id) => {
      const e = project.entries.find((x) => x.id === id);
      return e ? [{ id: "entry:" + e.id, label: "Go to " + e.title, group: "Sections", run: () => selectEntry(e.id) }] : [];
    }),
    ...project.entries.filter((e) => e.kind === "fragment").map((e) => ({
      id: "entry:" + e.id, label: "Go to " + e.title, group: "Fragments", run: () => selectEntry(e.id),
    })),
    ]),
  ];
}
