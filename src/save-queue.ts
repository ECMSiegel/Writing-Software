import { type Entry, type Project, TableShapeError, validateProject } from "./model";
export type SaveStatus = {
  state: "saved" | "pending" | "saving" | "error";
  message?: string;
};
export interface Journal {
  getItem(key: string): string | null;
  setItem(key: string, data: string): void;
  removeItem(key: string): void;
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
type JournalHeader = Header & { journaled: string[] };
const canonical = (value: unknown): string =>
  JSON.stringify(value, (_key, v) =>
    v && typeof v === "object" && !Array.isArray(v)
      ? Object.fromEntries(
          Object.entries(v).sort(([a], [b]) => a.localeCompare(b)),
        )
      : v,
  );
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
  constructor(
    public key: string,
    public raw: string,
    reason: unknown,
  ) {
    super("Recovery journal is damaged: " + String(reason));
  }
}
// Deliberately not prefixed by "folio.recovery." so library scans only see headers.
export const entryKey = (id: string, entryId: string) =>
  `folio.recovery-entry.${id}.${entryId}`;
export const headerOf = ({ entries, ...rest }: Project): Header => ({
  ...rest,
  entryIds: entries.map((e) => e.id),
});
/** Removes a project's journal header and every journaled entry. */
export function discardJournal(storage: Storage, id: string) {
  const prefix = entryKey(id, "");
  for (const key of Object.keys(storage))
    if (key === journalKey(id) || key.startsWith(prefix))
      storage.removeItem(key);
}
/** OW-6: given only while the saved copy itself is refused for a table's grid; true when the repair can fix a copy. */
export type Repairable = (p: Project) => boolean;
/**
 * Rebuilds the project from a journal header, its journaled entries and the saved copy. With `tables` (OW-6), a copy
 * whose only fault is a table's grid that the repair can fix is let through unrepaired, so the journal is compared
 * with the stored revision first; any other fault (the whole-project kind included) is a damaged journal.
 */
function journaled(
  id: string,
  saved: Project | null,
  journal: Journal,
  tables?: Repairable,
): { project: Project; ids: string[] } | null {
  const raw = journal.getItem(journalKey(id));
  if (!raw) return null;
  const check = (project: Project) => {
    try {
      validateProject(project);
    } catch (e) {
      if (!(tables && e instanceof TableShapeError && tables(project))) throw e;
    }
  };
  try {
    const parsed = JSON.parse(raw) as JournalHeader | Project;
    // Journals written before per-entry journaling hold the whole project.
    if ("entries" in parsed) {
      if (tables) check(parsed);
      return { project: parsed, ids: [] };
    }
    const { journaled: ids, entryIds, ...header } = parsed;
    if (!Array.isArray(ids) || !Array.isArray(entryIds))
      throw new Error("Recovery journal is malformed. It has been kept.");
    const byId = new Map(saved?.entries.map((e) => [e.id, e]));
    for (const entryId of ids) {
      const data = journal.getItem(entryKey(id, entryId));
      if (data) byId.set(entryId, JSON.parse(data) as Entry);
    }
    const entries = entryIds.map((entryId) => byId.get(entryId));
    if (entries.some((e) => !e))
      throw new Error("Recovery journal is incomplete. It has been kept.");
    const project = { ...header, entries: entries as Entry[] };
    check(project);
    if (project.id !== id)
      throw new Error("Recovery journal belongs to another project.");
    return { project, ids };
  } catch (e) {
    throw new DamagedJournal(journalKey(id), raw, e);
  }
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Reads journal headers for the library; one bad journal never hides the others. */
export function scanJournals(pairs: [key: string, raw: string][]): {
  recovered: Pick<Project, "id" | "title" | "updatedAt">[];
  damaged: DamagedJournal[];
} {
  const recovered: Pick<Project, "id" | "title" | "updatedAt">[] = [];
  const damaged: DamagedJournal[] = [];
  for (const [key, raw] of pairs) {
    try {
      const parsed = JSON.parse(raw) as JournalHeader | Project;
      if ("entries" in parsed) validateProject(parsed);
      else if (
        !uuid.test(parsed.id) ||
        typeof parsed.title !== "string" ||
        !parsed.title.trim() ||
        typeof parsed.updatedAt !== "string" ||
        !Array.isArray(parsed.order) ||
        !Array.isArray(parsed.entryIds) ||
        !Array.isArray(parsed.journaled)
      )
        throw new Error("This is not a valid journal header.");
      if (key !== journalKey(parsed.id))
        throw new Error("Journal key does not match its project.");
      const { id, title, updatedAt } = parsed;
      recovered.push({ id, title, updatedAt });
    } catch (e) {
      damaged.push(new DamagedJournal(key, raw, e));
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
  const found = journaled(id, saved, journal, tables);
  if (!found) return saved;
  const candidate = found.project;
  if (!saved) return candidate;
  if (
    candidate.revision === saved.revision &&
    canonical(candidate) !== canonical(saved)
  )
    throw new RecoveryConflict(saved, candidate);
  return candidate.revision > saved.revision ? candidate : saved;
}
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
  /** The project whose save is being written right now. */
  private inflight: string | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private maxWaitTimer: ReturnType<typeof setTimeout> | undefined;
  /**
   * Per project: `journaled` is the last state written to the journal (per-keystroke
   * diffs are against it); `saved` is the last state confirmed on disk (save deltas
   * are against it; null sends everything); `dirty` holds entry ids whose journal
   * keys have not been cleared yet.
   */
  private slots = new Map<
    string,
    { journaled: Project | null; saved: Project | null; dirty: Set<string> }
  >();
  private slot(id: string) {
    let s = this.slots.get(id);
    if (!s) this.slots.set(id, (s = { journaled: null, saved: null, dirty: new Set() }));
    return s;
  }
  constructor(
    private persist: (change: Change) => Promise<void>,
    private journal: Journal,
    private status: (s: SaveStatus) => void,
  ) {}
  /** Starts a project from its on-disk copy (or null) and returns what to show, journal included. `tables`: see journaled. */
  open(id: string, saved: Project | null, tables?: Repairable): Project | null {
    const project = recover(saved, this.journal, id, tables);
    // A late edit of the project being left starts saving now, to its own project.
    if ([...this.pending.keys()].some((k) => k !== id))
      void this.flush().catch(() => {});
    // Other projects are forgotten unless they still have a save to make.
    for (const k of [...this.slots.keys()])
      if (k !== id && k !== this.inflight && !this.pending.has(k))
        this.slots.delete(k);
    this.slots.set(id, {
      saved,
      journaled: saved,
      dirty: new Set(journaled(id, saved, this.journal, tables)?.ids),
    });
    return project;
  }
  enqueue(p: Project) {
    let journalFailed = false;
    const slot = this.slot(p.id);
    const previous = slot.journaled;
    if (!previous) slot.dirty = new Set();
    this.pending.set(p.id, p);
    slot.journaled = p;
    try {
      const before = new Map(previous?.entries.map((e) => [e.id, e]));
      for (const e of p.entries)
        if (before.get(e.id) !== e) {
          this.journal.setItem(entryKey(p.id, e.id), JSON.stringify(e));
          slot.dirty.add(e.id);
        }
      const header: JournalHeader = {
        ...headerOf(p),
        journaled: [...slot.dirty],
      };
      this.journal.setItem(journalKey(p.id), JSON.stringify(header));
      this.status({ state: "pending" });
    } catch {
      journalFailed = true;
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
    if (journalFailed) void this.flush().catch(() => {});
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
    const failed = new Map<string, unknown>();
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
      this.inflight = id;
      try {
        await this.persist(change);
        slot.saved = p;
        const raw = this.journal.getItem(journalKey(p.id));
        if (raw && (JSON.parse(raw) as Header).revision === p.revision) {
          for (const entryId of slot.dirty)
            this.journal.removeItem(entryKey(p.id, entryId));
          slot.dirty.clear();
          this.journal.removeItem(journalKey(p.id));
        }
      } catch (error) {
        // Unknown disk state: the next attempt sends every entry.
        slot.saved = null;
        if (!this.pending.has(id)) this.pending.set(id, p);
        failed.set(id, error);
        this.status({ state: "error", message: String(error) });
      } finally {
        this.inflight = null;
      }
    }
    if (failed.size) {
      const [error] = failed.values();
      this.status({ state: "error", message: String(error) });
      throw error;
    }
    this.status({ state: "saved" });
  }
}
