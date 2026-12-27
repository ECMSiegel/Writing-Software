import { formatDate } from "../dates";
import { now, type Project } from "../model";
import type { NoticeAction } from "../components/Notice";
import { revealPath } from "../native/shell";
import {
  clearJournalIfUnchanged,
  collectJournal,
  copyOfStored,
  holdInJournal,
  JournalChanged,
  journalUnchanged,
  NoRoomToHold,
  ReadBackMismatch,
  strayEntries,
} from "../recoveryCopy";
import { DamagedJournal, journalKey, RecoveryConflict, wordsOf } from "../save-queue";
import { storage } from "../storage";
import { home } from "../storeHomes/home";
import type { RecoveryCopy } from "../storeHomes/types";
import type { ChoiceDialog, ChoiceRow } from "./ProjectDialogs";
import { appStorage } from "./sessionState";

// What the writer is offered when the recovery journal cannot simply be opened, and what each
// answer does. Both copies are kept and read back first, each step runs only after the one before succeeded, and
// nothing is removed until what replaces it is stored. A header of "" is a journal like any other: test for null.

/** The two copies as they were when the writer was asked; the choice acts on these. */
export type Shown = { journal: RecoveryCopy; saved: Project | null };
export type Kept = { name: "Recovery journal" | "Saved copy"; where: string };
/** A choice that stopped: what failed, and the copies already kept. */
export type Stopped = { why: string; kept: Kept[] };
export type Said = { text: string; action?: NoticeAction };
export type Steps = {
  unchanged(c: RecoveryCopy): boolean;
  keep(c: RecoveryCopy): Promise<string>;
  hold(seen: RecoveryCopy, winner: Project): { held: RecoveryCopy; putBack(): void };
  commit(saved: Project, winner: Project): Promise<Project>;
  settle(winner: Project, seen: RecoveryCopy): Promise<{ project: Project; notice: string } | null>;
  clear(c: RecoveryCopy): boolean;
};

/** `refusal` is what `storage.open` set for a saved copy whose tables need repair; only then does `settle` act. */
export function realSteps(a: { saved: Project | null; refusal: unknown; journal: Storage }): Steps {
  return {
    unchanged: (c) => journalUnchanged(a.journal, c),
    keep: (c) => storage.keepRecoveryCopy(c),
    hold: (seen, winner) => holdInJournal(a.journal, seen, winner),
    commit: (saved, winner) => storage.commitWinner(saved, winner),
    settle: async (winner, seen) =>
      a.refusal && a.saved ? storage.settle(a.saved, winner, a.refusal, a.journal, seen) : null,
    clear: (c) => clearJournalIfUnchanged(a.journal, c),
  };
}

/** The text each entry of `kept` holds, so that the same copy is not kept twice. */
const keptText = new WeakMap<Kept, string>();

async function keepOnce(name: Kept["name"], copy: RecoveryCopy, steps: Steps, kept: Kept[]): Promise<void> {
  const text = JSON.stringify([copy.header, Object.entries(copy.entries).sort()]);
  const at = kept.findIndex((k) => k.name === name && keptText.get(k) === text);
  // Already kept: it goes last, so that the last of each name is the copy this press acts on.
  if (at >= 0) return void kept.push(...kept.splice(at, 1));
  const entry: Kept = { name, where: await steps.keep(copy) };
  keptText.set(entry, text);
  kept.push(entry);
}

/** Keeps the journal, then the saved copy. Nothing else happens unless both are kept. */
export async function keepBoth(shown: Shown, steps: Steps, kept: Kept[]): Promise<void> {
  if (!steps.unchanged(shown.journal)) throw new JournalChanged();
  await keepOnce("Recovery journal", shown.journal, steps, kept);
  if (shown.saved) await keepOnce("Saved copy", copyOfStored(shown.saved), steps, kept);
}

/** "Keep disk copy", "Set aside and open" and, with `open: null`, the Projects page. Writes nothing to the store. */
export async function setJournalAside(a: {
  shown: Shown;
  open: Project | null;
  steps: Steps;
  kept: Kept[];
}): Promise<{ project: Project | null; notice?: string }> {
  await keepBoth(a.shown, a.steps, a.kept);
  if (a.open) {
    // A saved copy whose tables need repair: `settle` saves, reads back and clears the journal itself.
    const fixed = await a.steps.settle(a.open, a.shown.journal);
    if (fixed) return fixed;
  }
  if (!a.steps.clear(a.shown.journal)) throw new JournalChanged();
  return { project: a.open };
}

/** "Keep journal copy": `winner` is written over `disk`, read back, and only then is the journal removed. */
export async function keepJournalCopy(a: {
  disk: Project;
  winner: Project;
  shown: Shown;
  steps: Steps;
  kept: Kept[];
}): Promise<{ project: Project; notice?: string }> {
  await keepBoth(a.shown, a.steps, a.kept);
  const fixed = await a.steps.settle(a.winner, a.shown.journal);
  if (fixed) return fixed;
  let hold: ReturnType<Steps["hold"]> | null = null;
  try {
    hold = a.steps.hold(a.shown.journal, a.winner);
  } catch (e) {
    // No room: both copies are kept, and the journal, which holds the chosen words, stays until they are read back.
    if (!(e instanceof NoRoomToHold)) throw e;
  }
  let stored: Project;
  try {
    stored = await a.steps.commit(a.disk, a.winner);
  } catch (e) {
    // Read back wrong: the journal keeps the winner, so the next opening asks again. Anything else: not written.
    if (!(e instanceof ReadBackMismatch)) hold?.putBack();
    throw e;
  }
  if (!a.steps.clear(hold?.held ?? a.shown.journal)) throw new JournalChanged();
  return { project: stored };
}

/** The Mac rejects with plain text; an error of ours has a sentence. */
const sentence = (e: unknown) => {
  const text = wordsOf(e);
  return /[.!?]$/.test(text) ? text : text + ".";
};

/** A kept copy has a file to show only when the home answered with its path; otherwise it is in this browser. */
const pathOf = (where: string): string | null => (where.startsWith("/") ? where : null);

export function keptNotice(a: { what: "recovery journal" | "earlier saved copy"; path: string | null; lead?: string }): Said {
  const { path } = a;
  const text = `${a.lead ? a.lead + " " : ""}A copy of the ${a.what} is kept in ${path ?? "this browser's storage"}.`;
  return path ? { text, action: { label: "Show in Finder", run: () => void revealPath(path) } } : { text };
}

const projectOf = (d: DamagedJournal) => d.key.slice(journalKey("").length);

/** What "Export" gives for a damaged journal: every key of it, raw. */
export function journalCopyFile(d: DamagedJournal, journal: Storage = appStorage()): { name: string; text: string } {
  const id = projectOf(d);
  const copy = collectJournal(journal, id);
  return copy
    ? { name: `${id} (recovery copy).json`, text: JSON.stringify(copy, null, 2) }
    : { name: d.key + ".txt", text: d.raw };
}

/** For the Trash: keeps the journal a project leaves behind, and later removes only exactly what was kept. */
export function trashedJournal(journal: Storage = appStorage()) {
  let kept: RecoveryCopy | null = null;
  let where = "";
  return {
    async keep(id: string): Promise<void> {
      kept = collectJournal(journal, id);
      if (kept) where = await storage.keepRecoveryCopy(kept);
    },
    /** Answers where the copy is kept; null when the project left no journal. */
    clear(): string | null {
      if (!kept) return null;
      clearJournalIfUnchanged(journal, kept);
      return where;
    },
  };
}

/** What a move to Recently deleted says: its own words, then where each copy of a journal left behind is kept. */
export const trashedNotice = (said: string, copies: string[]): string =>
  copies.reduce((lead, where) => keptNotice({ what: "recovery journal", path: pathOf(where), lead: sentence(lead) }).text, said);

/**
 * On opening: sections a stop left in the journal with no header are kept as a copy, then removed. Their words never
 * join the project. Null when there are none, or no copy could be kept -- then nothing is removed.
 */
export async function keepStrayEntries(id: string, journal: Storage = appStorage()): Promise<Said | null> {
  try {
    const copy = strayEntries(journal, id);
    if (!copy) return null;
    const where = await storage.keepRecoveryCopy(copy);
    clearJournalIfUnchanged(journal, copy);
    return keptNotice({ what: "recovery journal", path: pathOf(where) });
  } catch {
    return null;
  }
}

const settingAside = new Set<string>();

/** "Set aside journal" on the Projects page; null when a press on the same row is still being carried out. */
export async function setAsideFromLibrary(d: DamagedJournal, journal: Storage = appStorage()): Promise<Said | null> {
  const id = projectOf(d);
  if (settingAside.has(id)) return null;
  settingAside.add(id);
  try {
    const copy = collectJournal(journal, id);
    // The row shows what was there when the list was read; anything else has not been shown.
    if (copy?.header !== d.raw) throw new JournalChanged();
    const listed = (await storage.list()).projects.some((p) => p.id === id);
    const saved = listed ? await home().loadRaw(id) : null;
    const kept: Kept[] = [];
    const steps = realSteps({ saved, refusal: undefined, journal });
    await setJournalAside({ shown: { journal: copy, saved }, open: null, steps, kept });
    return keptNotice({ what: "recovery journal", path: pathOf(kept[0].where) });
  } finally {
    settingAside.delete(id);
  }
}

export type Asked = {
  shown: Shown;
  steps: Steps;
  journal: Storage;
  /** The choice before this one, when it stopped. */
  before?: Stopped;
  download(name: string, data: string, type: string): void;
  opened(result: { project: Project; notice: Said }, kept: Kept[]): void | Promise<void>;
  stopped(s: Stopped): void | Promise<void>;
};

async function stoppedBy(error: unknown, a: Asked, kept: Kept[]): Promise<Stopped> {
  let why = `${sentence(error)} Nothing was opened.`;
  if (error instanceof JournalChanged) {
    // What the journal holds now has been kept by nobody.
    const id = a.shown.journal.projectId;
    const held = collectJournal(a.journal, id) ?? strayEntries(a.journal, id);
    try {
      if (held) await keepOnce("Recovery journal", held, a.steps, kept);
    } catch (e) {
      why += ` What the journal holds now could not be kept: ${sentence(e)}`;
    }
  }
  return { why, kept };
}

/** A button whose choice closes or replaces the dialog itself: `opened` when it worked, `stopped` on any failure. */
function attempt(
  a: Asked,
  kept: Kept[],
  what: "recovery journal" | "earlier saved copy",
  lead: string | undefined,
  choose: () => Promise<{ project: Project | null; notice?: string }>,
) {
  return {
    keep: true,
    run: async () => {
      try {
        const { project, notice } = await choose();
        const name = what === "recovery journal" ? "Recovery journal" : "Saved copy";
        const where = [...kept].reverse().find((k) => k.name === name)!.where;
        const said = keptNotice({ what, path: pathOf(where), lead: [lead, notice].filter(Boolean).join(" ") });
        await a.opened({ project: project!, notice: said }, kept);
      } catch (e) {
        await a.stopped(await stoppedBy(e, a, kept));
      }
    },
  };
}

/** The title and words, plus what a choice that stopped left to say: its result line and the copies it kept. */
function asking(a: Pick<Asked, "before">, title: string, body: string): Pick<ChoiceDialog, "title" | "body" | "list" | "result"> {
  const list: ChoiceRow[] = (a.before?.kept ?? []).map(({ name, where }) => {
    const path = pathOf(where);
    return {
      id: where,
      name,
      note: path ?? "In this browser's storage",
      actions: path ? [{ label: "Show in Finder", run: () => void revealPath(path) }] : [],
    };
  });
  return { title, body, list: list.length ? list : undefined, result: a.before?.why };
}

/** A choice that stopped with nothing left to ask: what failed and where each copy is; null when none was kept. */
export const stoppedChoice = (before: Stopped): ChoiceDialog | null =>
  before.kept.length ? { ...asking({ before }, "The project was not opened.", "These copies were kept first."), actions: [] } : null;

export function conflictChoice(a: Asked & { disk: Project; copy: Project }): ChoiceDialog {
  const { disk, copy, shown, steps } = a;
  const winner = { ...copy, revision: disk.revision + 1, updatedAt: now() };
  const kept = [...(a.before?.kept ?? [])];
  return {
    ...asking(
      a,
      "Two copies of this project disagree.",
      "The saved copy and the recovery journal are both at revision " +
        disk.revision +
        " but hold different writing. Choose which to keep. Exporting the journal first saves its words as a file, which you can import later if the writing has no pictures. Both copies are kept first.",
    ),
    actions: [
      {
        label: "Export journal first",
        keep: true,
        run: () => a.download(copy.title + " (recovery journal).json", JSON.stringify(copy, null, 2), "application/json"),
      },
      {
        label: "Keep disk copy",
        ...attempt(a, kept, "recovery journal", undefined, () => setJournalAside({ shown, open: disk, steps, kept })),
      },
      {
        label: "Keep journal copy",
        primary: true,
        ...attempt(a, kept, "earlier saved copy", "Recovered pending edits from the local journal.", () =>
          keepJournalCopy({ disk, winner, shown, steps, kept }),
        ),
      },
    ],
  };
}

export function damagedJournalChoice(a: Asked & { disk: Project; damaged: DamagedJournal }): ChoiceDialog {
  const { disk, damaged, shown, steps } = a;
  const at = (iso: string | undefined) => (iso ? formatDate(new Date(iso), true) : "");
  const written = damaged.writtenAt;
  const later = !!written && Date.parse(written) > Date.parse(disk.updatedAt);
  const kept = [...(a.before?.kept ?? [])];
  return {
    ...asking(
      a,
      "The recovery journal for this project is damaged.",
      `The saved copy last changed ${at(disk.updatedAt)}. The recovery journal was last written ${at(written) || "-- its date could not be read"}.` +
        (later ? " It may hold writing the saved copy does not." : "") +
        " Setting it aside keeps a copy of both first. Nothing is deleted.",
    ),
    actions: [
      {
        label: "Export journal",
        keep: true,
        run: () => {
          const file = journalCopyFile(damaged, a.journal);
          a.download(file.name, file.text, "application/json");
        },
      },
      {
        label: "Set aside and open",
        primary: true,
        ...attempt(a, kept, "recovery journal", undefined, () => setJournalAside({ shown, open: disk, steps, kept })),
      },
    ],
  };
}

/**
 * The question for what `queue.open` (or `recover`) threw about a project whose saved copy was read, with both
 * copies taken as they are now; null when the error is not one to ask about.
 */
export function recoveryChoice(
  error: unknown,
  a: Pick<Asked, "journal" | "before" | "download" | "opened" | "stopped"> & {
    /** As stored, untouched; `disk` is the copy that may be opened and written over. */
    saved: Project;
    disk: Project;
    refusal: unknown;
  },
): ChoiceDialog | null {
  if (!(error instanceof RecoveryConflict || error instanceof DamagedJournal)) return null;
  const { saved, journal } = a;
  const shown = { journal: collectJournal(journal, saved.id)!, saved };
  const steps = realSteps({ saved, refusal: a.refusal, journal });
  return error instanceof RecoveryConflict
    ? conflictChoice({ ...a, shown, steps, disk: error.disk, copy: error.journal })
    : damagedJournalChoice({ ...a, shown, steps, damaged: error });
}
