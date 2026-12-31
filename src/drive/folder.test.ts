import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDrive, tokenFor } from "../../tests-web/fakeDrive";
import { driveApi } from "./driveApi";
import { folderKeeper, type FolderState } from "./folder";
import { EMAIL, random, steady, World } from "./testWorld";

const at = vi.hoisted(() => ({ world: null as null | import("./testWorld").World }));
vi.mock("../storeHomes/home", () => ({ home: () => at.world!.current().home }));
vi.mock("../app/saveGate", () => ({
  editsHeld: () => false,
  isOpenInTab: () => false,
  holdEdits: async () => () => {},
  saveEverything: async () => ({ saved: true, revisions: {} }),
}));

const clock = { now: () => Date.now(), after: () => () => {} };

/** One computer's view of a stand-in Drive. `cut` answers a request itself, or lets it through with null. */
function setup() {
  const drive = fakeDrive();
  const real = drive.fetcher();
  const sent: string[] = [];
  const t = {
    drive,
    sent,
    state: {} as FolderState,
    said: [] as FolderState[],
    cut: null as null | ((request: string, body: string) => number | "offline" | null),
  };
  const fetcher: typeof fetch = async (input, init = {}) => {
    const request = `${init.method ?? "GET"} ${String(input)}`;
    sent.push(request);
    const cut = t.cut?.(request, String(init.body ?? ""));
    if (cut === "offline") throw new TypeError("Failed to fetch");
    if (cut) return Response.json({ error: { errors: [{ reason: "insufficientFilePermissions" }] } }, { status: cut });
    return real(input, init);
  };
  const api = driveApi(async () => tokenFor(EMAIL), fetcher);
  const keeper = () => folderKeeper(api, clock, (state) => void (t.said.push(state), (t.state = state)));
  /** A project file, in the app's folder. */
  const project = async (title: string) => {
    const id = await api.newId();
    await api.upload(id, { name: title, appProperties: { ws: "project" }, parents: [await api.folder()] },
      new TextEncoder().encode(title), true);
    return drive.files.get(id)!;
  };
  const marked = () => [...drive.files.values()].filter((f) => f.appProperties.ws === "folder").map((f) => f.name);
  return Object.assign(t, { api, keeper, project, marked });
}
let t: ReturnType<typeof setup>;
beforeEach(() => (t = setup()));
const mine = () => t.drive.addFolder(EMAIL, "Novel");

describe("choosing a folder", () => {
  it("marks the new one before it unmarks the old one, and moves the projects without touching their writing", async () => {
    const one = await t.project("One");
    const two = await t.project("Two");
    const before = [one, two].map((f) => ({ date: f.modifiedTime, head: t.drive.head(f).id }));
    const novel = mine();
    t.sent.length = 0;
    await t.keeper().choose(novel.id);
    expect(t.state).toMatchObject({ name: "Novel", moving: undefined, owed: false, failed: undefined });
    expect(one.parents).toEqual([novel.id]);
    expect(two.parents).toEqual([novel.id]);
    expect([one, two].map((f) => ({ date: f.modifiedTime, head: t.drive.head(f).id }))).toEqual(before);
    expect(one.revisions).toHaveLength(1);
    expect(t.marked()).toEqual(["Novel"]);
    expect(await t.api.folder()).toBe(novel.id);
    const patches = t.sent.filter((r) => r.startsWith("PATCH"));
    expect(patches[0]).toContain(`/files/${novel.id}`);
    expect(patches.some((r) => r.includes("/upload/"))).toBe(false);
    expect(t.said.map((s) => s.moving).filter(Boolean)).toEqual([2, 1]);
    // The old folder is left as it was, but for the mark.
    const old = [...t.drive.files.values()].find((f) => f.name === "Writing Software")!;
    expect(old.trashed).toBe(false);
  });

  it("leaves those in the trash where they are", async () => {
    const one = await t.project("One");
    t.drive.trash(one.id);
    const before = [...one.parents];
    await t.keeper().choose(mine().id);
    expect(one.parents).toEqual(before);
  });

  it("takes the later of two marked folders", async () => {
    const old = t.drive.addFolder(EMAIL, "Old");
    old.appProperties = { ws: "folder", at: "5" };
    const later = t.drive.addFolder(EMAIL, "Later");
    later.appProperties = { ws: "folder", at: "9" };
    expect(await t.api.folder()).toBe(later.id);
    old.appProperties.at = "10";
    expect(await t.api.folder()).toBe(old.id);
  });

  it("refuses a folder that takes nothing, and changes nothing", async () => {
    const one = await t.project("One");
    const home = [...one.parents];
    const shared = mine();
    shared.readOnly = true;
    await t.keeper().choose(shared.id);
    expect(t.state.failed).toBe(
      "Google Drive did not allow writing into “Novel”. Your projects are still saved in “Writing Software”.");
    expect(one.parents).toEqual(home);
    expect(t.marked()).toEqual(["Writing Software"]);
  });

  it("changes nothing when the mark is refused", async () => {
    await t.project("One");
    const novel = mine();
    t.cut = (request) => (request.startsWith("PATCH") && request.includes(novel.id) ? 403 : null);
    await t.keeper().choose(novel.id);
    expect(t.state.failed).toContain("did not allow writing into “Novel”");
    expect(t.marked()).toEqual(["Writing Software"]);
  });

  it("goes back to the old folder when a move is refused half way", async () => {
    const one = await t.project("One");
    const two = await t.project("Two");
    const home = one.parents[0];
    const novel = mine();
    let moves = 0;
    t.cut = (request) => (request.includes(`addParents=${novel.id}`) && ++moves === 2 ? 403 : null);
    await t.keeper().choose(novel.id);
    expect([one.parents, two.parents]).toEqual([[home], [home]]);
    expect(t.marked()).toEqual(["Writing Software"]);
    expect(await t.api.folder()).toBe(home);
    expect(t.state).toMatchObject({ name: "Writing Software", owed: false });
    expect(t.state.failed).toContain("“Writing Software”");
  });

  it("owes the way back when the connection goes too, and finishes it later", async () => {
    const one = await t.project("One");
    const two = await t.project("Two");
    const aside = t.drive.addFolder(EMAIL, "Aside");
    const three = await t.project("Three");
    const home = one.parents[0];
    const novel = mine();
    // From the refusal on: nothing gets through; or nothing but the mark on the old folder.
    for (const last of [false, true]) {
      let moves = 0;
      t.cut = (request) => {
        if (request.includes(`addParents=${novel.id}`)) return ++moves === 3 ? 403 : null;
        if (moves < 3) return null;
        return last && (request.startsWith(`GET`) || !request.includes("addParents")) ? null : "offline";
      };
      await t.keeper().choose(novel.id);
      expect(t.state).toMatchObject({ moving: undefined, owed: true });
      // In the first case not even the refusal could be looked into.
      expect(t.state.failed).toContain(last ? "did not allow writing into “Novel”" : "The move to “Novel” stopped.");
      // Moved by hand meanwhile: that one is left alone.
      three.parents = [aside.id];
      // The folder still refuses, at another start.
      t.cut = (request) => (request.includes(`addParents=${novel.id}`) ? 403 : null);
      await t.keeper().look();
      expect([one.parents, two.parents]).toEqual([[home], [home]]);
      expect(t.state).toMatchObject({ name: "Writing Software", moving: undefined, owed: false });
      expect(await t.api.folder()).toBe(home);
      expect(t.drive.files.get(home)!.appProperties.from).toBeUndefined();
      three.parents = [home];
    }
  });

  it("still owes the first move after a second folder refused", async () => {
    const all = [await t.project("One"), await t.project("Two"), await t.project("Three")];
    const novel = mine();
    let moves = 0;
    t.cut = (request) => (request.includes(`addParents=${novel.id}`) && ++moves > 1 ? "offline" : null);
    await t.keeper().choose(novel.id);
    const other = t.drive.addFolder(EMAIL, "Other");
    t.cut = (request) => (request.includes(`addParents=${other.id}`) ? 403 : null);
    await t.keeper().choose(other.id);
    expect(all.map((f) => f.parents)).toEqual([[novel.id], [novel.id], [novel.id]]);
    expect(t.state).toMatchObject({ name: "Novel", owed: false });
    expect(t.state.failed).toContain("did not allow writing into “Other”. Your projects are still saved in “Novel”");
    expect(novel.appProperties).toEqual({ ws: "folder", at: novel.appProperties.at });
    expect(t.marked()).toEqual(["Novel"]);
  });

  it("does not go round for ever while Drive's list is behind", async () => {
    const one = await t.project("One");
    const novel = mine();
    const aside = t.drive.addFolder(EMAIL, "Aside");
    const real = t.api.placed;
    let lists = 0;
    t.api.placed = async () => {
      if (++lists > 20) throw new Error("endless");
      return (await real()).map((f) => ({ ...f, parents: ["elsewhere"] }));
    };
    one.parents = [aside.id];
    await t.keeper().choose(novel.id);
    expect(lists).toBeLessThan(5);
    expect(t.state).toMatchObject({ moving: undefined });
  });

  it("goes back also when the refusal is called “not found”", async () => {
    const one = await t.project("One");
    const home = [...one.parents];
    const novel = mine();
    t.cut = (request) => (request.includes(`addParents=${novel.id}`) ? 404 : null);
    await t.keeper().choose(novel.id);
    expect(t.state.failed).toContain("did not allow writing into “Novel”");
    expect(t.state).toMatchObject({ name: "Writing Software", owed: false });
    expect(one.parents).toEqual(home);
  });

  it("gives way to a folder chosen later on another computer, and takes along what it had moved", async () => {
    const all = [await t.project("One"), await t.project("Two"), await t.project("Three")];
    const novel = mine();
    const later = t.drive.addFolder(EMAIL, "Later");
    let moves = 0;
    t.cut = (request) => {
      if (request.includes(`addParents=${novel.id}`) && ++moves === 2) {
        later.appProperties = { ws: "folder", at: String(Date.now() + 1_000) };
        all.forEach((f) => { if (f.parents[0] !== novel.id) f.parents = [later.id]; });
      }
      return null;
    };
    await t.keeper().choose(novel.id);
    expect(all.map((f) => f.parents)).toEqual([[later.id], [later.id], [later.id]]);
    expect(t.state).toMatchObject({ name: "Later", moving: undefined, owed: false, failed: undefined });
    expect(t.marked()).toEqual(["Later"]);
  });

  it("is not refused for a project that another computer has just moved", async () => {
    const one = await t.project("One");
    const novel = mine();
    t.cut = (request) => {
      if (request.includes(`addParents=${novel.id}`)) one.parents = [novel.id];
      return null;
    };
    await t.keeper().choose(novel.id);
    expect(t.state.failed).toBeUndefined();
    expect(t.marked()).toEqual(["Novel"]);
  });

  it("goes on with a move that was cut off, and afterwards leaves a file the writer moved", async () => {
    const one = await t.project("One");
    const two = await t.project("Two");
    const novel = mine();
    let moves = 0;
    t.cut = (request) => (request.includes("addParents=") && ++moves > 1 ? "offline" : null);
    await t.keeper().choose(novel.id);
    expect(t.state).toMatchObject({ name: "Novel", owed: true, failed: "The move to “Novel” stopped. 1 project is left." });
    expect([one, two].filter((f) => f.parents[0] === novel.id)).toHaveLength(1);
    // Another start, with the connection back.
    t.cut = null;
    await t.keeper().look();
    expect([one.parents, two.parents]).toEqual([[novel.id], [novel.id]]);
    expect(t.state).toMatchObject({ name: "Novel", owed: false, failed: undefined });
    // Put elsewhere by hand: nothing is owed, so it stays there.
    const aside = t.drive.addFolder(EMAIL, "Aside");
    one.parents = [aside.id];
    await t.keeper().look();
    expect(one.parents).toEqual([aside.id]);
  });

  it("makes “Writing Software” anew when the chosen folder is gone", async () => {
    const novel = mine();
    await t.keeper().choose(novel.id);
    t.drive.trash(novel.id);
    const made = await t.api.folder();
    expect(made).not.toBe(novel.id);
    expect(t.drive.files.get(made)!.name).toBe("Writing Software");
  });

  it("takes nothing that is not a folder", async () => {
    const one = await t.project("One");
    await t.keeper().choose(one.id);
    expect(t.state.failed).toBe("That is not a folder that can be used.");
    expect(t.marked()).toEqual(["Writing Software"]);
  });

  it("says it could not reach Google Drive", async () => {
    const novel = mine();
    t.cut = () => "offline";
    await t.keeper().choose(novel.id);
    expect(t.state.failed).toBe("Google Drive could not be reached; the folder is as it was.");
  });
});

describe("two computers", () => {
  let restore: () => void;
  beforeEach(() => (restore = steady(random(1))));
  afterEach(() => restore());

  it("count a move as no change of the writing, and both save into the new folder", async () => {
    vi.stubGlobal("localStorage", new Proxy({}, {
      get: (_t, name: string) => {
        const storage = at.world!.current().storage as unknown as Record<string, unknown>;
        const value = storage[name];
        return typeof value === "function" ? value.bind(storage) : value;
      },
    }));
    const world = (at.world = new World());
    const a = world.add("a");
    const b = world.add("b");
    const signIn = async (who: typeof a) => {
      const done = who.signIn();
      await world.drain();
      await done;
      await world.later(600_000);
    };
    await signIn(a);
    const id = a.create("Tides");
    a.write(id, "one");
    await world.later(600_000);
    await signIn(b);
    const there = await world.run(b, () => b.engine!.openFromDrive(b.elsewhere[0].fileId));
    await world.later(600_000);
    const file = world.drive.projects(EMAIL)[0];
    const head = world.drive.head(file).id;
    const date = file.modifiedTime;
    const changes = b.changes.length;

    const novel = world.drive.addFolder(EMAIL, "Novel");
    const keeper = folderKeeper(driveApi(async () => tokenFor(EMAIL), world.fetchOf(a)), a.clock, () => {});
    await world.run(a, () => keeper.choose(novel.id));
    expect(file.parents).toEqual([novel.id]);
    for (const who of [a, b]) {
      await world.run(who, () => who.engine!.syncNow());
      await world.run(who, () => who.engine!.beforeOpen(who === a ? id : there));
      await world.later(600_000);
    }
    expect([world.drive.head(file).id, file.modifiedTime]).toEqual([head, date]);
    expect(world.drive.projects(EMAIL)).toHaveLength(1);
    expect([a.states[id].state, b.states[there].state]).toEqual(["sent", "sent"]);
    expect(b.changes).toHaveLength(changes);
    expect(b.projects.size).toBe(1);

    // The other computer follows: what it writes goes to the same file, and what it makes into the new folder.
    b.write(there, "two");
    const second = b.create("Shore");
    b.write(second, "three");
    await world.later(600_000);
    expect(world.drive.projects(EMAIL).map((f) => f.parents)).toEqual([[novel.id], [novel.id]]);
  });
});
