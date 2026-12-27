import type { Project } from "../model";
import { diffProject, type Direction, type Patch } from "./patch";

// One undo history for each project (CONTRACTS K6), in memory until its tab closes or the app quits. `done` and
// `undone` are ordered, newest last.

/** Where a Move to Fragments took its words from: undo selects them again. `caret`: where the cut left it, for redo. */
export type Passage = { entryId: string; from: number; to: number; caret: number };

/** One project change a person made. */
export type Step = {
  kind: "step";
  id: number;
  label: string;
  at: number;
  patch: Patch;
  /** The project's revision right after the step was made, undone or redone. */
  afterRevision: number;
  group?: string;
  place?: Passage;
  /** The editor changes that belong to the step. */
  events?: { sectionId: string; editorId: string }[];
  /** The writer has been told why it cannot be done: the next press passes over it. */
  told?: boolean;
};
/** "This section has one more typing step in this editor." `turn`: the synchronous turn it was made in; `revision`: the
 *  project's, before the change was written. `patch`: once it was undone, what it changed in the project. */
export type Mark = { kind: "mark"; id: number; sectionId: string; editorId: string; at: number; turn: number; revision: number; patch?: Patch };
export type Item = Step | Mark;

/** The live editors. Without it there are no marks and no events, and open editors remount. */
export type MarkPort = {
  onScreen(editorId: string): boolean;
  canStep(editorId: string, dir: Direction): boolean;
  /** `inStep`: for an event that belongs to a step. */
  undo(editorId: string, inStep?: boolean): boolean;
  redo(editorId: string, inStep?: boolean): boolean;
  /** Puts the text these entries have in `project` in their open editors; answers with the ones it could not update. */
  syncContent(entryIds: string[], project: Project): string[];
};

type Timeline = {
  done: Item[];
  undone: Item[];
  /** The revision this session last produced for the project. */
  knownRevision: number;
};

const LIMIT = 100;
const FOLD_MS = 1000;
const timelines = new Map<string, Timeline>();
let openId: string | null = null;
let port: MarkPort | null = null;
let lastId = 0;
/** What the newest step can still fold from: the project before its first change. Let go as soon as it cannot. */
let base: { id: number; before: Project } | null = null;

type StepEvent = { kind: "push" | Direction; projectId: string; stepId: number };
const stepListeners = new Set<(e: StepEvent) => void>();
const dropListeners = new Set<(projectId: string) => void>();
function listen<T>(listeners: Set<T>, listener: T): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}
export const onStepApplied = (listener: (e: StepEvent) => void): (() => void) => listen(stepListeners, listener);
export const onTimelineDropped = (listener: (projectId: string) => void): (() => void) => listen(dropListeners, listener);
const tell = (e: StepEvent) => stepListeners.forEach((listener) => listener(e));

export const setMarkPort = (next: MarkPort | null): void => void (port = next);
export const markPort = (): MarkPort | null => port;

export function timelineOf(projectId: string): Timeline {
  let t = timelines.get(projectId);
  if (!t) timelines.set(projectId, (t = { done: [], undone: [], knownRevision: 0 }));
  return t;
}
const listOf = (projectId: string, dir: Direction) => timelines.get(projectId)?.[dir === "undo" ? "done" : "undone"] ?? [];

/** The project on screen, null on the Projects page. Its history stays when it is left. */
export const setUndoProject = (id: string | null): void => void (openId = id);
export const undoProjectId = (): string | null => openId;

export function setKnownRevision({ id, revision }: Project): void {
  timelineOf(id).knownRevision = revision;
}

/** A project is opened: its history holds only for the very state this session left it in (K6.10). */
export function adoptTimeline(project: Project): void {
  if (timelines.get(project.id)?.knownRevision !== project.revision) dropTimeline(project.id);
  setKnownRevision(project);
}

export function dropTimeline(projectId: string): void {
  timelines.delete(projectId);
  dropListeners.forEach((listener) => listener(projectId));
}

/**
 * Adds a step and answers with its id; null when nothing a person made has changed. Repeated changes of one thing are
 * one step: the same label and group within a second, one visit to a note on the page, or one lookup. Only a direct continuation
 * folds: the patch is made again from the first `before`, so typing in between would be undone with it.
 */
export function pushStep({ before, afterProject, label, at, discrete, group, place }: {
  before: Project; afterProject: Project; label: string; at: number; discrete?: boolean; group?: string; place?: Passage;
}): number | null {
  const t = timelineOf(before.id);
  const top = t.done.at(-1);
  const first = top?.kind === "step" && top.id === base?.id && !discrete && top.label === label && top.group === group &&
    top.afterRevision === before.revision && (at - top.at <= FOLD_MS || /^(footnote|lookup):/.test(group ?? "")) ? base : null;
  const patch = diffProject(first?.before ?? before, afterProject);
  const carried = first ? (t.done.pop() as Step).events ?? [] : [];
  base = null;
  if (!patch.changes.length && !carried.length) return null;
  const events = [...carried, ...takeTurnMarks(before.id, before.revision).map(({ sectionId, editorId }) => ({ sectionId, editorId }))];
  const id = first?.id ?? ++lastId;
  t.done.push({ kind: "step", id, label, at, patch, afterRevision: afterProject.revision, group, place, events: events.length ? events : undefined });
  t.undone = [];
  if (!discrete) base = { id, before: first?.before ?? before };
  while (t.done.filter((item) => item.kind === "step").length > LIMIT) forgetItem(t, t.done.findIndex((item) => item.kind === "step"));
  tell({ kind: "push", projectId: before.id, stepId: id });
  return id;
}

/** The writer comes to a note: the next change starts a new step. */
export function endTypingVisit(): void {
  base = null;
}

let turn = 0;
let turnEnds = false;
function thisTurn(): number {
  if (!turnEnds) {
    turnEnds = true;
    queueMicrotask(() => {
      turnEnds = false;
      turn += 1;
    });
  }
  return turn;
}

export function pushMark(projectId: string, { sectionId, editorId, at }: { sectionId: string; editorId: string; at: number }): void {
  const t = timelineOf(projectId);
  t.done.push({ kind: "mark", id: ++lastId, sectionId, editorId, at, turn: thisTurn(), revision: t.knownRevision });
  t.undone = [];
}

/**
 * Takes out the marks made in this same turn: they belong to the step that is being made (K6.9), unless the project it
 * starts from, at revision `from`, already has their change: a letter typed just before it.
 */
function takeTurnMarks(projectId: string, from: number): Mark[] {
  const t = timelineOf(projectId);
  const mine = (item: Item): item is Mark => item.kind === "mark" && item.turn === turn && item.revision >= from;
  const marks = t.done.filter(mine);
  if (marks.length) t.done = t.done.filter((item) => !mine(item));
  return marks;
}

const needs = (item: Item): string[] => (item.kind === "mark" ? [item.editorId] : item.events?.map((e) => e.editorId) ?? []);

/** Drops an old item. What is older still in its editors can no longer be reached, so those marks go too. */
function forgetItem(t: Timeline, index: number): void {
  const editors = needs(t.done[index]);
  t.done = t.done.filter((item, i) => i !== index && !(i < index && item.kind === "mark" && editors.includes(item.editorId)));
}

/** An editor keeps `depth` typing steps: the oldest items beyond that go, steps that hold one of its changes too. */
export function trimMarks(projectId: string, sectionId: string, editorId: string, depth: number): void {
  const t = timelineOf(projectId);
  const mine = (item: Item) => needs(item).includes(editorId) && (item.kind === "step" || item.sectionId === sectionId);
  for (let extra = t.done.filter(mine).length - depth; extra > 0; extra -= 1) forgetItem(t, t.done.findIndex(mine));
}

/** The editor is gone, and its own history with it. A step that held one of its changes stays, and is done from its patch. */
export function dropMarksOf(editorId: string): void {
  const without = (items: Item[]) =>
    items.filter((item) => item.kind === "step" || item.editorId !== editorId).map((item) => {
      if (item.kind === "mark" || !needs(item).includes(editorId)) return item;
      const events = item.events!.filter((e) => e.editorId !== editorId);
      return { ...item, events: events.length ? events : undefined };
    });
  for (const t of timelines.values()) [t.done, t.undone] = [without(t.done), without(t.undone)];
}

/**
 * An undo or a redo takes these editors off the page for good, with their section or by drawing all again: their typing
 * that was undone or redone before becomes steps, done from what it changed.
 */
export function marksToSteps(projectId: string, goes: (mark: Mark) => boolean): void {
  const t = timelineOf(projectId);
  const steps = (items: Item[]) => items.map((item): Item => item.kind === "mark" && item.patch?.changes.length && goes(item)
    ? { kind: "step", id: item.id, label: "Typing", at: item.at, patch: item.patch, afterRevision: t.knownRevision } : item);
  [t.done, t.undone] = [steps(t.done), steps(t.undone)];
}

/** `items` from the newest, without those that must wait for a newer one of the same editor. */
function* reachable(items: Item[]): Generator<Item> {
  const busy = new Set<string>();
  for (const item of [...items].reverse()) {
    const editors = needs(item);
    const waits = editors.some((id) => busy.has(id));
    editors.forEach((id) => busy.add(id));
    if (!waits) yield item;
  }
}

/**
 * The item the next press takes. `why` says what stands in a step's way, null when it can be done. A step that cannot
 * be done is answered once with its reason and then passed over; it keeps its place and is taken once its way is
 * clear. `more`: something older can be done.
 */
export function newestEligible(projectId: string, dir: Direction, why: (step: Step) => string | null):
  { item: Item; why: string | null; more: boolean } | null {
  let refused: { item: Step; why: string } | undefined;
  let passed: typeof refused;
  for (const item of reachable(listOf(projectId, dir))) {
    if (item.kind === "mark" && !port?.onScreen(item.editorId)) continue;
    const reason = item.kind === "mark" ? null : why(item);
    if (item.kind === "mark" || reason === null) {
      if (!refused) return { item, why: null, more: false };
      refused.item.told = true;
      return { ...refused, more: true };
    }
    if (!item.told) refused ??= { item, why: reason };
    else passed ??= { item, why: reason };
  }
  if (refused) refused.item.told = true;
  const said = refused ?? passed;
  return said ? { ...said, more: false } : null;
}

const available = (projectId: string | undefined, dir: Direction) =>
  !!projectId && listOf(projectId, dir).some((item) => item.kind === "step" || !!port?.onScreen(item.editorId));
export const undoAvailable = (projectId?: string): boolean => available(projectId, "undo");
export const redoAvailable = (projectId?: string): boolean => available(projectId, "redo");

const stepIn = (items: Iterable<Item>, stepId: number) => {
  for (const item of items) if (item.kind === "step" && item.id === stepId) return item;
  return null;
};
/** The step, and whether a newer change of one of its editors has to go first. */
export function findStep(projectId: string, stepId: number): { step: Step; waits: boolean } | null {
  const step = stepIn(listOf(projectId, "undo"), stepId);
  return step && { step, waits: !stepIn(reachable(listOf(projectId, "undo")), stepId) };
}

/** An item was undone or redone: it is now the newest of the other list. */
export function moveItem(projectId: string, item: Item, dir: Direction): void {
  const t = timelineOf(projectId);
  dropItem(projectId, item);
  base = null;
  t[dir === "undo" ? "undone" : "done"].push(item.kind === "mark" ? item : { ...item, told: undefined, afterRevision: t.knownRevision });
  if (item.kind === "step") tell({ kind: dir, projectId, stepId: item.id });
}

export function dropItem(projectId: string, item: Item): void {
  const t = timelineOf(projectId);
  [t.done, t.undone] = [t.done.filter((x) => x.id !== item.id), t.undone.filter((x) => x.id !== item.id)];
}

export function clearRedo(projectId: string): void {
  timelineOf(projectId).undone = [];
}
