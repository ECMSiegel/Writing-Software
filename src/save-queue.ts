import { isTauri } from "@tauri-apps/api/core";
import { type Entry, type Project, TableShapeError, validateProject } from "./model";
import { NO_ROOM } from "./storeHomes/web/idb";
export type SaveStatus = {
  state: "saved" | "pending" | "saving" | "error";
  message?: string;
};
export interface Journal {
  getItem(key: string): string | null;
  setItem(key: string, data: string): void;
  removeItem(key: string): void;
  /** Every stored key, for a store whose keys are not its own properties (the browser's are). */
  keys?(): string[];
}
/** Everything about a project except entry bodies: small enough to write per keystroke. */
export type Header = Omit<Project, "entries"> & { entryIds: string[] };
/**
 * One save: the full header plus the entries that changed since `baseRevision`,
 * the last state known to be on disk (null sends every entry).
 */
export type Change = {
  header: Header;
  entries: Entry[];
  baseRevision: number | null;
};
/**
 * Which of a section's two journal keys a header means. A changed section goes under the key the header in the store
 * does not name, then the header naming it is written, and only then is the replaced key removed, so a stop
 * anywhere leaves one whole edit. "" is the plain key 0.7.0 wrote.
 */
type Letter = "" | "a" | "b";
type Bodies = Record<string, Letter>;
type JournalHeader = Header & { bodies: Bodies };
/** 0.7.0's header: every section it lists is under its plain key. */
type PlainHeader = Header & { journaled: string[] };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The names a per-section header adds. A project with a field of its own under one of them is journaled whole. */
const HEADER_FIELDS = ["entryIds", "journaled", "bodies"];
/**
 * The sections a per-section header names, and the field that names them; the other one is then the project's own.
 * Null when neither field can be such a list, or when both can: which form it is would be a guess.
 */
function namedBy({ bodies, journaled }: { bodies?: unknown; journaled?: unknown }):
  | { named: Bodies; by: "bodies" | "journaled" }
  | null {
  const plain = Array.isArray(journaled) && journaled.every((id) => typeof id === "string");
  const lettered =
    !!bodies && typeof bodies === "object" && !Array.isArray(bodies) &&
    Object.entries(bodies).every(([id, letter]) => uuid.test(id) && ["", "a", "b"].includes(letter));
  if (plain === lettered) return null;
  return plain
    ? { named: Object.fromEntries(journaled.map((id) => [id, ""])), by: "journaled" }
    : { named: { ...(bodies as Bodies) }, by: "bodies" };
}
/** One text for one content: object keys in order, and a field that is null left out like a missing one. */
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v)
            .filter(([, field]) => field !== null)
            .sort(([a], [b]) => (a < b ? -1 : 1)),
        )
      : v,
  );
/**
 * True when what a store gave back is what it was sent. The Mac store writes `origin: null` for an entry that had
 * none, so a missing field and null are the same; every other difference is a difference.
 */
export const sameStored = (sent: unknown, readBack: unknown): boolean =>
  canonical(sent) === canonical(readBack);
export const journalKey = (id: string) => "folio.recovery." + id;
export class RecoveryConflict extends Error {
  constructor(
    public disk: Project,
    public journal: Project,
  ) {
    super("Conflicting recovery copy retained. Export it before continuing.");
  }
}
export class DamagedJournal extends Error {
  /** What a writer reads. `message` is the program's own account and is not for the screen. */
  said = "This journal cannot be read. Export keeps a copy of it.";
  constructor(
    public key: string,
    public raw: string,
    reason: unknown,
    /** When the journal was last written, as far as its raw texts tell. */
    public writtenAt?: string,
  ) {
    super("Recovery journal is damaged: " + String(reason));
  }
}
// Deliberately not prefixed by "folio.recovery." so library scans only see headers.
export const entryKey = (id: string, entryId: string) =>
  `folio.recovery-entry.${id}.${entryId}`;
const bodyKey = (id: string, entryId: string, letter: Letter) =>
  entryKey(id, entryId) + (letter && "." + letter);
export const headerOf = ({ entries, ...rest }: Project): Header => ({
  ...rest,
  entryIds: entries.map((e) => e.id),
});
/** The newest `updatedAt` these raw texts hold; undefined when none can be read. */
function lastWritten(texts: (string | null)[]): string | undefined {
  let newest: string | undefined;
  for (const text of texts) {
    try {
      const at: unknown = JSON.parse(text ?? "").updatedAt;
      if (typeof at !== "string" || Number.isNaN(Date.parse(at))) continue;
      if (!newest || Date.parse(at) > Date.parse(newest)) newest = at;
    } catch {
      // damaged text says nothing
    }
  }
  return newest;
}
/** The storage keys of a project's journaled entries, the ones no header names included. */
export const entryKeys = (journal: Journal, id: string): string[] =>
  (typeof journal.keys === "function" ? journal.keys() : Object.keys(journal)).filter((key) =>
    key.startsWith(entryKey(id, "")),
  );
/**
 * 0.7.0 could empty a title (Replace in project), and no save took that: its words are only in the journal. The saved
 * title comes back, as Replace now leaves it.
 */
const withTitles = (p: Project, saved?: Project | null): Project => !Array.isArray(p.entries) ? p : {
  ...p, entries: p.entries.map((e) => (typeof e?.title === "string" && !e.title.trim()
    ? { ...e, title: saved?.entries.find((s) => s.id === e.id)?.title ?? `Untitled ${e.kind}` } : e)),
};
/** Given only while the saved copy itself is refused for a table's grid; true when the repair can fix a copy. */
export type Repairable = (p: Project) => boolean;
/**
 * Rebuilds the project from a journal header, its journaled entries and the saved copy. With `tables`, a copy
 * whose only fault is a table's grid that the repair can fix is let through unrepaired, so the journal is compared
 * with the stored revision first; any other fault (the whole-project kind included) is a damaged journal. `named` is
 * what the header names, null for the whole-project kind.
 */
function journaled(
  id: string,
  saved: Project | null,
  journal: Journal,
  tables?: Repairable,
): { project: Project; named: Bodies | null } | null {
  const raw = journal.getItem(journalKey(id));
  if (raw === null) return null;
  const check = (project: Project) => {
    try {
      validateProject(project);
    } catch (e) {
      if (!(tables && e instanceof TableShapeError && tables(project))) throw e;
    }
    if (project.id !== id)
      throw new Error("Recovery journal belongs to another project.");
  };
  try {
    const parsed = JSON.parse(raw) as JournalHeader | PlainHeader | Project;
    // Journals written before per-entry journaling, a winner held by holdInJournal, and a project with a field that
    // a header uses, are the whole project.
    if ("entries" in parsed) {
      const project = withTitles(parsed, saved);
      check(project);
      return { project, named: null };
    }
    const { entryIds, ...header } = parsed as Header & Record<string, unknown>;
    const form = namedBy(parsed);
    if (!form || !Array.isArray(entryIds))
      throw new Error("Recovery journal is malformed. It has been kept.");
    const { named, by } = form;
    delete header[by];
    const byId = new Map(saved?.entries.map((e) => [e.id, e]));
    for (const [entryId, letter] of Object.entries(named)) {
      const data = journal.getItem(bodyKey(id, entryId, letter));
      if (data) byId.set(entryId, JSON.parse(data) as Entry);
      // 0.7.0's form falls back to the saved text; the next header must not name what is not there.
      else if (by === "journaled") delete named[entryId];
      else throw new Error("Recovery journal is incomplete. It has been kept.");
    }
    const entries = entryIds.map((entryId) => byId.get(entryId));
    if (entries.some((e) => !e))
      throw new Error("Recovery journal is incomplete. It has been kept.");
    const project = withTitles({ ...header, entries: entries as Entry[] }, saved);
    check(project);
    return { project, named };
  } catch (e) {
    const writtenAt = lastWritten([raw]) ?? lastWritten(entryKeys(journal, id).map((key) => journal.getItem(key)));
    throw new DamagedJournal(journalKey(id), raw, e, writtenAt);
  }
}
/** Reads journal headers for the library; one bad journal never hides the others. */
export function scanJournals(pairs: [key: string, raw: string][]): {
  recovered: Pick<Project, "id" | "title" | "updatedAt">[];
  damaged: DamagedJournal[];
} {
  const recovered: Pick<Project, "id" | "title" | "updatedAt">[] = [];
  const damaged: DamagedJournal[] = [];
  for (const [key, raw] of pairs) {
    try {
      const parsed = JSON.parse(raw) as JournalHeader | PlainHeader | Project;
      if ("entries" in parsed) validateProject(withTitles(parsed));
      else if (
        !uuid.test(parsed.id) ||
        typeof parsed.title !== "string" ||
        !parsed.title.trim() ||
        typeof parsed.updatedAt !== "string" ||
        !Array.isArray(parsed.order) ||
        !Array.isArray(parsed.entryIds) ||
        !namedBy(parsed)
      )
        throw new Error("This is not a valid journal header.");
      if (key !== journalKey(parsed.id))
        throw new Error("Journal key does not match its project.");
      const { id, title, updatedAt } = parsed;
      recovered.push({ id, title, updatedAt });
    } catch (e) {
      damaged.push(new DamagedJournal(key, raw, e, lastWritten([raw])));
    }
  }
  return { recovered, damaged };
}
export function recover(
  saved: Project | null,
  journal: Journal,
  id = saved?.id ?? "",
  tables?: Repairable,
): Project | null {
  return newest(saved, journaled(id, saved, journal, tables)?.project);
}
function newest(saved: Project | null, candidate?: Project): Project | null {
  if (!candidate) return saved;
  if (!saved) return candidate;
  if (
    candidate.revision === saved.revision &&
    !sameStored(candidate, saved)
  )
    throw new RecoveryConflict(saved, candidate);
  return candidate.revision > saved.revision ? candidate : saved;
}
/**
 * What went wrong, as a writer is told it: the Mac rejects with plain text, the web store with an Error. A damaged
 * journal and a browser with no room have the app's own sentences; the second names the browser, so the Mac app is
 * left as it was.
 */
export const wordsOf = (e: unknown): string => {
  if (e instanceof DamagedJournal) return e.said;
  if ((e as { name?: unknown } | null)?.name === "QuotaExceededError" && !isTauri()) return NO_ROOM;
  return (e instanceof Error && e.message) || String(e);
};
/** ... without the path the system can end them with ("unable to open database file: /Users/..."). */
export const wordsWithoutPath = (e: unknown): string => wordsOf(e).trim().replace(/: \/.*$/s, "");
/** What to say when something did not work: a sentence of the app's own as it is, the system's bare text after `plain`. */
export function whyOf(plain: string, e: unknown): string {
  const why = wordsWithoutPath(e);
  return /^[^a-z].*[.!?]$/s.test(why) ? why : `${plain}${why && ": " + why}.`;
}
/** Why a project cannot be called saved. `title` is its title, when the queue knows it. */
export type SaveProblem = {
  id: string;
  reason: "failed" | "pending" | "journal-failed" | "journal-left";
  error?: string;
  title?: string;
};
/**
 * Serializes saves. Each edit journals only the changed entries plus the header,
 * synchronously; each save sends only entries that differ (by object identity)
 * from the last state known to be on disk. Projects are treated as immutable.
 */
export class SaveQueue {
  /** Healthy queues attempt a write within this interval from the first edit. */
  static readonly MAX_WAIT_MS = 2_000;
  /** Newest unsaved state per project: an edit is always written to its own project. */
  private pending = new Map<string, Project>();
  private running: Promise<void> | null = null;
  /** The project that is being saved right now. */
  private inflight: Project | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private maxWaitTimer: ReturnType<typeof setTimeout> | undefined;
  /** Per project whose last save failed: the error. */
  private failures = new Map<string, unknown>();
  /** Per project whose last edit the journal refused: that edit's revision. */
  private journalFailed = new Map<string, number>();
  /** The projects whose save failed in the drain that is running: it does not try them again. */
  private round = new Map<string, unknown>();
  /** Told after each attempt to save, landed or failed. */
  private attempted = new Set<(id: string, revision: number) => void>();
  /**
   * Per project: `journaled` is the last state written to the journal (per-keystroke
   * diffs are against it), less what a refused edit since changed; `saved` is the
   * last state confirmed on disk (save deltas are against it; null sends everything);
   * `named` is what the header now in the store names, whatever its age; `carry` is
   * true when the next header must go on naming it, because `journaled` is that
   * header's project; `unread` is true when the journal in the store was found newer
   * or unreadable and has not been opened: it is neither written over nor cleared.
   */
  private slots = new Map<
    string,
    { journaled: Project | null; saved: Project | null; named: Bodies; carry: boolean; unread?: boolean }
  >();
  private slot(id: string) {
    let s = this.slots.get(id);
    if (!s) {
      const header = this.headerIn(id);
      this.slots.set(id, (s = { journaled: null, saved: null, named: header?.named ?? {}, carry: false }));
    }
    return s;
  }
  /** The journal header in the store: null when there is none, revision NaN when it cannot be read. */
  private headerIn(id: string): { revision: number; named: Bodies | null } | null {
    try {
      const raw = this.journal.getItem(journalKey(id));
      if (raw === null) return null;
      const header = JSON.parse(raw) as { revision?: unknown; bodies?: unknown; journaled?: unknown };
      const whole = "entries" in header;
      const named = whole ? null : (namedBy(header)?.named ?? null);
      return { revision: typeof header.revision === "number" && (whole || named) ? header.revision : NaN, named };
    } catch {
      return { revision: NaN, named: null };
    }
  }
  constructor(
    private persist: (change: Change) => Promise<void>,
    private journal: Journal,
    private status: (s: SaveStatus) => void,
  ) {}
  /**
   * Starts a project from its on-disk copy (or null) and returns what to show, journal included. `tables`: see
   * journaled. A copy older than what the queue holds was read before a late edit was saved: the project then goes on
   * from the queue's own, newer state. Every replacement the app makes has a higher revision or a new id. When the
   * journal then holds something the queue does not know, nothing is opened: a fresh read compares it as at any start.
   */
  open(id: string, saved: Project | null, tables?: Repairable): Project | null {
    const held = this.newerThan(id, saved);
    if (held && this.unknownJournal(held, tables)) {
      this.slot(id).unread = true;
      throw new Error("A recovery copy with other writing was found for this project. Nothing was changed. Close the project and open it again.");
    }
    const found = held ? null : journaled(id, saved, this.journal, tables);
    const project = held ?? newest(saved, found?.project);
    // A late edit of the project being left starts saving now, to its own project.
    if ([...this.pending.keys()].some((k) => k !== id))
      void this.flush().catch(() => {});
    // Other projects are forgotten unless they still have a save to make.
    for (const k of [...this.slots.keys()])
      if (k !== id && k !== this.inflight?.id && !this.pending.has(k)) {
        this.slots.delete(k);
        this.failures.delete(k);
        this.journalFailed.delete(k);
      }
    if (held) {
      const slot = this.slot(id);
      slot.unread = false;
      // Nothing readable on disk, or a journal removed or replaced from outside: the next edit must stand on its own.
      if (!saved || (slot.carry && this.headerIn(id)?.revision !== slot.journaled?.revision)) {
        slot.journaled = { ...held, entries: [] };
        slot.carry = false;
      }
      if (!saved) slot.saved = null;
      return held;
    }
    // The next header goes on from the journal only when that is what opens. A whole-project journal names no
    // section, so the first edit after it writes every section that differs from the saved copy.
    const carry = !!found?.named && project !== saved;
    this.slots.set(id, { saved, journaled: carry ? project : saved, named: found?.named ?? {}, carry });
    return project;
  }
  /** The newest state the queue has of a project, unsaved or saved, when `read` is older. */
  private newerThan(id: string, read: Project | null): Project | null {
    const own = [this.pending.get(id), this.inflight?.id === id ? this.inflight : null];
    // Without a copy that can be read, what was saved counts only over an older journal: it would open instead. With
    // no journal the project may have been removed on purpose.
    const saved = this.slots.get(id)?.saved;
    if (saved && (read || (this.headerIn(id)?.revision ?? Infinity) < saved.revision)) own.push(saved);
    let best: Project | null = null;
    for (const p of own) if (p && p.revision > (best ?? read ?? { revision: -1 }).revision) best = p;
    return best;
  }
  /** True when the journal in the store is newer than this state, as new with other writing, or cannot be read. */
  private unknownJournal(held: Project, tables?: Repairable): boolean {
    const header = this.headerIn(held.id);
    if (!header || header.revision < held.revision) return false;
    if (header.revision !== held.revision) return true;
    try {
      const found = journaled(held.id, held, this.journal, tables);
      return !!found && !sameStored(found.project, held);
    } catch {
      return true;
    }
  }
  enqueue(p: Project) {
    const slot = this.slot(p.id);
    this.pending.set(p.id, p);
    const journaled = this.writeJournal(p, slot);
    if (journaled) {
      this.journalFailed.delete(p.id);
      this.status({ state: "pending" });
    } else {
      this.journalFailed.set(p.id, p.revision);
      this.status({
        state: "error",
        message:
          "Recovery journal is full or unavailable. Saving directly to disk…",
      });
    }
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      void this.flush().catch(() => {});
    }, 250);
    if (!this.maxWaitTimer) {
      this.maxWaitTimer = setTimeout(() => {
        void this.flush().catch(() => {});
      }, SaveQueue.MAX_WAIT_MS);
    }
    if (!journaled) void this.flush().catch(() => {});
  }
  /** Journals one edit whole, or leaves the store as it was and answers false. */
  private writeJournal(p: Project, slot: ReturnType<SaveQueue["slot"]>): boolean {
    const before = new Map(slot.journaled?.entries.map((e) => [e.id, e]));
    // A field of its own under a name the header uses would be lost, or read as the header's: such a project goes whole.
    const whole = HEADER_FIELDS.some((field) => field in p);
    const bodies: Bodies = slot.carry && !whole ? { ...slot.named } : {};
    const wrote: string[] = [];
    try {
      if (slot.unread) throw new Error("The journal there has not been read.");
      for (const e of whole ? [] : p.entries)
        if (before.get(e.id) !== e) {
          const letter = slot.named[e.id] === "a" ? "b" : "a";
          const key = bodyKey(p.id, e.id, letter);
          this.journal.setItem(key, JSON.stringify(e));
          wrote.push(key);
          bodies[e.id] = letter;
        }
      const header: JournalHeader | Project = whole ? p : { ...headerOf(p), bodies };
      this.journal.setItem(journalKey(p.id), JSON.stringify(header));
    } catch {
      this.remove(wrote);
      // This edit may still reach the disk, and an undo brings back the very objects of before: what it changed or
      // removed leaves the comparison base, so the next edit writes it again whatever object it has.
      const kept = new Set(p.entries);
      if (slot.journaled) slot.journaled = { ...slot.journaled, entries: slot.journaled.entries.filter((e) => kept.has(e)) };
      return false;
    }
    const replaced = Object.entries(slot.named).filter(([entryId, letter]) => bodies[entryId] !== letter);
    // A whole-project journal names no section, so a per-section header after it must name every one.
    slot.journaled = whole ? { ...p, entries: [] } : p;
    slot.named = bodies;
    slot.carry = !whole;
    this.remove(replaced.map(([entryId, letter]) => bodyKey(p.id, entryId, letter)));
    return true;
  }
  /** Removes journal keys no header names. One that stays is never read, and goes with the next clear. */
  private remove(keys: string[]) {
    for (const key of keys)
      try {
        this.journal.removeItem(key);
      } catch {
        // never read
      }
  }
  /** Removes a project's journal once its writing is on disk: the header first, then every section's key. */
  private clearJournal(id: string, slot: ReturnType<SaveQueue["slot"]>): boolean {
    if (slot.unread) return false;
    let stored: string[];
    try {
      // Listed before anything is removed, so a storage that cannot be listed keeps its journal whole.
      stored = entryKeys(this.journal, id);
      this.journal.removeItem(journalKey(id));
    } catch {
      return false;
    }
    const named = Object.entries(slot.named).map(([entryId, letter]) => bodyKey(id, entryId, letter));
    slot.named = {};
    slot.carry = false;
    this.remove([...new Set([...named, ...stored])]);
    return true;
  }
  /**
   * The one awaited answer to "is everything saved?" It saves what is unsaved at the call and answers once each
   * of those edits was tried, so typing that never stops cannot hold it up: an edit made since is then a `pending`
   * problem. `alsoOpen` names open projects the queue may not know. It never throws, and never answers while the store
   * does not. An empty journal proves nothing: a full storage writes none.
   */
  async settled(
    alsoOpen: string[] = [],
  ): Promise<{ ok: true; revisions: Record<string, number> } | { ok: false; problems: SaveProblem[] }> {
    const asked = new Map([...this.pending].map(([id, p]) => [id, p.revision]));
    if (this.inflight && !asked.has(this.inflight.id)) asked.set(this.inflight.id, 0);
    await new Promise<void>((resolve) => {
      const tried = (id: string, revision: number) => {
        if (revision >= (asked.get(id) ?? Infinity)) asked.delete(id);
        if ([...asked.keys()].every((id) => this.round.has(id))) answer();
      };
      const answer = () => {
        this.attempted.delete(tried);
        resolve();
      };
      this.attempted.add(tried);
      this.flush().then(answer, answer);
    });
    const problems: SaveProblem[] = [];
    const add = (id: string, reason: SaveProblem["reason"], error?: unknown) => {
      const title = (this.pending.get(id) ?? this.slots.get(id)?.journaled)?.title;
      problems.push({
        id,
        reason,
        ...(error !== undefined && { error: wordsOf(error) }),
        ...(title && { title }),
      });
    };
    for (const [id, error] of this.failures) add(id, "failed", error);
    const waiting = new Set(this.pending.keys());
    if (this.inflight) waiting.add(this.inflight.id);
    for (const id of waiting) if (!this.failures.has(id)) add(id, "pending");
    for (const [id, revision] of this.journalFailed)
      if (!((this.slots.get(id)?.saved?.revision ?? 0) >= revision)) add(id, "journal-failed");
    for (const id of new Set([...this.slots.keys(), ...alsoOpen])) {
      const header = this.headerIn(id);
      if (!header) {
        // A stop between a section's write and its header's leaves words no save has seen. They stay as they are.
        if (this.unheaded(id)) add(id, "journal-left");
        continue;
      }
      const slot = this.slots.get(id);
      if (!(slot?.saved && slot.saved.revision >= header.revision && this.clearJournal(id, slot)))
        add(id, "journal-left");
    }
    if (problems.length) return { ok: false, problems };
    const revisions: Record<string, number> = {};
    for (const [id, { saved }] of this.slots) if (saved) revisions[id] = saved.revision;
    return { ok: true, revisions };
  }
  /**
   * Asked right before the project on screen is left, with nothing awaited in between: answers once none of its
   * writing waits to be saved, also what was typed meanwhile, and throws when that failed or the typing never paused.
   * The writer then stays on that project, where the words are.
   */
  async safeToLeave(id: string | undefined): Promise<void> {
    if (!id) return;
    for (let tries = 0; this.pending.has(id) || this.inflight?.id === id; tries++) {
      const title = (this.pending.get(id) ?? this.inflight)?.title;
      if (tries === 5) throw new Error(`Your writing in “${title}” is still being saved. Try again in a moment.`);
      const answer = await this.settled();
      const failed = !answer.ok && answer.problems.find((p) => p.id === id && p.reason === "failed");
      if (failed) throw new Error(failed.error);
    }
  }
  /** True when the store holds sections of a project that has no header, or cannot be asked. */
  private unheaded(id: string): boolean {
    try {
      return entryKeys(this.journal, id).length > 0;
    } catch {
      return true;
    }
  }
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    clearTimeout(this.maxWaitTimer);
    this.timer = undefined;
    this.maxWaitTimer = undefined;
    if (this.running) {
      await this.running;
      if (this.pending.size) return this.flush();
      return;
    }
    this.running = this.drain();
    try {
      await this.running;
    } finally {
      this.running = null;
    }
  }
  private async drain() {
    // A project whose save failed stays pending but does not block the others.
    const failed = (this.round = new Map<string, unknown>());
    for (;;) {
      const next = [...this.pending].find(([id]) => !failed.has(id));
      if (!next) break;
      const [id, p] = next;
      this.pending.delete(id);
      const slot = this.slot(id);
      const base = new Map(slot.saved?.entries.map((e) => [e.id, e]));
      const change: Change = {
        header: headerOf(p),
        entries: p.entries.filter((e) => base.get(e.id) !== e),
        baseRevision: slot.saved?.revision ?? null,
      };
      this.status({ state: "saving" });
      this.inflight = p;
      let error: unknown;
      let landed = false;
      try {
        await this.persist(change);
        landed = true;
      } catch (e) {
        error = e;
      }
      this.inflight = null;
      // Looked up again: open() may have started this project afresh while the save ran.
      const now = this.slot(id);
      if (landed) {
        if (!now.saved || now.saved.revision <= p.revision) now.saved = p;
        this.failures.delete(id);
        if (p.revision >= (this.journalFailed.get(id) ?? Infinity)) this.journalFailed.delete(id);
        // At most, not only equal: an edit the journal refused leaves an older header behind.
        const header = this.headerIn(id);
        if (header && header.revision <= p.revision) this.clearJournal(id, now);
      } else {
        // Unknown disk state: the next attempt sends every entry.
        now.saved = null;
        if (!this.pending.has(id)) this.pending.set(id, p);
        failed.set(id, error);
        this.failures.set(id, error);
        this.status({ state: "error", message: wordsOf(error) });
      }
      for (const tell of [...this.attempted]) tell(id, p.revision);
    }
    if (failed.size) {
      const [error] = failed.values();
      this.status({ state: "error", message: wordsOf(error) });
      throw error;
    }
    this.status({ state: "saved" });
  }
}
