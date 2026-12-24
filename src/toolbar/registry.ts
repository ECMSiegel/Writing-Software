// Every toolbar group is declared in its own file under ./groups and collects itself here.
// Nobody edits a central list: add a file to ./groups.
import.meta.glob("./groups/*.tsx", { eager: true });
import {
  toolbarGroups as registeredGroups,
  toolbarOrder as registeredOrder,
  type ToolbarGroupDef,
} from "./core";

export * from "./core";

/** Saved ids that still exist, with each group the saved order lacks inserted right after
 *  its nearest default left neighbour (or first, when nothing precedes it). */
export function mergedGroupIds(order: readonly string[]): string[] {
  const defaults = registeredGroups().map((group) => group.id);
  // K4: an order saved when Comment and Move to Fragments were one group, "right", keeps them where it stood.
  const saved = order.flatMap((id) => (id === "right" ? ["comment", "fragments"] : [id]));
  const result = saved.filter((id, i) => defaults.includes(id) && saved.indexOf(id) === i);
  defaults.forEach((id, index) => {
    if (result.includes(id)) return;
    let at = 0;
    for (let k = index - 1; k >= 0; k--) {
      const found = result.indexOf(defaults[k]);
      if (found >= 0) { at = found + 1; break; }
    }
    result.splice(at, 0, id);
  });
  return result;
}

/** `toolbar.hidden` holds the groups whose box was changed: hidden for an ordinary group, shown for an optional one. */
export const groupShown = (group: ToolbarGroupDef, hidden: readonly string[]) => hidden.includes(group.id) === !!group.optional;

/** Apply saved order and visibility while keeping newly added groups at their declared default place. */
export function toolbarGroups(order?: readonly string[], hidden?: readonly string[]): ToolbarGroupDef[] {
  if (!order || !hidden) return registeredGroups();
  const byId = new Map(registeredGroups().map((group) => [group.id, group]));
  return mergedGroupIds(order)
    .map((id) => byId.get(id)!)
    .filter((group) => groupShown(group, hidden) || group.fixed);
}

export function configuredToolbarOrder(order: readonly string[], hidden: readonly string[]): string[] {
  const groups = toolbarGroups(order, hidden);
  const end = groups.findIndex((group) => group.end);
  const ids = groups.map((group) => group.id);
  ids.splice(end < 0 ? ids.length : end, 0, "more");
  return ids;
}

export function configuredOverflowOrder(order: readonly string[], hidden: readonly string[]): string[] {
  return toolbarGroups(order, hidden)
    .filter((group): group is ToolbarGroupDef & { overflowRank: number } => group.overflowRank !== "always")
    .sort((a, b) => a.overflowRank - b.overflowRank)
    .map((group) => group.id);
}

export function configuredAlwaysVisible(order: readonly string[], hidden: readonly string[]): string[] {
  return toolbarGroups(order, hidden)
    .filter((group) => group.overflowRank === "always")
    .map((group) => group.id);
}

export function defaultToolbarOrder(): string[] {
  return registeredOrder().filter((id) => id !== "more");
}

