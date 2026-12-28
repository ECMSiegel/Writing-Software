/**
 * Keeps this browser's projects in step with their files in one account's Drive (web launch plan, Contract 2).
 * Drive, the clock, the marks and the browser's projects are handed in.
 *
 * What keeps writing from being lost:
 * - a file is written over only when its head is the revision this browser last sent or received;
 * - Drive cannot be asked to write only then, so after each upload the revisions are looked at, and one that slipped
 *   in is added here as a second project; the look is owed, also over a reload, until it is done;
 * - this browser's project is only replaced by a file that was made from it, and History keeps what was there;
 * - whatever else differs is kept twice, but for this project's own older writing: an upload that was given up and
 *   lands after all.
 */
import { bundleFingerprint, type StoredBundle } from "../carry/bundle";
import { CARRY_EXTENSION, NEWER } from "../carry/manifest";
import { packCarryFile } from "../carry/pack";
import { type Unpacked, unpackCarryFile } from "../carry/unpack";
import { projectOrigin } from "../model";
import { wordsOf } from "../save-queue";
import { type Drive, type DriveFile, DriveError } from "./driveApi";
import { type Mark, MARK_PREFIX, type Marks, noteSave, readMarks, UNREADABLE_KEY, writeMarks } from "./marks";
import { CONFLICT, DAMAGED, NEWER_OPEN, NEWER_WAITS, OTHER_ACCOUNT, TRASHED } from "./words";

export type Info = {
  revision: number;
  /** Changes with everything a complete file of the project would hold: its revision and its named versions. */
  stamp: string;
  originId: string;
  title: string;
  /** It has writing that lives only in its recovery journal. */
  journal: boolean;
  /** In Recently deleted. */
  aside: boolean;
  /** The Welcome project as it was brought in. */
  untouched: boolean;
};
export const stampOf = (revision: number, versions: string[]) => `${revision}:${[...versions].sort().join(",")}`;

/** This browser's projects. */
export type Shelf = {
  /** Those in the list and those in Recently deleted. */
  ids(): Promise<string[]>;
  info(id: string): Promise<Info | null>;
  read(id: string): Promise<StoredBundle>;
  /** A second project beside what is here, or the first of its line; the one that holds just this, if there is one. */
  add(file: Unpacked): Promise<string>;
  /** Whether History would stay joined to the writing if the file took the project's place. */
  canReplace(id: string, file: Unpacked): Promise<boolean>;
  /**
   * Puts the file in the project's place, keeping what was there in History. `known` is what the project was last in
   * step with. False, with nothing replaced: it is open, has changed, or `still` said no.
   */
  replace(id: string, file: Unpacked, known: { revision: number; fp: string }, still: () => boolean): Promise<boolean>;
  /** Drive has confirmed that it holds the project at this revision. */
  confirmed(id: string, copy: { originId: string; revision: number; fp: string }): void;
};

export type ProjectState = {
  state: "waiting" | "sending" | "sent" | "conflict" | "not-in-drive" | "failed";
  at?: string;
  message?: string;
};
export type Elsewhere = { fileId: string; title: string; modifiedAt: string; bytes: number };

export type Clock = {
  now(): number;
  /** Runs `run` in `ms`; the answer calls it off. */
  after(ms: number, run: () => void): () => void;
};

export { CONFLICT, NEWER_OPEN, NEWER_WAITS, OTHER_ACCOUNT, TRASHED };

/** An upload waits this long after the last save, and between two of one project. */
const SOON_MS = 20_000;
const BIG = 20 * 1024 * 1024;
const apart = (bytes: number) => (bytes > BIG ? 5 * 60_000 : 60_000);
/** Writing with no pause goes up all the same. */
const longest = (bytes: number) => (bytes > BIG ? 5 * 60_000 : 2 * 60_000);
const retry = (tries: number) => Math.min(30_000 * 2 ** (tries - 1), 15 * 60_000);
/** How many ancestors a file remembers, shortened: enough for a computer that was away for hundreds of uploads. */
const ANCESTORS = 200;
export const short = (fp: string) => fp.slice(4, 20);
const lineage = (file: Unpacked) =>
  [...(file.manifest.basedOn ? [short(file.manifest.basedOn)] : []), ...(file.manifest.was ?? [])].slice(0, ANCESTORS);
/** What of this browser's mark follows from having just the file's writing at Drive's head. */
const linked = (drive: DriveFile, file: Unpacked): Mark => ({
  fileId: drive.id, head: drive.headRevisionId, headAt: drive.modifiedTime, fp: file.fingerprint, was: lineage(file),
});
/** Whether a revision holds what this project itself sent, or tried to send: the writing here came after it. */
const own = (mark: Mark, file: Unpacked) =>
  file.fingerprint === mark.fp || !!gaveUp(mark).given?.includes(short(file.fingerprint));
/** An upload that nobody waits for any longer. It can still land. */
const gaveUp = ({ sending, ...mark }: Mark): Mark =>
  sending ? { ...mark, given: [...new Set([short(sending.fp), ...(mark.given ?? [])])].slice(0, 20) } : mark;
const ancestors = (mark: Mark) =>
  [...new Set([...(mark.fp ? [short(mark.fp)] : []), ...(mark.given ?? []), ...(mark.was ?? [])])].slice(0, ANCESTORS);
const propertyOf = (originId: string) => originId.slice(0, 100);
const titleOf = (name: string) => (name.endsWith(CARRY_EXTENSION) ? name.slice(0, -CARRY_EXTENSION.length) : name);

/** Thrown after `stop`: whatever was under way goes no further. */
class Stopped extends Error {}

export type EngineOptions = {
  drive: Drive;
  shelf: Shelf;
  kv: Storage;
  clock: Clock;
  account: string;
  /** `looked`: Drive and every project here have been gone through at least once. */
  publish(projects: Record<string, ProjectState>, elsewhere: Elsewhere[], looked: boolean): void;
  /** A project here was added or replaced; `kept`: one was kept twice. */
  changed?(kept?: { id: string; copy: string }): void;
  /** Drive wants the writer to sign in again. */
  lost(): void;
  /** Whether the page is hidden: nothing then waits. */
  hidden(): boolean;
};

export type Engine = ReturnType<typeof createEngine>;

export function createEngine(o: EngineOptions) {
  const { drive, shelf, kv, clock, account } = o;
  const states: Record<string, ProjectState> = {};
  /** The project files last listed, and those this browser has no project for. */
  let files: DriveFile[] = [];
  let elsewhere: Elsewhere[] = [];
  const lanes = new Map<string, Promise<unknown>>();
  const due = new Map<string, number>();
  const since = new Map<string, number>();
  const tries = new Map<string, number>();
  /** How many saves of each project have been told of. */
  const saves = new Map<string, number>();
  /** Files that are no project files, with the head they had: not offered to be opened. */
  let unreadable: Record<string, string> = {};
  try {
    unreadable = { ...JSON.parse(kv.getItem(UNREADABLE_KEY) ?? "{}") };
  } catch {
    // As if none were known.
  }
  let listTries = 0;
  let looked = false;
  let cancel: (() => void) | null = null;
  let cancelList: (() => void) | null = null;
  let pumping: Promise<void> | null = null;
  /** While a project is being added it has no mark yet, and must not be sent as a new one. */
  let adding = 0;
  let stopped = false;

  const alive = () => {
    if (stopped) throw new Stopped();
  };
  const publish = () => {
    if (!stopped) o.publish({ ...states }, elsewhere, looked);
  };
  const say = (id: string, state: ProjectState | null) => {
    if (state) states[id] = state;
    else delete states[id];
    publish();
  };

  const markOf = (id: string): Mark | undefined => readMarks(kv, id)[account];
  const keep = (id: string, mark: Mark) => {
    alive();
    writeMarks(kv, id, { ...readMarks(kv, id), [account]: mark });
  };
  /** A project seen while this account is signed in is this account's. */
  const claim = (id: string): Marks => {
    const marks = readMarks(kv, id);
    if (!Object.keys(marks).length) keep(id, {});
    return readMarks(kv, id);
  };
  const sentState = (mark: Mark): ProjectState => ({
    state: mark.conflict ? "conflict" : "sent",
    ...(mark.sentAt !== undefined && { at: new Date(mark.sentAt).toISOString() }),
    ...(mark.conflict && { message: CONFLICT }),
  });
  /** "Sent" is not said over a save that landed while it was being made sure. */
  const sayKept = (id: string, mark: Mark, before: number | undefined) =>
    say(id, saves.get(id) === before ? sentState(mark) : { state: "waiting" });
  const forElsewhere = (fileId: string) => {
    elsewhere = elsewhere.filter((e) => e.fileId !== fileId);
    publish();
  };

  /** One thing at a time for each project. */
  function lane<T>(id: string, work: () => Promise<T>): Promise<T> {
    const next = (lanes.get(id) ?? Promise.resolve()).then(() => {
      alive();
      return work();
    });
    lanes.set(id, next.catch(() => {}));
    return next;
  }

  const readFile = async (fileId: string, revision: string) => unpackCarryFile(await drive.revision(fileId, revision));
  /** Null for a revision that is not a project file: it stays in Drive and there is nothing to add. */
  async function readRevision(fileId: string, revision: string): Promise<Unpacked | null> {
    const bytes = await drive.revision(fileId, revision);
    try {
      return await unpackCarryFile(bytes);
    } catch (e) {
      // Of a newer app: it is owed until this one is updated.
      if (wordsOf(e) === NEWER) throw e;
      return null;
    }
  }

  async function add(file: Unpacked): Promise<string> {
    alive();
    adding += 1;
    try {
      return await shelf.add(file);
    } finally {
      adding -= 1;
      schedule();
    }
  }
  /** Writing found in Drive that this browser may not have: kept here as a project of its own, to be sent as one. */
  async function keepHere(from: string, file: Unpacked): Promise<string> {
    const other = await add(file);
    if (other !== from) o.changed?.({ id: from, copy: other });
    claim(other);
    due.set(other, clock.now() + (o.hidden() ? 0 : SOON_MS));
    return other;
  }

  /** After an upload: a revision between the one this browser knew and its own was written over unseen. */
  async function slipped(id: string, mark: Mark, sent: { from?: string; fromAt?: string; fp: string }, mine: DriveFile): Promise<boolean> {
    const fileId = mine.id;
    let found = false;
    const all = await drive.revisions(fileId);
    const at = (id?: string) => all.find((r) => r.id === id)?.modifiedTime;
    const low = at(sent.from) ?? sent.fromAt ?? "";
    const high = at(mine.headRevisionId) ?? mine.modifiedTime;
    for (const r of all) {
      if (r.id === sent.from || r.id === mine.headRevisionId || r.modifiedTime < low || r.modifiedTime > high) continue;
      const file = await readRevision(fileId, r.id);
      if (!file || file.fingerprint === sent.fp || own(mark, file)) continue;
      await keepHere(id, file);
      found = true;
    }
    return found;
  }

  /** An upload whose end was not seen: whether it landed, and what it wrote over. */
  async function recover(id: string, mark: Mark): Promise<void> {
    const sent = mark.sending!;
    const fileId = mark.fileId!;
    const now = await drive.get(fileId);
    // Not landed, or not yet: a request can outlive its tab. It stays owed until a later upload takes its place.
    if (now ? now.headRevisionId === sent.from : !sent.from) return;
    if (now) {
      const all = await drive.revisions(fileId);
      const low = all.find((r) => r.id === sent.from)?.modifiedTime ?? sent.fromAt ?? "";
      const after = all.filter((r) => r.id !== sent.from && r.modifiedTime >= low)
        .sort((a, b) => a.modifiedTime.localeCompare(b.modifiedTime));
      const before: Unpacked[] = [];
      for (const r of after) {
        const file = await readRevision(fileId, r.id);
        if (!file) continue;
        if (file.fingerprint !== sent.fp) {
          if (!own(mark, file)) before.push(file);
          continue;
        }
        // It landed. What came before it was written over; what came after is met as any newer head is.
        for (const unseen of before) await keepHere(id, unseen);
        keep(id, {
          fileId, head: r.id, headAt: r.modifiedTime, fp: sent.fp, was: sent.was, revision: sent.revision,
          stamp: sent.stamp, sentAt: clock.now(), given: mark.given, ...((mark.conflict || before.length) && { conflict: true }),
        });
        return;
      }
    }
    keep(id, gaveUp(mark));
  }

  /**
   * Changed here and in Drive, or no telling how they belong together: both are kept, each in a file of its own.
   * False: it turned out that this project holds what the file does.
   */
  async function keepBoth(id: string, now: DriveFile, file: Unpacked): Promise<boolean> {
    const other = await keepHere(id, file);
    if (other === id) return false;
    if (!markOf(other)?.fileId) {
      const info = (await shelf.info(other))!;
      // The file is the other's from now on, and so is what may still land in it.
      keep(other, { ...linked(now, file), revision: info.revision, stamp: info.stamp, given: gaveUp(markOf(id)!).given });
      say(other, { state: "sent" });
      forElsewhere(now.id);
    }
    // Only after the other has it: a stop in between leaves both here all the same.
    keep(id, { conflict: true });
    return true;
  }

  /** Drive's head is not the one this browser knows. True: nothing is to be sent now. */
  async function moved(id: string, mark: Mark, now: DriveFile, open: boolean, still: () => boolean): Promise<boolean> {
    const before = saves.get(id);
    const info = (await shelf.info(id))!;
    const changed = info.revision !== mark.revision;
    if (!open && !changed && mark.newer === now.headRevisionId) {
      say(id, { state: "waiting", message: NEWER_WAITS });
      return true;
    }
    const file = await readRevision(now.id, now.headRevisionId);
    if (!file) {
      keep(id, { ...mark, gone: true, damaged: now.headRevisionId });
      say(id, { state: "not-in-drive", message: DAMAGED });
      return true;
    }
    const bundle = await shelf.read(id);
    const link = (revision: number, stamp: string) => {
      keep(id, { ...linked(now, file), revision, stamp, sentAt: clock.now(), given: gaveUp(mark).given });
      shelf.confirmed(id, { originId: info.originId, revision, fp: file.fingerprint });
      sayKept(id, markOf(id)!, before);
    };
    if ((await bundleFingerprint(bundle)) === file.fingerprint) {
      link(bundle.project.revision, info.stamp);
      return true;
    }
    const descends = !!mark.fp && lineage(file).includes(short(mark.fp)) && (await shelf.canReplace(id, file));
    if (!changed && descends) {
      const seen = { ...file, manifest: { ...file.manifest, basedOn: mark.fp } };
      if (open && !info.journal && (await shelf.replace(id, seen, { revision: mark.revision!, fp: mark.fp! }, still))) {
        const after = (await shelf.info(id))!;
        link(after.revision, after.stamp);
        o.changed?.();
        // The replace's own save is no writing of the writer's.
        say(id, sentState(markOf(id)!));
        return true;
      }
      keep(id, { ...mark, newer: now.headRevisionId });
      say(id, open ? { state: "conflict", message: NEWER_OPEN } : { state: "waiting", message: NEWER_WAITS });
      return true;
    }
    // At an opening nothing more is done: the next upload sees to it.
    if (open) return true;
    if (own(mark, file)) {
      // Another computer's writing may lie under it. What is here goes over it, whether it had been sent or not.
      const unseen = await slipped(id, mark, { from: mark.head, fromAt: mark.headAt, fp: file.fingerprint }, now);
      keep(id, {
        ...mark, head: now.headRevisionId, headAt: now.modifiedTime, fp: file.fingerprint, was: ancestors(mark),
        revision: undefined, stamp: undefined, newer: undefined, ...(unseen && { conflict: true }),
      });
      return false;
    }
    if (!changed && info.journal) {
      say(id, { state: "waiting", message: NEWER_WAITS });
      return true;
    }
    if (await keepBoth(id, now, file)) return false;
    link(bundle.project.revision, info.stamp);
    return true;
  }

  /** A file in Drive that holds just this project, sent from here or from another computer, is taken as its own. */
  async function adopt(id: string, info: Info): Promise<void> {
    const taken = new Set((await shelf.ids()).map((other) => markOf(other)?.fileId));
    const here = files.filter((f) => f.appProperties?.originId === propertyOf(info.originId) && !taken.has(f.id));
    if (!here.length) return;
    const bundle = await shelf.read(id);
    const fp = await bundleFingerprint(bundle);
    for (const found of here) {
      if (found.appProperties?.fp !== fp) continue;
      const file = await readRevision(found.id, found.headRevisionId);
      // What the file says of itself is not believed.
      if (file?.fingerprint !== fp) continue;
      keep(id, { ...linked(found, file), revision: bundle.project.revision, stamp: info.stamp, sentAt: clock.now() });
      shelf.confirmed(id, { originId: info.originId, revision: bundle.project.revision, fp });
      forElsewhere(found.id);
      return;
    }
  }

  /** A folder chosen while a first upload was on its way: the new file goes there too. */
  async function follow(made: DriveFile, from: string): Promise<void> {
    try {
      const [chosen] = await drive.folders();
      if (chosen?.appProperties.at && chosen.id !== from)
        await drive.move({ id: made.id, parents: [from], modifiedTime: made.modifiedTime }, chosen.id);
    } catch {
      // It was sent, and is found wherever it is.
    }
  }

  async function send(id: string, owed: Mark): Promise<void> {
    const mark = gaveUp(owed);
    const before = saves.get(id);
    const bundle = await shelf.read(id);
    const fp = await bundleFingerprint(bundle);
    const { revision } = bundle.project;
    const stamp = stampOf(revision, bundle.versions.map((v) => v.key));
    if (mark.head && fp === mark.fp) {
      keep(id, { ...mark, revision, stamp, newer: undefined });
      since.delete(id);
      sayKept(id, mark, before);
      return;
    }
    say(id, { state: "sending" });
    const was = ancestors(mark);
    const bytes = await packCarryFile(bundle, { basedOn: mark.fp, was });
    const create = !mark.head;
    const fileId = mark.fileId ?? (await drive.newId());
    const originId = projectOrigin(bundle.project);
    const { title } = bundle.project;
    const folder = create ? await drive.folder() : null;
    const meta = {
      name: title + CARRY_EXTENSION,
      appProperties: { ws: "project", originId: propertyOf(originId), fp },
      ...(folder && { parents: [folder] }),
    };
    const sending = { from: mark.head, fromAt: mark.headAt, fp, was, revision, stamp };
    // Noted before Drive is asked to change anything.
    keep(id, { ...mark, fileId, sending });
    const made = await drive.upload(fileId, meta, bytes, create);
    const unseen = await slipped(id, mark, sending, made);
    const next: Mark = {
      fileId, head: made.headRevisionId, headAt: made.modifiedTime, fp, was, revision, stamp,
      sentAt: clock.now(), bytes: bytes.length, given: mark.given, ...((unseen || (create && mark.conflict)) && { conflict: true }),
    };
    keep(id, next);
    shelf.confirmed(id, { originId, revision, fp });
    forElsewhere(fileId);
    since.delete(id);
    sayKept(id, next, before);
    if (folder) await follow(made, folder);
    // Written on while it was going up.
    const info = await shelf.info(id);
    if (info && info.stamp !== stamp) touched(id);
  }

  /** Brings one project and its file into step, as far as that is safe now. */
  async function evaluate(id: string, open = false, still: () => boolean = () => true): Promise<void> {
    const before = saves.get(id);
    let info = await shelf.info(id);
    alive();
    if (!info || info.aside || info.untouched) {
      // The look that is owed stays owed, whatever became of the project.
      if (markOf(id)?.sending) await recover(id, markOf(id)!);
      say(id, null);
      return;
    }
    if (!claim(id)[account]) {
      say(id, { state: "not-in-drive", message: OTHER_ACCOUNT });
      return;
    }
    if (markOf(id)!.sending) await recover(id, markOf(id)!);
    let mark = markOf(id)!;
    if (mark.fileId) {
      const now = await drive.get(mark.fileId);
      if (now?.trashed || (!now && mark.head)) {
        keep(id, { ...mark, gone: true });
        say(id, { state: "not-in-drive", message: TRASHED });
        return;
      }
      if (mark.damaged && mark.damaged === now?.headRevisionId) {
        say(id, { state: "not-in-drive", message: DAMAGED });
        return;
      }
      if (mark.gone) keep(id, (mark = { ...mark, gone: undefined, damaged: undefined }));
      if (now && now.headRevisionId !== mark.head) {
        if (await moved(id, mark, now, open, still)) return;
        mark = markOf(id)!;
      }
    } else if (!open) {
      await adopt(id, info);
      mark = markOf(id)!;
    }
    if (open) return;
    info = (await shelf.info(id))!;
    if (mark.head && info.stamp === mark.stamp) {
      since.delete(id);
      sayKept(id, mark, before);
      return;
    }
    await send(id, mark);
  }

  function failed(id: string, e: unknown): void {
    if (e instanceof Stopped || stopped) return;
    if (e instanceof DriveError && e.kind === "auth") {
      stop();
      o.lost();
      return;
    }
    const count = (tries.get(id) ?? 0) + 1;
    tries.set(id, count);
    due.set(id, clock.now() + retry(count));
    say(id, { state: "failed", message: wordsOf(e) });
  }

  const run = (id: string) =>
    lane(id, () => evaluate(id)).then(() => void tries.delete(id), (e) => failed(id, e));

  function schedule(): void {
    cancel?.();
    cancel = null;
    if (stopped || pumping || adding || !due.size) return;
    cancel = clock.after(Math.max(0, Math.min(...due.values()) - clock.now()), () => void pump());
  }

  /** Sends what is due, one project after another. */
  function pump(): Promise<void> {
    if (pumping) return pumping;
    pumping = (async () => {
      while (!stopped && !adding) {
        const next = [...due].filter(([, at]) => at <= clock.now()).sort((a, b) => a[1] - b[1])[0];
        if (!next) break;
        due.delete(next[0]);
        await run(next[0]);
      }
    })().finally(() => {
      pumping = null;
      schedule();
    });
    schedule();
    return pumping;
  }

  /** A save of this project has landed in the browser. */
  function touched(id: string, made = false): void {
    if (stopped) return;
    saves.set(id, (saves.get(id) ?? 0) + 1);
    try {
      noteSave(kv, id, account, made);
      if (!markOf(id)) return;
      const now = clock.now();
      const first = since.get(id) ?? now;
      since.set(id, first);
      const { bytes = 0, sentAt, gone } = markOf(id)!;
      if (gone) return;
      const soon = Math.min(now + SOON_MS, first + longest(bytes));
      const spaced = sentAt === undefined ? now : Math.min(sentAt, now) + apart(bytes);
      const held = tries.has(id) ? (due.get(id) ?? now) : now;
      due.set(id, o.hidden() ? now : Math.max(soon, spaced, held));
      // Said from the save on, also of a new project; an upload under way and a trouble say more, and stay.
      const was = states[id];
      if (!was || was.state === "sent" || was.state === "conflict" || (was.state === "waiting" && was.message))
        say(id, { state: "waiting" });
      schedule();
    } catch (e) {
      failed(id, e);
    }
  }

  function otherProjects(known: string[]): void {
    const taken = new Set(known.map((id) => markOf(id)?.fileId));
    elsewhere = files.filter((f) => !taken.has(f.id) && unreadable[f.id] !== f.headRevisionId).map((f) =>
      ({ fileId: f.id, title: titleOf(f.name), modifiedAt: f.modifiedTime, bytes: Number(f.size ?? 0) }));
    looked = true;
    publish();
  }

  /** Looks at Drive and at every project here. `force`: the writer asked, so nothing waits its turn. */
  async function check(force = false): Promise<void> {
    if (stopped) return;
    cancelList?.();
    cancelList = null;
    try {
      files = await drive.list();
      alive();
      const known = await shelf.ids();
      const now = clock.now();
      for (const id of known) {
        const before = saves.get(id);
        const info = await shelf.info(id);
        alive();
        if (!info || info.aside || info.untouched) {
          say(id, null);
          if (markOf(id)?.sending) due.set(id, now);
          continue;
        }
        if (!claim(id)[account]) {
          say(id, { state: "not-in-drive", message: OTHER_ACCOUNT });
          continue;
        }
        const mark = markOf(id)!;
        const file = mark.fileId ? files.find((f) => f.id === mark.fileId) : undefined;
        if (mark.head && !mark.sending && !mark.gone && file?.headRevisionId === mark.head && info.stamp === mark.stamp) {
          sayKept(id, mark, before);
          continue;
        }
        if (!states[id]) say(id, { state: mark.gone ? "not-in-drive" : "waiting", ...(mark.gone && { message: mark.damaged ? DAMAGED : TRASHED }) });
        const spaced = mark.sentAt === undefined || info.stamp === mark.stamp ? now : Math.min(mark.sentAt, now) + apart(mark.bytes ?? 0);
        const held = tries.has(id) ? (due.get(id) ?? now) : now;
        due.set(id, force ? now : Math.max(now, spaced, held));
      }
      // Projects erased here: their files stay in Drive, listed with the others once nothing is owed.
      for (const key of Array.from({ length: kv.length }, (_, i) => kv.key(i)!)) {
        const id = key.startsWith(MARK_PREFIX) ? key.slice(MARK_PREFIX.length) : null;
        // Asked again: one may have been added since the list was made.
        if (!id || known.includes(id) || (await shelf.info(id))) continue;
        say(id, null);
        if (markOf(id)?.sending) due.set(id, now);
        else if (!Object.values(readMarks(kv, id)).some((m) => m.sending)) kv.removeItem(key);
      }
      otherProjects(known);
      listTries = 0;
    } catch (e) {
      if (e instanceof Stopped || stopped) return;
      if (e instanceof DriveError && e.kind === "auth") {
        stop();
        o.lost();
        return;
      }
      cancelList = clock.after(retry(++listTries), () => void check());
    }
    await pump();
  }

  function stop(): void {
    stopped = true;
    cancel?.();
    cancelList?.();
  }

  return {
    check,
    touched,
    stop,
    /** The connection is back: nothing waits out a failure. */
    online(): Promise<void> {
      tries.clear();
      return check();
    },
    /** Sends what waits, without waiting for its turn. */
    async hidden(): Promise<void> {
      for (const id of due.keys()) if (!tries.has(id)) due.set(id, clock.now());
      await pump();
    },
    async syncNow(): Promise<void> {
      tries.clear();
      due.clear();
      await check(true);
    },
    /** Before a project is opened: a newer file comes first, if it is here within `ms`. */
    async beforeOpen(id: string, ms = 4_000): Promise<void> {
      const mark = markOf(id);
      if (stopped || !mark?.head || mark.sending || mark.gone) return;
      if ((await shelf.info(id))?.revision !== mark.revision) return;
      let late = false;
      let replacing = false;
      const still = () => (replacing = !late);
      const work = lane(id, () => evaluate(id, true, still)).catch((e) => {
        if (e instanceof DriveError && e.kind === "auth") failed(id, e);
      });
      let off = () => {};
      await Promise.race([work, new Promise<void>((done) => (off = clock.after(ms, done)))]);
      off();
      late = true;
      // A replace that has begun is finished first, or the project would be read half before it.
      if (replacing) await work;
      // What was not dealt with here goes the usual way.
      if (!due.has(id)) due.set(id, clock.now() + SOON_MS);
      schedule();
    },
    /** Brings a project that is in Drive into this browser, and answers its id. */
    openFromDrive(fileId: string): Promise<string> {
      return lane(fileId, async () => {
        const now = await drive.get(fileId);
        if (!now || now.trashed) throw new Error("That project is no longer in Google Drive.");
        const file = await readFile(fileId, now.headRevisionId).catch((e) => {
          // From the next look on it is not listed.
          if (!(e instanceof DriveError) && wordsOf(e) !== NEWER) unreadable[fileId] = now.headRevisionId;
          throw e;
        });
        adding += 1;
        try {
          const id = await add(file);
          claim(id);
          if (!markOf(id)?.fileId) {
            const info = (await shelf.info(id))!;
            keep(id, { ...linked(now, file), revision: info.revision, stamp: info.stamp, sentAt: clock.now() });
            say(id, sentState(markOf(id)!));
          }
          forElsewhere(fileId);
          o.changed?.();
          return id;
        } finally {
          adding -= 1;
          schedule();
        }
      });
    },
    /** Puts a project that is not in this Drive into it. */
    async putBack(id: string): Promise<void> {
      await lane(id, async () => {
        const mark = markOf(id) ?? {};
        const now = mark.fileId ? await drive.get(mark.fileId) : null;
        if (now?.trashed) await drive.untrash(now.id);
        if (now && mark.damaged) {
          unreadable[now.id] = mark.damaged;
          kv.setItem(UNREADABLE_KEY, JSON.stringify(unreadable));
        }
        // Deleted for good, or no longer a project file: a new one.
        keep(id, now && !mark.damaged ? { ...mark, gone: undefined } : {});
        say(id, { state: "waiting" });
      });
      tries.delete(id);
      due.delete(id);
      await run(id);
      schedule();
    },
  };
}
