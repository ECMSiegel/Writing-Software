import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { unpackCarryFile } from "../carry/unpack";
import { DRIVE_FULL } from "./driveApi";
import { DAMAGED } from "./words";
import { webShelf } from "./shelf";
import { CONFLICT, NEWER_OPEN, NEWER_WAITS, OTHER_ACCOUNT, TRASHED } from "./sync";
import { type Browser, EMAIL, random, steady, World } from "./testWorld";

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

let world: World;
let a: Browser;
let b: Browser;
let restore: () => void;
beforeEach(() => {
  restore = steady(random(1));
  world = at.world = new World();
  a = world.add("a");
  b = world.add("b", 3 * 60 * 60_000);
});
afterEach(() => restore());

const MINUTE = 60_000;
/** Signs a browser in and lets everything it has to do happen. */
const signIn = async (who: Browser, account = EMAIL) => {
  const done = who.signIn(account);
  await world.drain();
  await done;
  await world.later(10 * MINUTE);
};
const sync = (who: Browser) => world.run(who, () => who.engine!.syncNow());
const open = async (who: Browser, id: string) => {
  await world.run(who, () => who.engine!.beforeOpen(id));
  who.open.add(id);
};
const files = () => world.drive.projects(EMAIL);
const textIn = async (data: Uint8Array) => (await unpackCarryFile(data)).project.entries[0].text;
const driveTexts = async () => Promise.all(files().map((f) => textIn(world.drive.head(f).data)));

describe("sending", () => {
  it("sends a project once it has been quiet, and again after writing", async () => {
    await signIn(a);
    const id = a.create("Tides");
    a.write(id, "one");
    await world.later(19_000);
    expect(files()).toHaveLength(0);
    await world.later(2_000);
    expect(await driveTexts()).toEqual(["one"]);
    expect(a.states[id].state).toBe("sent");
    a.write(id, "two");
    expect(a.states[id].state).toBe("waiting");
    await world.later(30_000);
    // Not more than once a minute.
    expect(await driveTexts()).toEqual(["one"]);
    await world.later(31_000);
    expect(await driveTexts()).toEqual(["one two"]);
    expect(files()).toHaveLength(1);
    expect(files()[0]).toMatchObject({ name: "Tides.pwproject", appProperties: { ws: "project" } });
    const folder = [...world.drive.files.values()].find((f) => f.appProperties.ws === "folder")!;
    expect(folder.name).toBe("Writing Software");
    expect(files()[0].parents).toEqual([folder.id]);
    expect(a.storage.getItem("folio.carry.sync." + id)).toContain('"drive":true');
  });

  it("sends writing with no pause in it", async () => {
    await signIn(a);
    const id = a.create("Tides");
    for (let i = 0; i < 20; i++) {
      a.write(id, `w${i}`);
      await world.later(10_000);
    }
    expect(files()).toHaveLength(1);
  });

  it("sends at once when the page is hidden", async () => {
    await signIn(a);
    const id = a.create("Tides");
    a.write(id, "one");
    await world.run(a, () => a.engine!.hidden());
    expect(await driveTexts()).toEqual(["one"]);
  });

  it("keeps a change marked over a reload, and sends it then", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    a.write(id, "one");
    void a.reload();
    await world.drain();
    await world.later(MINUTE);
    expect(await driveTexts()).toEqual(["one"]);
  });

  it("does not take a change for sent before Drive has confirmed it", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    a.write(id, "one");
    await world.later(2 * MINUTE, (p) => (p.method === "PUT" ? "lost" : "ok"));
    void a.reload();
    await world.drain();
    await world.later(MINUTE);
    expect(await driveTexts()).toEqual(["one"]);
    expect(a.states[id].state).toBe("sent");
  });

  for (const [what, how] of [["cut before Drive had it", "lost"], ["answered into a closed tab", "unanswered"], ["500", "500"]] as const)
    it(`tries again after an upload that was ${what}`, async () => {
      await signIn(a);
      const id = a.create("Tides");
      a.write(id, "one");
      await world.later(21_000, (p) => (p.method === "PUT" ? how : "ok"));
      expect(a.states[id].state).toBe("failed");
      await world.later(MINUTE);
      await world.later(MINUTE);
      expect(await driveTexts()).toEqual(["one"]);
      expect(files()).toHaveLength(1);
      expect(a.states[id].state).toBe("sent");
    });

  for (const step of ["POST", "PUT"] as const)
    it(`makes one file when the tab is closed during the ${step} of the first upload`, async () => {
      await signIn(a);
      const id = a.create("Tides");
      a.write(id, "one");
      world.time += MINUTE;
      for (const timer of [...a.timers]) if (a.timers.delete(timer)) a.in(() => timer.run());
      await world.settle();
      while (!(world.pending[0].method === step && world.pending[0].url.includes("upload"))) {
        world.pending.shift()!.answer("ok");
        await world.settle();
      }
      // It lands, and the tab is gone before the answer.
      world.pending.shift()!.answer("unanswered");
      void a.reload();
      await world.drain();
      await world.later(MINUTE);
      expect(files()).toHaveLength(1);
      expect(await driveTexts()).toEqual(["one"]);
      expect(a.states[id].state).toBe("sent");
    });

  it("says that Drive is full, keeps the change, and sends it when there is room", async () => {
    await signIn(a);
    const id = a.create("Tides");
    world.drive.full.add(EMAIL);
    a.write(id, "one");
    await world.later(MINUTE);
    expect(a.states[id]).toEqual({ state: "failed", message: DRIVE_FULL });
    world.drive.full.delete(EMAIL);
    await world.later(MINUTE);
    await world.later(MINUTE);
    expect(await driveTexts()).toEqual(["one"]);
    expect(a.states[id].state).toBe("sent");
  });

  it("uploads nothing that it cannot note, when the browser has no room", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    a.storage.full = true;
    a.write(id, "one");
    await world.later(2 * MINUTE);
    expect(await driveTexts()).toEqual([""]);
    expect(a.states[id].state).toBe("failed");
  });

  it("titles with a slash and emoji, and two projects of one title", async () => {
    await signIn(a);
    const one = a.create("Loss / gain 🌊");
    const two = a.create("Loss / gain 🌊");
    a.write(one, "first");
    a.write(two, "second");
    await world.later(MINUTE);
    expect(files().map((f) => f.name)).toEqual(["Loss / gain 🌊.pwproject", "Loss / gain 🌊.pwproject"]);
    expect((await driveTexts()).sort()).toEqual(["first", "second"]);
    await signIn(b);
    expect(b.elsewhere.map((e) => e.title)).toEqual(["Loss / gain 🌊", "Loss / gain 🌊"]);
  });
});

/** A writes a project, B brings it in from Drive. */
async function both() {
  await signIn(a);
  const id = a.create("Tides");
  a.write(id, "one");
  await world.later(MINUTE);
  await signIn(b);
  const [{ fileId }] = b.elsewhere;
  const there = await world.run(b, () => b.engine!.openFromDrive(fileId));
  expect(b.text(there)).toBe("one");
  expect(b.elsewhere).toEqual([]);
  await world.later(MINUTE);
  return { id, there, fileId };
}

describe("two computers", () => {
  it("opening brings the newer writing first, and it goes back and forth with no second project", async () => {
    const { id, there } = await both();
    let mine = "one";
    for (let round = 0; round < 3; round++) {
      for (const [from, to, fromId, toId] of [[a, b, id, there], [b, a, there, id]] as const) {
        from.open.clear();
        to.open.clear();
        // Several uploads while the other computer is away.
        for (const n of [1, 2, 3]) {
          mine += ` ${from.name}${round}${n}`;
          from.write(fromId, `${from.name}${round}${n}`);
          await world.later(2 * MINUTE);
        }
        await open(to, toId);
        expect(to.text(toId)).toBe(mine);
      }
    }
    expect(a.projects.size).toBe(1);
    expect(b.projects.size).toBe(1);
    expect(files()).toHaveLength(1);
    expect(a.words()).toContain("one");
    expect(b.projects.get(there)!.versions.length).toBeGreaterThan(0);
  });

  it("does not replace a project that is open in a tab, and says so", async () => {
    const { id, there } = await both();
    b.open.add(there);
    a.write(id, "two");
    await world.later(2 * MINUTE);
    await world.run(b, () => b.engine!.beforeOpen(there));
    expect(b.text(there)).toBe("one");
    expect(b.states[there]).toEqual({ state: "conflict", message: NEWER_OPEN });
    b.open.clear();
    await open(b, there);
    expect(b.text(there)).toBe("one two");
    expect(b.states[there].state).toBe("sent");
  });

  it("does not replace in the background: it waits for the opening", async () => {
    const { id, there } = await both();
    a.write(id, "two");
    await world.later(2 * MINUTE);
    await sync(b);
    expect(b.text(there)).toBe("one");
    expect(b.states[there]).toEqual({ state: "waiting", message: NEWER_WAITS });
  });

  it("waits for the newer copy when it comes in time", async () => {
    const { id, there } = await both();
    a.write(id, "two");
    await world.later(2 * MINUTE);
    let done = false;
    void b.in(() => b.engine!.beforeOpen(there)).then(() => (done = true));
    await world.drain();
    expect(done).toBe(true);
    expect(b.text(there)).toBe("one two");
  });

  it("the opening does not wait past four seconds", async () => {
    const { id, there } = await both();
    a.write(id, "two");
    await world.later(2 * MINUTE);
    let done = false;
    void b.in(() => b.engine!.beforeOpen(there)).then(() => (done = true));
    await world.settle();
    world.time += 4_001;
    for (const timer of [...b.timers]) if (timer.at <= world.time && b.timers.delete(timer)) b.in(() => timer.run());
    await world.settle();
    expect(done).toBe(true);
    await world.drain();
    expect(b.text(there)).toBe("one");
    expect(b.states[there].message).toBeTruthy();
  });

  it("changed on both: both are kept, each in its own file, and neither is written over", async () => {
    const { id, there, fileId } = await both();
    a.write(id, "from-a");
    await world.later(2 * MINUTE);
    b.write(there, "from-b");
    await world.later(2 * MINUTE);
    expect((await driveTexts()).sort()).toEqual(["one from-a", "one from-b"]);
    const [kept, late] = a.projects.size === 2 ? [b, a] : [a, b];
    expect(kept.projects.size).toBe(1);
    expect(late.projects.size).toBe(2);
    expect(late.words()).toContain("from-a");
    expect(late.words()).toContain("from-b");
    const mine = late === a ? id : there;
    expect(late.states[mine]).toMatchObject({ state: "conflict", message: CONFLICT });
    // The second project is the other's: what is written there goes on arriving.
    const copy = [...late.projects.keys()].find((k) => k !== mine)!;
    expect(late.projects.get(copy)!.project.title).toBe("Tides copy");
    const other = kept === a ? id : there;
    kept.write(other, "more");
    await world.later(2 * MINUTE);
    await open(late, copy);
    expect(late.text(copy)).toContain("more");
    expect(files().find((f) => f.id === fileId)).toBeTruthy();
    expect(world.unseen).toEqual([]);
  });

  it("an upload that slips in between the look and the write is found and kept", async () => {
    const { id, there } = await both();
    a.write(id, "from-a");
    b.write(there, "from-b");
    world.time += 2 * MINUTE;
    for (const who of [a, b]) for (const timer of [...who.timers]) if (who.timers.delete(timer)) who.in(() => timer.run());
    await world.settle();
    // Both look first, then both write.
    const step = async (who: Browser, stop: (method: string) => boolean) => {
      for (;;) {
        const i = world.pending.findIndex((p) => p.browser === who);
        if (i < 0 || stop(world.pending[i].method)) return;
        world.pending.splice(i, 1)[0].answer("ok");
        await world.settle();
      }
    };
    await step(a, (m) => m === "PUT");
    await step(b, (m) => m === "PUT");
    await step(a, () => false);
    await step(b, () => false);
    await world.drain();
    await world.later(5 * MINUTE);
    expect(b.projects.size).toBe(2);
    expect(b.words()).toContain("from-a");
    expect(b.states[there]).toMatchObject({ state: "conflict", message: CONFLICT });
    expect((await driveTexts()).sort()).toEqual(["one from-a", "one from-b"]);
    expect(world.unseen).toEqual([]);
    // The file of A now holds B's writing, which was not made from A's: opening does not put it in the place of A's.
    a.open.clear();
    await open(a, id);
    expect(a.text(id)).toBe("one from-a");
  });

  for (const [what, off] of [
    ["has writing in its recovery journal", () => {
      const { info } = webShelf;
      vi.spyOn(webShelf, "info").mockImplementation(async (id) => {
        const found = await info(id);
        return found && { ...found, journal: true };
      });
    }],
    ["would lose its tie to its History", () => void vi.spyOn(webShelf, "canReplace").mockResolvedValue(false)],
  ] as const)
    it(`opening does not replace a project that ${what}`, async () => {
      const { id, there } = await both();
      b.write(there, "more");
      await world.later(5 * MINUTE);
      off();
      try {
        a.open.clear();
        await open(a, id);
        expect(a.text(id)).toBe("one");
        await world.later(5 * MINUTE);
        expect(a.text(id)).toBe("one");
      } finally {
        vi.restoreAllMocks();
      }
    });

  it("the slipped upload is still found when the tab is closed right after the write", async () => {
    const { id, there } = await both();
    a.write(id, "from-a");
    b.write(there, "from-b");
    world.time += 2 * MINUTE;
    for (const timer of [...b.timers]) if (b.timers.delete(timer)) b.in(() => timer.run());
    await world.settle();
    while (world.pending[0].method !== "PUT") {
      world.pending.shift()!.answer("ok");
      await world.settle();
    }
    const put = world.pending.shift()!;
    for (const timer of [...a.timers]) if (a.timers.delete(timer)) a.in(() => timer.run());
    await world.drain();
    put.answer("unanswered");
    await world.settle();
    void b.reload();
    await world.drain();
    await world.later(5 * MINUTE);
    expect(b.words()).toContain("from-a");
    expect((await driveTexts()).sort()).toEqual(["one from-a", "one from-b"]);
  });
});

/** What waits runs, up to the upload, which is handed over unanswered. */
async function upToPut(who: Browser) {
  world.time += 3 * MINUTE;
  for (const timer of [...who.timers]) if (who.timers.delete(timer)) who.in(() => timer.run());
  await world.settle();
  while (world.pending[0].method !== "PUT") {
    world.pending.shift()!.answer("ok");
    await world.settle();
  }
  return world.pending.shift()!;
}
/** The stalled upload arrives just before the next one is written. */
const landsFirst = (p: { method: string }) => {
  if (p.method === "PUT") for (const land of world.late.splice(0)) land();
  return "ok" as const;
};
/** The stalled upload arrives when all is quiet again, over what was sent after it. */
const landsLast = () => "ok" as const;

describe("an upload that was given up and lands after all", () => {
  for (const [when, how] of [["before the next one", landsFirst], ["after the next one", landsLast]] as const)
    for (const first of [true, false])
      it(`is the project's own older writing: ${first ? "the first" : "a later"} upload, landing ${when}`, async () => {
        await signIn(a);
        const id = a.create("Tides");
        a.write(id, "one");
        if (!first) {
          await world.later(3 * MINUTE);
          a.write(id, "two");
        }
        (await upToPut(a)).answer("late");
        await world.settle();
        void a.reload();
        a.write(id, "three");
        await world.drain(how);
        await world.later(5 * MINUTE, how);
        for (const land of world.late.splice(0)) land();
        await sync(a);
        for (let i = 0; i < 4; i++) await world.later(5 * MINUTE);
        const all = first ? "one three" : "one two three";
        expect(a.projects.size).toBe(1);
        expect(await driveTexts()).toEqual([all]);
        expect(a.states[id].state).toBe("sent");
        expect(a.changes.filter(Boolean)).toEqual([]);
      });

  it("also when it lands between the two looks after a reload", async () => {
    await signIn(a);
    const id = a.create("Tides");
    a.write(id, "one");
    await world.later(3 * MINUTE);
    a.write(id, "two");
    (await upToPut(a)).answer("late");
    await world.settle();
    void a.reload();
    a.write(id, "three");
    let looks = 0;
    const between = (p: { method: string; url: string }) => {
      if (p.method === "GET" && /\/files\/[^/?]+\?/.test(p.url) && ++looks === 2) for (const land of world.late.splice(0)) land();
      return "ok" as const;
    };
    await world.drain(between);
    await world.later(5 * MINUTE, between);
    expect(looks).toBeGreaterThan(1);
    expect(world.late).toEqual([]);
    expect(a.projects.size).toBe(1);
    expect(await driveTexts()).toEqual(["one two three"]);
    expect(a.changes.filter(Boolean)).toEqual([]);
  });

  it("and another computer that took it in still gets the newer writing with no second project", async () => {
    await signIn(a);
    const id = a.create("Tides");
    a.write(id, "one");
    await world.later(3 * MINUTE);
    a.write(id, "two");
    (await upToPut(a)).answer("late");
    await world.settle();
    a.signOut();
    for (const land of world.late.splice(0)) land();
    await signIn(b);
    const there = await world.run(b, () => b.engine!.openFromDrive(files()[0].id));
    expect(b.text(there)).toBe("one two");
    a.write(id, "three");
    await signIn(a);
    await open(b, there);
    expect(b.text(there)).toBe("one two three");
    expect([a.projects.size, b.projects.size, files().length]).toEqual([1, 1, 1]);
  });

  it("over another computer's writing: that is kept, and goes to Drive again", async () => {
    const { id, there } = await both();
    a.write(id, "mine");
    (await upToPut(a)).answer("late");
    await world.settle();
    a.signOut();
    b.write(there, "theirs");
    await world.later(5 * MINUTE);
    for (const land of world.late.splice(0)) land();
    a.write(id, "more");
    b.signOut();
    await signIn(a);
    expect(a.words()).toContain("theirs");
    await world.later(5 * MINUTE);
    expect((await driveTexts()).sort()).toEqual(["one mine more", "one theirs"]);
    expect(world.unseen).toEqual([]);
  });

  it("long after, over what another computer made of the newer writing: that is kept too", async () => {
    const { id, there } = await both();
    a.write(id, "mine");
    (await upToPut(a)).answer("late");
    await world.settle();
    void a.reload();
    a.write(id, "more");
    await world.drain();
    await world.later(5 * MINUTE);
    a.signOut();
    await open(b, there);
    b.write(there, "theirs");
    await world.later(5 * MINUTE);
    expect(await driveTexts()).toEqual(["one mine more theirs"]);
    for (const land of world.late.splice(0)) land();
    b.signOut();
    await signIn(a);
    expect(a.words()).toContain("theirs");
    expect((await driveTexts()).sort()).toEqual(["one mine more", "one mine more theirs"]);
  });
});

it("a file that is no project any more is left alone, and Put back makes a new one", async () => {
  await signIn(a);
  const id = a.create("Tides");
  a.write(id, "one");
  await world.later(3 * MINUTE);
  const [old] = files();
  old.revisions.push({ id: "bad", modifiedTime: new Date(world.time).toISOString(), data: new Uint8Array([1, 2, 3]) });
  a.write(id, "two");
  await world.later(5 * MINUTE);
  await sync(a);
  expect(a.states[id]).toEqual({ state: "not-in-drive", message: DAMAGED });
  await world.run(a, () => a.engine!.putBack(id));
  await world.later(5 * MINUTE);
  expect(a.states[id].state).toBe("sent");
  expect(old.revisions.at(-1)!.id).toBe("bad");
  const [made] = files().filter((f) => f !== old);
  expect(await textIn(world.drive.head(made).data)).toBe("one two");
  // It is not offered to be opened, not after a reload either, until it holds something else.
  await sync(a);
  expect(a.elsewhere).toEqual([]);
  void a.reload();
  await world.drain();
  await world.later(5 * MINUTE);
  expect(a.elsewhere).toEqual([]);
  old.revisions.push({ id: "good", modifiedTime: new Date(world.time).toISOString(), data: world.drive.head(made).data });
  await sync(a);
  expect(a.elsewhere.map((e) => e.fileId)).toEqual([old.id]);
});

it("a file that cannot be read when it is opened is not listed at the next look", async () => {
  await signIn(a);
  a.write(a.create("Tides"), "one");
  await world.later(3 * MINUTE);
  files()[0].revisions.push({ id: "bad", modifiedTime: new Date(world.time).toISOString(), data: new Uint8Array([1, 2, 3]) });
  await signIn(b);
  expect(b.elsewhere).toHaveLength(1);
  await expect(world.run(b, () => b.engine!.openFromDrive(files()[0].id))).rejects.toThrow();
  await sync(b);
  expect(b.elsewhere).toEqual([]);
});

it("a project that was on its way for the first time when another folder was chosen follows it", async () => {
  await signIn(a);
  a.write(a.create("Tides"), "one");
  const put = await upToPut(a);
  const novel = world.drive.addFolder(EMAIL, "Novel");
  novel.appProperties = { ws: "folder", at: String(world.time) };
  put.answer("ok");
  await world.drain();
  await world.later(5 * MINUTE);
  expect(files().map((f) => f.parents)).toEqual([[novel.id]]);
  expect(await driveTexts()).toEqual(["one"]);
});

describe("the writer's own choices in Drive", () => {
  it("does not send again a file put in the trash, until asked to", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    world.drive.trash(files()[0].id);
    a.write(id, "one");
    await world.later(2 * MINUTE);
    expect(a.states[id]).toEqual({ state: "not-in-drive", message: TRASHED });
    a.write(id, "two");
    await world.later(2 * MINUTE);
    await sync(a);
    expect(files()[0].trashed).toBe(true);
    await world.run(a, () => a.engine!.putBack(id));
    expect(files()).toHaveLength(1);
    expect(files()[0].trashed).toBe(false);
    expect(await driveTexts()).toEqual(["one two"]);
    expect(a.states[id].state).toBe("sent");
  });

  it("makes a new file for one deleted for good, only when asked", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    world.drive.files.delete(files()[0].id);
    a.write(id, "one");
    await world.later(2 * MINUTE);
    expect(files()).toHaveLength(0);
    expect(a.states[id].state).toBe("not-in-drive");
    await world.run(a, () => a.engine!.putBack(id));
    expect(await driveTexts()).toEqual(["one"]);
  });

  it("leaves Drive's file when a project is set aside or erased here, and lists it after erasing", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    a.projects.get(id)!.aside = new Date(world.time).toISOString();
    await sync(a);
    expect(files()).toHaveLength(1);
    expect(a.states[id]).toBeUndefined();
    expect(a.elsewhere).toEqual([]);
    a.projects.delete(id);
    await sync(a);
    expect(files()).toHaveLength(1);
    expect(a.elsewhere.map((e) => e.title)).toEqual(["Tides"]);
  });

  it("does not send the Welcome project until something is written in it", async () => {
    await signIn(a);
    const id = a.create("Welcome");
    // As the Welcome card notes it (web/welcome.ts), and as a project brought in from a file is noted.
    a.storage.setItem("folio.web.welcomed", id);
    a.storage.setItem("folio.web.cameIn." + id, "1");
    a.write(id, "one");
    a.storage.setItem("folio.web.cameIn." + id, String(a.projects.get(id)!.project.revision));
    await world.later(10 * MINUTE);
    expect(files()).toHaveLength(0);
    a.write(id, "two");
    await world.later(MINUTE);
    expect(await driveTexts()).toEqual(["one two"]);
  });

  it("does not put projects into another account's Drive without being asked", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    a.signOut();
    // Written while signed out.
    a.write(id, "private");
    await signIn(a, "other@example.com");
    expect(world.drive.projects("other@example.com")).toHaveLength(0);
    expect(a.states[id]).toEqual({ state: "not-in-drive", message: OTHER_ACCOUNT });
    await world.run(a, () => a.engine!.putBack(id));
    expect(world.drive.projects("other@example.com")).toHaveLength(1);
    await signIn(a);
    expect(files()).toHaveLength(1);
    expect(await driveTexts()).toEqual(["private"]);
  });

  it("sends what waited when the writer signs in again, and takes the file it had", async () => {
    await signIn(a);
    const id = a.create("Tides");
    await world.later(MINUTE);
    a.write(id, "waiting");
    a.signOut();
    await world.later(10 * MINUTE);
    expect(await driveTexts()).toEqual([""]);
    await signIn(a);
    expect(await driveTexts()).toEqual(["waiting"]);
    expect(files()).toHaveLength(1);
  });

  it("takes the file of the same project that another computer sent", async () => {
    const { there } = await both();
    // As after the records are lost: the same writing, and no mark.
    b.storage.removeItem("folio.drive.mark." + there);
    b.projects.get(there)!.project.title = "Tides";
    await sync(b);
    expect(files().length).toBeLessThanOrEqual(2);
    expect(b.words()).toContain("one");
  });

  it("sends a 25 MB PDF with its project, and then not more than every five minutes", async () => {
    const { createPendingPdf } = await import("../assets/pdf");
    await signIn(a);
    const id = a.create("Big");
    const bytes = new Uint8Array(25 * 1024 * 1024);
    bytes.set(new TextEncoder().encode("%PDF-1.4 "));
    const pdf = await createPendingPdf(bytes);
    const stored = a.projects.get(id)!;
    stored.files.push(pdf);
    stored.project.research!.pdfs = [{ id: "p", name: "big.pdf", assetId: pdf.id, byteLength: pdf.meta.byteLength }];
    a.write(id, "one");
    await world.later(MINUTE);
    expect(world.drive.head(files()[0]).data.length).toBeGreaterThan(bytes.length);
    a.write(id, "two");
    await world.later(2 * MINUTE);
    expect(await driveTexts()).toEqual(["one"]);
    await world.later(3 * MINUTE);
    expect(await driveTexts()).toEqual(["one two"]);
  });
});

describe("what the interface is told", () => {
  it("is waiting from the first save of a new project, and after a save over a kept-twice project", async () => {
    await signIn(a);
    const id = a.create("Tides");
    expect(a.states[id]).toEqual({ state: "waiting" });
    await world.later(MINUTE);
    expect(a.states[id].state).toBe("sent");
    await signIn(b);
    const there = await world.run(b, () => b.engine!.openFromDrive(b.elsewhere[0].fileId));
    a.write(id, "from-a");
    b.write(there, "from-b");
    await world.later(2 * MINUTE);
    await world.later(2 * MINUTE);
    const [late, mine] = a.states[id].state === "conflict" ? [a, id] : [b, there];
    expect(late.states[mine]).toMatchObject({ state: "conflict", message: CONFLICT });
    late.write(mine, "more");
    expect(late.states[mine]).toEqual({ state: "waiting" });
  });

  it("is waiting again when something is written while a newer copy waits", async () => {
    const { id, there } = await both();
    a.write(id, "two");
    await world.later(2 * MINUTE);
    await sync(b);
    expect(b.states[there].message).toBe(NEWER_WAITS);
    b.write(there, "mine");
    expect(b.states[there]).toEqual({ state: "waiting" });
  });

  it("has not looked until Drive has been gone through", async () => {
    a.create("Tides");
    const done = a.signIn();
    await world.settle();
    expect(a.goneThrough).toBe(false);
    await world.drain();
    await done;
    await world.later(MINUTE);
    expect(a.goneThrough).toBe(true);
    // Drive cannot be reached: nothing is claimed of it.
    const cut = a.signIn();
    await world.drain(() => "lost");
    await cut;
    expect(a.goneThrough).toBe(false);
  });

  it("hears of a project added or replaced, and names the two that were kept", async () => {
    const { id, there } = await both();
    a.changes = [];
    b.changes = [];
    a.write(id, "two");
    await world.later(2 * MINUTE);
    await open(b, there);
    expect(b.changes).toEqual([undefined]);
    b.open.clear();
    b.changes = [];
    a.write(id, "from-a");
    await world.later(2 * MINUTE);
    b.write(there, "from-b");
    await world.later(2 * MINUTE);
    await world.later(2 * MINUTE);
    const [late, mine] = a.projects.size === 2 ? [a, id] : [b, there];
    const copy = [...late.projects.keys()].find((k) => k !== mine)!;
    expect(late.changes.filter(Boolean)).toEqual([{ id: mine, copy }]);
  });
});
