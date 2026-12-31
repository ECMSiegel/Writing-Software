/**
 * For this folder's tests: browsers, each with its own projects and local storage, over one stand-in Drive. Every
 * request waits until the test answers it, or cuts it. The carry code and the engine are the real ones; only the web
 * store is in memory. A test file mocks `home()` and `saveGate` with `current()`.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { vi } from "vitest";
import { fakeDrive, tokenFor } from "../../tests-web/fakeDrive";
import { newProject, type Project, type Version } from "../model";
import type { CompleteBundle, StoreHome } from "../storeHomes/types";
import { driveApi } from "./driveApi";
import { noteSave } from "./marks";
import { webShelf } from "./shelf";
import { type Clock, createEngine, type Elsewhere, type Engine, type ProjectState } from "./sync";

export const EMAIL = "writer@example.com";

export class MemStorage implements Storage {
  data = new Map<string, string>();
  full = false;
  get length() { return this.data.size; }
  key(i: number) { return [...this.data.keys()][i] ?? null; }
  keys() { return [...this.data.keys()]; }
  getItem(k: string) { return this.data.get(k) ?? null; }
  setItem(k: string, v: string) {
    if (this.full) throw new DOMException("full", "QuotaExceededError");
    this.data.set(k, v);
  }
  removeItem(k: string) { this.data.delete(k); }
  clear() { this.data.clear(); }
}

type Version_ = { key: string; name: string; createdAt: string; project: Project };
export type Stored = { project: Project; versions: Version_[]; files: CompleteBundle["files"]; aside?: string };

/** One for all worlds: each new one stays on the list Node copies into every promise. */
const CONTEXT = new AsyncLocalStorage<Browser>();

export class Browser {
  storage = new MemStorage();
  projects = new Map<string, Stored>();
  open = new Set<string>();
  timers = new Set<{ at: number; run(): void }>();
  engine: Engine | null = null;
  account = EMAIL;
  states: Record<string, ProjectState> = {};
  elsewhere: Elsewhere[] = [];
  goneThrough = false;
  /** What the engine told of projects added or replaced here. */
  changes: ({ id: string; copy: string } | undefined)[] = [];
  /** Moves at a reload: what the page before asked for is then never answered. */
  life = 0;
  lostSignIn = 0;
  held = false;
  /** What the browser has downloaded or sent, and the head it was last told of for each file. */
  seen = new Set<string>();
  looked = new Map<string, string>();
  home: StoreHome;
  clock: Clock;

  constructor(readonly name: string, readonly world: World, public skew = 0) {
    this.home = memoryHome(this);
    this.clock = {
      now: () => world.time + this.skew,
      after: (ms, run) => {
        const timer = { at: world.time + ms, run };
        this.timers.add(timer);
        return () => void this.timers.delete(timer);
      },
    };
  }

  in<T>(work: () => T): T {
    return this.world.context.run(this, work);
  }

  signIn(account = EMAIL): Promise<void> {
    this.account = account;
    this.engine?.stop();
    const engine: Engine = createEngine({
      drive: driveApi(async () => tokenFor(account), this.world.fetchOf(this)),
      shelf: webShelf,
      kv: this.storage,
      clock: this.clock,
      account,
      publish: (projects, elsewhere, looked) => {
        if (this.engine !== engine) return;
        this.states = projects;
        this.elsewhere = elsewhere;
        this.goneThrough = looked;
      },
      changed: (kept) => void this.changes.push(kept),
      lost: () => void this.lostSignIn++,
      hidden: () => false,
    });
    this.engine = engine;
    this.states = {};
    this.goneThrough = false;
    return this.in(() => engine.check());
  }
  signOut(): void {
    this.engine?.stop();
    this.engine = null;
    this.states = {};
    this.elsewhere = [];
  }
  /** The tab is closed, in the middle of whatever it was doing, and opened again. */
  reload(): Promise<void> {
    this.life += 1;
    this.timers.clear();
    this.open.clear();
    const signedIn = !!this.engine;
    this.signOut();
    return signedIn ? this.signIn(this.account) : Promise.resolve();
  }

  stored(id: string, made = false): void {
    if (this.engine) this.engine.touched(id, made);
    else noteSave(this.storage, id, null, made);
  }

  create(title: string): string {
    const project = newProject(title);
    write(project.entries[0], "");
    this.projects.set(project.id, { project, versions: [], files: [] });
    this.in(() => this.stored(project.id, true));
    return project.id;
  }
  /** Adds words to the first section and saves. */
  write(id: string, words: string): void {
    const project = structuredClone(this.projects.get(id)!.project);
    write(project.entries[0], `${project.entries[0].text} ${words}`.trim());
    project.revision += 1;
    this.projects.get(id)!.project = project;
    this.in(() => this.stored(id));
  }
  snapshot(id: string, name: string): Promise<string> {
    return this.in(() => this.home.snapshot(id, name));
  }
  text(id: string): string {
    return this.projects.get(id)!.project.entries[0].text;
  }
  /** Every word this browser can reach: projects, also set aside, and their History. */
  words(): string {
    return [...this.projects.values()]
      .flatMap((s) => [s.project, ...s.versions.map((v) => v.project)])
      .flatMap((p) => p.entries.map((e) => e.text))
      .join(" ");
  }
  byTitle(title: string): string[] {
    return [...this.projects.values()].filter((s) => s.project.title === title).map((s) => s.project.id);
  }
}

function write(entry: Project["entries"][number], text: string): void {
  entry.text = text;
  entry.content = { type: "doc", content: [{ type: "paragraph", ...(text && { content: [{ type: "text", text }] }) }] };
}

/** As much of the web store as the shelf and the carry code use, with its rules for a replace. */
function memoryHome(b: Browser): StoreHome {
  const of = (id: string) => b.projects.get(id);
  const rows = (aside: boolean) => [...b.projects.values()].filter((s) => !!s.aside === aside);
  const home: Partial<StoreHome> = {
    kind: "web",
    list: async () => ({
      projects: rows(false).map(({ project: p }) => ({ id: p.id, title: p.title, updatedAt: p.updatedAt })),
      damaged: [],
    }),
    listAside: async () => ({
      items: rows(true).map(({ project: p, aside }) => ({ id: p.id, title: p.title, deletedAt: aside!, wordCount: 0, revision: p.revision })),
      unreadable: 0,
    }),
    loadRaw: async (id) => structuredClone(of(id)?.project ?? null),
    versions: async (id) => (of(id)?.versions ?? []).map((v): Version => ({ id: v.key, name: v.name, createdAt: v.createdAt })),
    version: async (id, key) => structuredClone(of(id)!.versions.find((v) => v.key === key)!.project),
    readWhole: async (id) => (of(id) ? structuredClone(of(id)!) : null),
    snapshot: async (id, name) => {
      const key = crypto.randomUUID();
      of(id)!.versions.unshift({ key, name, createdAt: new Date(b.world.time).toISOString(), project: structuredClone(of(id)!.project) });
      b.stored(id);
      return key;
    },
    importComplete: async ({ mode, project, versions, files }) => {
      const old = of(project.id);
      if (mode.kind === "create" ? old : !old || old.aside || old.project.revision !== mode.expectRevision)
        throw new Error("This project changed while the file was being brought in. Nothing was replaced.");
      b.projects.set(project.id, structuredClone({
        project,
        versions: [...versions, ...(old?.versions ?? [])],
        files: [...(old?.files ?? []), ...files],
      }));
      b.stored(project.id, mode.kind === "create");
      return { revision: project.revision };
    },
    readAsset: async (id, asset) => of(id)?.files.find((f) => f.id === asset) ?? null,
  };
  return home as StoreHome;
}

export type Pending = { browser: Browser; life: number; url: string; method: string; answer(how: Outcome): void };
/** `lost`: it never reached Drive. `unanswered`: it did, and the answer was lost. `late`: it lands after that. */
export type Outcome = "ok" | "lost" | "unanswered" | "late" | "500";

export class World {
  time = Date.parse("2026-01-01T00:00:00Z");
  context = CONTEXT;
  pending: Pending[] = [];
  late: (() => void)[] = [];
  /** Writes over a head its browser had not seen, against the card's first rule. */
  unseen: string[] = [];
  /** Heads written over by a request that landed after its browser had given it up. */
  buried = new Set<string>();
  private landingLate = false;
  private moves = 0;
  drive = fakeDrive({
    looked: (who, file) => this.browser(who).looked.set(file.id, file.revisions.at(-1)?.id ?? ""),
    read: (who, revision) => this.browser(who).seen.add(revision),
    wrote: (who, file, over) => {
      const b = this.browser(who);
      // Over the head it was last told of, which it must have had; a later one slipped in, and is looked for after.
      const looked = b.looked.get(file.id);
      if (over && !this.landingLate && (!looked || !b.seen.has(looked)))
        this.unseen.push(`${who} wrote over ${over} of ${file.id}; it was last told of ${looked ?? "none"} and never had it`);
      if (over && this.landingLate) this.buried.add(over);
      b.seen.add(file.revisions.at(-1)!.id);
    },
  }, () => this.time);
  browsers: Browser[] = [];

  add(name: string, skew = 0): Browser {
    const b = new Browser(name, this, skew);
    this.browsers.push(b);
    return b;
  }
  private browser(name: string): Browser {
    return this.browsers.find((b) => b.name === name)!;
  }
  current(): Browser {
    const b = this.context.getStore();
    if (!b) throw new Error("Outside a browser");
    return b;
  }

  fetchOf(browser: Browser): typeof fetch {
    const real = this.drive.fetcher(browser.name);
    const life = browser.life;
    return (input, init = {}) =>
      new Promise((resolve, reject) => {
        // A page that is gone asks nothing.
        if (life !== browser.life) return;
        this.moves += 1;
        const send = () => real(input, init);
        this.pending.push({
          browser, life, url: String(input), method: init.method ?? "GET",
          answer: (how) => {
            this.moves += 1;
            this.time += 1_000;
            const lost = () => reject(new TypeError("Failed to fetch"));
            if (how === "lost") return lost();
            if (how === "500") return resolve(new Response("{}", { status: 500 }));
            if (how === "late") {
              this.late.push(() => {
                this.landingLate = true;
                void send();
                this.landingLate = false;
              });
              return lost();
            }
            const answer = send();
            if (how === "unanswered") void answer.then(lost);
            else void answer.then(resolve, reject);
          },
        });
      });
  }

  /** Waits until every browser is at rest: nothing more is asked for, here or by the zip library's own ticks. */
  async settle(): Promise<void> {
    // A large file is packed over many ticks with nothing to see: a browser that says it is sending is not at rest.
    const packing = () => this.browsers.some((b) =>
      !this.pending.some((p) => p.browser === b) && Object.values(b.states).some((s) => s.state === "sending"));
    for (let quiet = 0, seen = -1, ticks = 0; quiet < 60; quiet++) {
      if (seen !== this.moves || (ticks++ < 100_000 && packing())) {
        seen = this.moves;
        quiet = 0;
      }
      await new Promise((tick) => setImmediate(tick));
    }
    this.pending = this.pending.filter((p) => p.life === p.browser.life);
  }

  /** Answers requests until none is left; `how` may cut them. */
  async drain(how: (p: Pending) => Outcome = () => "ok"): Promise<void> {
    await this.settle();
    for (let guard = 0; this.pending.length; guard++) {
      if (guard > 2_000) throw new Error("The requests do not end.");
      const [next] = this.pending.splice(0, 1);
      next.answer(how(next));
      await this.settle();
    }
  }

  /** Time passes and what was due runs. */
  async later(ms: number, how?: (p: Pending) => Outcome): Promise<void> {
    this.time += ms;
    for (const b of this.browsers)
      for (const timer of [...b.timers])
        if (timer.at <= this.time && b.timers.delete(timer)) b.in(() => timer.run());
    await this.drain(how);
  }

  async run<T>(b: Browser, work: () => Promise<T>, how?: (p: Pending) => Outcome): Promise<T> {
    let failed: unknown;
    let answer: T;
    let done = false;
    b.in(work).then((value) => ((answer = value), (done = true)), (e) => ((failed = e), (done = true)));
    await this.drain(how);
    if (failed) throw failed;
    if (!done) throw new Error("It did not finish.");
    return answer!;
  }
}

/** Hashes that answer at once and ids from a seed, so that a seed gives the same run again. */
export function steady(seed: () => number): () => void {
  const digest = vi.spyOn(crypto.subtle, "digest").mockImplementation(async (_name, data) => {
    const hash = createHash("sha256").update(data as Uint8Array).digest();
    return hash.buffer.slice(hash.byteOffset, hash.byteOffset + hash.byteLength) as ArrayBuffer;
  });
  const uuid = vi.spyOn(crypto, "randomUUID").mockImplementation(() => {
    const hex = () => Math.floor(seed() * 16).toString(16);
    const part = (n: number) => Array.from({ length: n }, hex).join("");
    return `${part(8)}-${part(4)}-4${part(3)}-8${part(3)}-${part(12)}`;
  });
  return () => {
    digest.mockRestore();
    uuid.mockRestore();
  };
}

export function random(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
