// Split view state: which content each pane shows, which pane has focus and
// how the width is shared. Two or three panes, left to right.
// App's `active` is always activeOf(split) while a split is open.
export type PaneContent =
  | { kind: "entry"; id: string }
  | { kind: "pdf"; sourceId: string };
/** `ratios[i]` is the share of the full width taken by pane i; the last pane takes the rest. */
export type Split = { panes: PaneContent[]; focused: number; ratios: number[] };

export const MAX_PANES = 3;
/** A third pane is refused unless every pane of the new split would be at least this many px wide. */
export const MIN_PANE_WIDTH = 420;

export const splitKey = (projectId: string) =>
  "personal-word.split." + projectId;
export const SPLIT_RATIO_KEY = "personal-word.splitRatio";

const clampRatio = (ratio: number) => Math.min(0.75, Math.max(0.25, ratio));
/** The least share a pane may have: a quarter beside one other pane, a fifth among three. */
const minShare = (count: number) => (count >= 3 ? 0.2 : 0.25);
const EPS = 1e-6;

const same = (a: PaneContent, b: PaneContent) =>
  a.kind === "entry"
    ? b.kind === "entry" && b.id === a.id
    : b.kind === "pdf" && b.sourceId === a.sourceId;

function parseContent(value: unknown): PaneContent | null {
  if (!value || typeof value !== "object") return null;
  const content = value as Record<string, unknown>;
  if (content.kind === "entry" && typeof content.id === "string")
    return { kind: "entry", id: content.id };
  if (content.kind === "pdf" && typeof content.sourceId === "string")
    return { kind: "pdf", sourceId: content.sourceId };
  return null;
}

/** Every pane's share of the width, left to right (sums to 1). */
export function shares(split: Split): number[] {
  const out = split.ratios.slice(0, split.panes.length - 1);
  return [...out, 1 - out.reduce((sum, share) => sum + share, 0)];
}

/** An even split, with the first divider where `first` puts it when there are two panes. */
function defaultRatios(count: number, first: number): number[] {
  return count === 2 ? [clampRatio(first)] : Array.from({ length: count - 1 }, () => 1 / count);
}

function validRatios(value: unknown, count: number): number[] | null {
  if (!Array.isArray(value) || value.length !== count - 1) return null;
  if (!value.every((share) => typeof share === "number" && Number.isFinite(share))) return null;
  const ratios = value as number[];
  const all = [...ratios, 1 - ratios.reduce((sum, share) => sum + share, 0)];
  return all.every((share) => share >= minShare(count) - EPS && share <= 1) ? ratios : null;
}

function readPanes(stored: Record<string, unknown>): { panes: PaneContent[]; focused: number; ratios: unknown } | null {
  if (Array.isArray(stored.panes)) {
    if (stored.panes.length < 2 || stored.panes.length > MAX_PANES) return null;
    const panes = stored.panes.map(parseContent);
    if (panes.some((pane) => !pane)) return null;
    const focused = stored.focused;
    if (typeof focused !== "number" || !Number.isInteger(focused) || focused < 0 || focused >= panes.length)
      return null;
    return { panes: panes as PaneContent[], focused, ratios: stored.ratios };
  }
  // The shape stored before three panes: { left, right, focused: "left" | "right" }.
  const right = parseContent(stored.right);
  if (
    typeof stored.left !== "string" ||
    !right ||
    (stored.focused !== "left" && stored.focused !== "right")
  )
    return null;
  return {
    panes: [{ kind: "entry", id: stored.left }, right],
    focused: stored.focused === "right" ? 1 : 0,
    ratios: undefined,
  };
}

export function readSplit(
  store: Pick<Storage, "getItem">,
  projectId: string,
  entryIds: string[],
  sourceIds: string[],
): Split | null {
  let value: unknown;
  try {
    value = JSON.parse(store.getItem(splitKey(projectId)) ?? "null");
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const read = readPanes(value as Record<string, unknown>);
  if (!read) return null;
  const { panes } = read;
  // An entry may fill only one pane; a pdf only one pane; at least one pane must be an entry.
  if (panes.some((pane, index) => panes.findIndex((other) => same(pane, other)) !== index)) return null;
  if (!panes.some((pane) => pane.kind === "entry")) return null;
  const ratios =
    validRatios(read.ratios, panes.length) ?? defaultRatios(panes.length, readSplitRatio(store));
  const focused = panes[read.focused].kind === "pdf" ? panes.findIndex((pane) => pane.kind === "entry") : read.focused;
  return prune({ panes, focused, ratios }, entryIds, sourceIds);
}

export function writeSplit(
  store: Pick<Storage, "setItem" | "removeItem">,
  projectId: string,
  split: Split | null,
): void {
  try {
    if (split) store.setItem(splitKey(projectId), JSON.stringify(split));
    else store.removeItem(splitKey(projectId));
  } catch {
    // Pane layout is a convenience; losing it never touches writing.
  }
}

export function readSplitRatio(store: Pick<Storage, "getItem">): number {
  let ratio = NaN;
  try {
    ratio = Number(store.getItem(SPLIT_RATIO_KEY) ?? NaN);
  } catch {
    // Fall back to an even split.
  }
  return Number.isFinite(ratio) ? clampRatio(ratio) : 0.5;
}

export function writeSplitRatio(
  store: Pick<Storage, "setItem">,
  ratio: number,
): void {
  try {
    store.setItem(SPLIT_RATIO_KEY, String(clampRatio(ratio)));
  } catch {
    // Width is a convenience preference.
  }
}

/** The panes' shares after adding one pane at the right: the others keep their proportions in two thirds. */
function withExtraPane(split: Split): number[] {
  const count = split.panes.length + 1;
  const kept = shares(split).map((share) => share * ((count - 1) / count));
  return kept.slice(0, count - 1).map((share) => Math.max(share, minShare(count)));
}

/**
 * Whether every pane of the split a new pane would make is at least MIN_PANE_WIDTH wide, given the
 * width of the pane container (the sidebar is not part of it; the dividers take no width).
 */
export function thirdPaneFits(split: Split, containerWidth: number): boolean {
  const out = withExtraPane(split);
  const all = [...out, 1 - out.reduce((sum, share) => sum + share, 0)];
  return all.every((share) => share * containerWidth >= MIN_PANE_WIDTH - EPS);
}

/**
 * Opens `target`. With no split open, beside the active entry. With a split open: a target
 * already shown only takes focus (an entry) or does nothing (a pdf); an entry or a pdf
 * with room for another pane goes in a new pane on the right; otherwise it replaces the
 * pane last used (a pdf replaces a pdf pane, or the last pane that is not focused).
 * `ratio` seeds the divider of a new two-pane split.
 */
export function openBeside(
  split: Split | null,
  active: string,
  target: PaneContent,
  ratio = 0.5,
): Split | null {
  if (!split) {
    if (!active || (target.kind === "entry" && target.id === active)) return null;
    return {
      panes: [{ kind: "entry", id: active }, target],
      focused: target.kind === "entry" ? 1 : 0,
      ratios: [clampRatio(ratio)],
    };
  }
  const shown = split.panes.findIndex((pane) => same(pane, target));
  if (shown >= 0) return target.kind === "entry" ? focusPane(split, shown) : split;
  if (target.kind === "pdf") {
    const pdf = split.panes.findIndex((pane) => pane.kind === "pdf");
    if (pdf >= 0) return { ...split, panes: split.panes.map((pane, index) => (index === pdf ? target : pane)) };
  }
  if (split.panes.length < MAX_PANES) {
    const panes = [...split.panes, target];
    return {
      panes,
      focused: target.kind === "entry" ? panes.length - 1 : split.focused,
      ratios: withExtraPane(split).slice(0, panes.length - 1),
    };
  }
  if (target.kind === "entry") return select(split, target.id);
  const spare = sparePane(split);
  return { ...split, panes: split.panes.map((pane, index) => (index === spare ? target : pane)) };
}

/** The last pane that is not focused: the one a pdf takes when every pane is in use. */
const sparePane = (split: Split) => split.panes.map((_, index) => index).reverse().find((index) => index !== split.focused)!;

/** What `openBeside` would do with `target`, and the pane it lands on: its branches, read without doing them. */
export function besideOutcome(
  split: Split | null,
  active: string,
  target: PaneContent,
): { kind: "adds" | "focuses" | "replaces-pdf" | "replaces-pane"; pane: number } {
  if (!split) {
    const nothing = !active || (target.kind === "entry" && target.id === active);
    return nothing ? { kind: "focuses", pane: 0 } : { kind: "adds", pane: 1 };
  }
  const shown = split.panes.findIndex((pane) => same(pane, target));
  if (shown >= 0) return { kind: "focuses", pane: shown };
  if (target.kind === "pdf") {
    const pdf = split.panes.findIndex((pane) => pane.kind === "pdf");
    if (pdf >= 0) return { kind: "replaces-pdf", pane: pdf };
  }
  if (split.panes.length < MAX_PANES) return { kind: "adds", pane: split.panes.length };
  return { kind: "replaces-pane", pane: target.kind === "entry" ? split.focused : sparePane(split) };
}

/** Whether opening `target` beside would add a pane (the caller refuses that on a narrow window). */
export function wouldAddPane(split: Split | null, target: PaneContent): boolean {
  if (!split) return true;
  if (split.panes.some((pane) => same(pane, target))) return false;
  if (target.kind === "pdf" && split.panes.some((pane) => pane.kind === "pdf")) return false;
  return split.panes.length < MAX_PANES;
}

export function focusPane(split: Split, index: number): Split {
  if (split.focused === index || index < 0 || index >= split.panes.length) return split;
  if (split.panes[index].kind === "pdf") return split;
  return { ...split, focused: index };
}

/** Sidebar navigation inside a split: never puts one entry in two panes. */
export function select(split: Split, id: string): Split {
  const shown = split.panes.findIndex((pane) => pane.kind === "entry" && pane.id === id);
  if (shown >= 0) return focusPane(split, shown);
  return {
    ...split,
    panes: split.panes.map((pane, index) => (index === split.focused ? { kind: "entry", id } : pane)),
  };
}

/** The entry of the focused pane. */
export function activeOf(split: Split): string {
  const pane = split.panes[split.focused];
  return pane?.kind === "entry" ? pane.id : "";
}

/** Moves divider `index` (0 is the first) to `position`, a share of the full width from the left. */
export function setDivider(split: Split, index: number, position: number): Split {
  const count = split.panes.length;
  if (index < 0 || index >= count - 1) return split;
  const edges = shares(split).reduce<number[]>((out, share) => [...out, (out[out.length - 1] ?? 0) + share], []);
  const low = (index === 0 ? 0 : edges[index - 1]) + minShare(count);
  const high = (index === count - 2 ? 1 : edges[index + 1]) - minShare(count);
  edges[index] = Math.min(high, Math.max(low, position));
  const ratios = edges.slice(0, count - 1).map((edge, i) => (i === 0 ? edge : edge - edges[i - 1]));
  return { ...split, ratios: ratios.map((share) => Math.round(share * 1e12) / 1e12) }; // fine enough for Escape to give thirds back
}

/** Whether pane `index` may close: at least one entry pane must stay. */
export function canClose(split: Split, index: number): boolean {
  return split.panes.some((pane, i) => i !== index && pane.kind === "entry");
}

/** Removes pane `index` and gives its width to the pane before it (or after it, for the first). */
function without(split: Split, index: number): Split {
  const own = shares(split);
  const into = index === 0 ? 1 : index - 1;
  own[into] += own[index];
  own.splice(index, 1);
  const panes = split.panes.filter((_, i) => i !== index);
  const focused =
    split.focused > index ? split.focused - 1 : split.focused === index ? Math.max(0, index - 1) : split.focused;
  return { panes, focused, ratios: own.slice(0, panes.length - 1) };
}

/**
 * Closes pane `index`; the others keep their content. One pane left means the split is over:
 * `split` is null and `active` is its entry. Closing the only entry pane does nothing.
 */
export function closePane(split: Split, index: number): { split: Split | null; active: string } {
  if (index < 0 || index >= split.panes.length || !canClose(split, index))
    return { split, active: activeOf(split) };
  let next = without(split, index);
  // Focus never rests on a pdf pane.
  if (next.panes[next.focused].kind === "pdf")
    next = { ...next, focused: next.panes.findIndex((pane) => pane.kind === "entry") };
  if (next.panes.length < 2) return { split: null, active: activeOf(next) };
  return { split: next, active: activeOf(next) };
}

/** Ids a pdf pane can point at: sources that still hold a pdf, and standalone Research PDFs. */
export function pdfHolderIds(
  research: { sources: { id: string; pdf?: unknown }[]; pdfs?: { id: string }[] } | undefined,
): string[] {
  return [
    ...(research?.sources ?? []).filter((s) => s.pdf).map((s) => s.id),
    ...(research?.pdfs ?? []).map((pdf) => pdf.id),
  ];
}

/** Drops every pane whose content is gone; fewer than two panes, or none an entry, closes the split. */
export function prune(
  split: Split | null,
  entryIds: string[],
  sourceIds: string[],
): Split | null {
  if (!split) return null;
  const present = (pane: PaneContent) =>
    pane.kind === "entry" ? entryIds.includes(pane.id) : sourceIds.includes(pane.sourceId);
  let next = split;
  for (let index = split.panes.length - 1; index >= 0; index--) {
    if (present(split.panes[index])) continue;
    if (next.panes.length <= 2) return null;
    // `index` still names the same pane in `next`: only panes after it were removed.
    next = without(next, index);
  }
  if (!next.panes.some((pane) => pane.kind === "entry")) return null;
  if (next.panes[next.focused].kind === "pdf")
    next = { ...next, focused: next.panes.findIndex((pane) => pane.kind === "entry") };
  return next;
}
