// A change of the project that belongs to a change in an editor (CONTRACTS K6.9): a footnote's record rides on the
// transaction that puts its marker in. The section's `onEdit` writes both in one change, and one undo takes both back.
import { closeHistory } from "@tiptap/pm/history";
import type { Transaction } from "@tiptap/pm/state";
import { Mapping } from "@tiptap/pm/transform";
import type { Project } from "../model";

/** `label` names the undo step. `at` gives where a position of the rider's own transaction stands in the text that is written. */
export type ProjectRider = { label: string; amend: (p: Project, at: (pos: number) => number) => Project };

const riding = new WeakMap<Transaction, ProjectRider[]>();
const passed = new WeakMap<Transaction, { label: string; apply: (p: Project) => Project }[]>();

/**
 * Lets `rider` go with `tr`, in an undo step of its own. Call it before the editor takes the transaction in: in the
 * command chain that makes it, or in a plugin's `filterTransaction` (`appendTransaction` is too late).
 */
export function rideWith(tr: Transaction, rider: ProjectRider): void {
  closeHistory(tr);
  riding.set(tr, [...(riding.get(tr) ?? []), rider]);
}

/** Hands the riders of `root` to `sent`, the transaction the section writes: `root` itself, or one composed from it. */
export function passRiders(root: Transaction, appended: readonly Transaction[], sent: Transaction): void {
  const riders = riding.get(root);
  if (!riders) return;
  const later = new Mapping(appended.flatMap((t) => t.mapping.maps));
  passed.set(sent, riders.map(({ label, amend }) => ({ label, apply: (p) => amend(p, (pos) => later.map(pos)) })));
}

export const ridersOn = (tr: Transaction): { label: string; apply: (p: Project) => Project }[] => passed.get(tr) ?? [];
