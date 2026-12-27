import type { Project } from "../model";
import type { Passage } from "./timeline";

// The history itself is in timeline.ts, what a step changed in patch.ts, and the typing in the editors in
// editorMarks.ts.

// The options of `mutate`. `undo: true` makes the change a step of undo, under `label`. A `discrete` step (each Move
// to Fragments) never folds with another; others fold only when their `group` values are equal too. `restore` is for an
// undo or a redo: the change is taken as it is (no comment remapping). `from` is the project the step starts from, by
// default the project at the call. `keepEditors`: open editors take the new text in place where they can (MarkPort).
// `place`: the passage the change took out; undo selects it again.
export type ChangeOptions = { label?: string; undo?: boolean; restore?: boolean; discrete?: boolean; group?: string; from?: Project; keepEditors?: boolean; place?: Passage };
