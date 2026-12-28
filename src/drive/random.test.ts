/**
 * Two browsers over one stand-in Drive do what comes to mind: write, keep versions, open and close, reload in the
 * middle of anything, sign out and in, put files in Drive's trash, and clear a browser that says all is sent, while
 * requests are answered in any order, cut before or after Drive had them, or land late. Then all is left to settle,
 * Drive forgets every old revision, and:
 *  - every word ever saved is in a project or a version of a browser, or in the head of a file in Drive;
 *  - no file was written over a head that the writing browser had never had;
 *  - nothing is left waiting.
 * A failure names its seed: DRIVE_SEED=<n> npx vitest run src/drive/random.test.ts
 */
import { expect, it, vi } from "vitest";
import { unpackCarryFile } from "../carry/unpack";
import { NEWER_OPEN } from "./sync";
import { type Browser, EMAIL, type Outcome, random, steady, World } from "./testWorld";

const at = vi.hoisted(() => ({ world: null as null | import("./testWorld").World }));
vi.mock("../storeHomes/home", () => ({ home: () => at.world!.current().home }));
vi.mock("../app/saveGate", () => ({
  editsHeld: () => at.world!.current().held,
  isOpenInTab: (id: string) => at.world!.current().open.has(id),
  holdEdits: async () => () => {},
  saveEverything: async () => ({ saved: true, revisions: {} }),
}));
vi.stubGlobal("localStorage", new Proxy({}, {
  get: (_t, name: string) => {
    const storage = at.world!.current().storage as unknown as Record<string, unknown>;
    const value = storage[name];
    return typeof value === "function" ? value.bind(storage) : value;
  },
}));

const SEEDS = Number(process.env.DRIVE_SEEDS ?? 120);
const ONE = process.env.DRIVE_SEED;
const STEPS = 140;
const MINUTE = 60_000;

/** What happened, for the report of a run: how often the rare things came about. */
const tally: Record<string, number> = {};
const count = (what: string, n = 1) => (tally[what] = (tally[what] ?? 0) + n);

async function play(seed: number): Promise<string[]> {
  const rand = random(seed);
  const restore = steady(random(seed + 1_000_000));
  const pick = <T,>(list: T[]): T | undefined => list[Math.floor(rand() * list.length)];
  const world = (at.world = new World());
  const words: string[] = [];
  const a = world.add("a");
  const b = world.add("b", Math.floor((rand() - 0.5) * 48) * 60 * MINUTE);
  /** A promise nobody waits for: what it throws is what a press would have said. */
  const press = (who: Browser, work: () => Promise<unknown>) => void who.in(work).catch(() => {});
  const live = (who: Browser) => [...who.projects.values()].filter((s) => !s.aside).map((s) => s.project.id);
  const write = (who: Browser, id: string) => {
    const word = `[${words.length}]`;
    words.push(word);
    who.open.add(id);
    who.write(id, word);
  };
  const answer = async (how: Outcome) => {
    const i = Math.floor(rand() * world.pending.length);
    const [next] = world.pending.splice(i, 1);
    if (next) next.answer(how);
    await world.settle();
  };
  const outcome = (): Outcome => {
    const r = rand();
    const how: Outcome = r < 0.82 ? "ok" : r < 0.87 ? "lost" : r < 0.94 ? "unanswered" : r < 0.96 ? "late" : "500";
    if (how !== "ok") count(how);
    return how;
  };
  const pass = async (ms: number) => {
    world.time += ms;
    for (const who of world.browsers)
      for (const timer of [...who.timers]) if (timer.at <= world.time && who.timers.delete(timer)) who.in(() => timer.run());
    await world.settle();
  };

  /** Lets one browser finish what it asks, while the other's requests stay where they are. */
  const finish = async (who: Browser) => {
    for (let guard = 0; guard < 60; guard++) {
      const i = world.pending.findIndex((p) => p.browser === who);
      if (i < 0) return true;
      world.pending.splice(i, 1)[0].answer("ok");
      await world.settle();
    }
    return false;
  };
  const clear = async (who: Browser) => {
    who.signOut();
    who.storage.clear();
    who.projects.clear();
    who.open.clear();
    who.timers.clear();
    who.seen.clear();
    who.looked.clear();
    press(who, () => who.signIn());
    await world.settle();
  };

  try {
    for (const who of [a, b]) press(who, () => who.signIn());
    await world.drain();
    // Both begin with the same project.
    write(a, a.create("Tides"));
    await world.later(2 * MINUTE);
    press(b, () => b.engine!.check());
    await world.drain();
    await world.run(b, () => b.engine!.openFromDrive(b.elsewhere[0].fileId));

    for (let step = 0; step < STEPS; step++) {
      const who = rand() < 0.5 ? a : b;
      const id = pick(live(who));
      const roll = rand() * 100;
      if (roll < 36) {
        for (let i = 0; i < 3 && world.pending.length; i++) await answer(outcome());
      } else if (roll < 50) {
        if (id) write(who, id);
      } else if (roll < 53) {
        if (id) press(who, () => who.home.snapshot(id, `v${step}`));
      } else if (roll < 55) {
        if (live(who).length < 3) write(who, who.create(rand() < 0.5 ? "Tides" : `Loss / gain 🌊 ${step}`));
      } else if (roll < 66) {
        await pass(pick([1_000, 25_000, 70_000, 7 * MINUTE])!);
      } else if (roll < 70) {
        if (who.engine) press(who, () => who.engine!.check());
      } else if (roll < 74) {
        if (id && who.engine) {
          press(who, () => who.engine!.beforeOpen(id).then(() => void who.open.add(id)));
          count("opened");
        }
      } else if (roll < 79) {
        who.open.clear();
      } else if (roll < 84) {
        count("reload");
        press(who, () => who.reload());
      } else if (roll < 86) {
        if (who.engine) who.signOut();
        else press(who, () => who.signIn());
      } else if (roll < 89) {
        const there = pick(who.elsewhere);
        if (there && who.engine && live(who).length < 6) {
          press(who, () => who.engine!.openFromDrive(there.fileId));
          count("openFromDrive");
        }
      } else if (roll < 94) {
        // A library computer: cleared once the page says that everything is in Drive.
        if (!who.engine || !who.projects.size) continue;
        press(who, () => who.engine!.hidden());
        await world.settle();
        const all = [...who.projects.values()];
        if ((await finish(who)) && all.every((s) => !s.aside && who.states[s.project.id]?.state === "sent")) {
          count("cleared");
          await clear(who);
        }
      } else if (roll < 95) {
        const file = pick(world.drive.projects(EMAIL).filter((f) => !f.trashed));
        if (file && rand() < 0.5) {
          world.drive.trash(file.id);
          count("trashed");
        }
      } else if (roll < 97) {
        if (id && who.engine && who.states[id]?.state === "not-in-drive") press(who, () => who.engine!.putBack(id));
      } else if (roll < 98) {
        const stored = pick([...who.projects.values()]);
        if (stored) stored.aside = stored.aside ? undefined : "2026-01-01T00:00:00.000Z";
        if (stored && !stored.aside) who.in(() => who.stored(stored.project.id));
      } else if (who.engine) press(who, () => who.engine!.hidden());
      await world.settle();
    }

    // Everything is left alone until it is at rest.
    for (const land of world.late.splice(0)) land();
    await world.drain();
    for (let round = 0; round < 4; round++) {
      for (const who of [a, b]) {
        if (!who.engine) await world.run(who, () => who.signIn());
        who.open.clear();
        for (const stored of who.projects.values()) if (stored.aside) stored.aside = undefined;
        await world.run(who, () => who.engine!.syncNow());
        await world.later(20 * MINUTE);
        for (const id of live(who)) await world.run(who, () => who.engine!.beforeOpen(id));
        await world.later(20 * MINUTE);
      }
    }
    // Drive cannot refuse a request that lands late. What it wrote over is still a revision there, and counts.
    const buried = world.drive.projects(EMAIL).flatMap((f) => f.revisions).filter((r) => world.buried.has(r.id));
    world.drive.purge();

    const wrong: string[] = [...world.unseen];
    const kept = await Promise.all([...world.drive.projects(EMAIL).map((f) => world.drive.head(f)), ...buried]
      .map((r) => unpackCarryFile(r.data)));
    const reach = [a.words(), b.words(), ...kept.flatMap((h) =>
      [h.project, ...h.versions.map((v) => v.project)].flatMap((p) => p.entries.map((e) => e.text)))].join(" ");
    const lost = words.filter((w) => !reach.includes(w));
    if (lost.length) wrong.push(`lost: ${lost.join(" ")}`);
    for (const who of [a, b])
      for (const id of live(who)) {
        const state = who.states[id];
        // Put in the trash by the writer, it stays out until asked for.
        const at = state?.state;
        if (at !== "sent" && at !== "conflict" && !(at === "not-in-drive")) wrong.push(`${who.name} is left ${JSON.stringify(state)}`);
        if (state?.message === NEWER_OPEN) wrong.push(`${who.name} still waits for a tab to close`);
      }
    count("words", words.length);
    count("copies", [...a.projects.values(), ...b.projects.values()].filter((s) => s.project.title.endsWith("copy")).length);
    count("files", world.drive.projects(EMAIL).length);
    return wrong;
  } finally {
    restore();
  }
}

it(`loses nothing in ${ONE ? `seed ${ONE}` : `${SEEDS} seeds`}`, { timeout: Math.max(600_000, SEEDS * 2000) }, async () => {
  const seeds = ONE ? [Number(ONE)] : Array.from({ length: SEEDS }, (_, i) => i + 1);
  const failures: string[] = [];
  const from = performance.now();
  for (const seed of seeds) {
    if (seeds.length > 200 && seed % 50 === 0) console.log(`seed ${seed}, ${Math.round((performance.now() - from) / 1000)} s`);
    const wrong = await play(seed).catch((e) => [`threw ${(e as Error).stack}`]);
    if (wrong.length) failures.push(`seed ${seed}: ${wrong.slice(0, 4).join("; ")}`);
    if (failures.length >= 8) break;
  }
  console.log("random runs:", JSON.stringify(tally));
  expect(failures, failures.join("\n")).toEqual([]);
});
