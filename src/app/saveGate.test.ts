import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { newProject, type Project } from "../model";
import { SaveQueue, type Change, type Journal } from "../save-queue";
import { editsHeld, holdEdits, noteRefusedEdit, registerSaveSource, saveEverything, setGateDomForTesting, type GateDom } from "./saveGate";

type Target = { isConnected: boolean; tagName?: string } | null;
type Key = { key: string; metaKey?: boolean; ctrlKey?: boolean; altKey?: boolean };
const BODY = { isConnected: true, tagName: "BODY" };
function page() {
  const heard: Record<string, (target: Target, key: { key: string; metaKey: boolean; ctrlKey: boolean }) => void> = {};
  const none = { key: "", metaKey: false, ctrlKey: false };
  const root = new Set<string>();
  const log: string[] = [];
  /** What the element that had the focus is: by default the writing editor. */
  const is = new Set([":read-write", ".writing-surface"]);
  const field = { isConnected: true, matches: (selector: string) => is.has(selector), focus: (o?: object) => void (log.push("focus " + JSON.stringify(o)), (at.focus = field)), blur: () => void (log.push(`blur, held ${editsHeld()}`), (at.focus = null)) };
  const at: { focus: typeof field | null } = { focus: field };
  const dom: GateDom = {
    root: () => ({ setAttribute: (n) => void root.add(n), removeAttribute: (n) => void root.delete(n) }),
    active: () => at.focus,
    selection: () => (log.push("selection remembered"), () => void log.push("selection put back")),
    listen: (type, fn) => {
      heard[type] = fn;
      return () => void delete heard[type];
    },
  };
  return { dom, root, log, field, is, at, start: (t: Target = { isConnected: true }) => heard.compositionstart(t, none), end: () => heard.compositionend(null, none),
    press: (key: Key | string, t: Target = BODY) => heard.keydown(t, { ...none, ...(typeof key === "string" ? { key } : key) }) };
}
let at: ReturnType<typeof page>;
let off: () => void = () => {};
beforeEach(() => {
  vi.useFakeTimers();
  at = page();
  setGateDomForTesting(at.dom);
});
afterEach(() => {
  off();
  setGateDomForTesting(null);
  vi.useRealTimers();
});
const inert = () => at.root.has("inert");
/** A hold with no composition to wait for: it is taken once a letter just typed has landed. */
async function held() {
  const asked = holdEdits();
  await vi.advanceTimersByTimeAsync(30);
  return asked;
}
/** Starts a hold; `now()` is undefined until it has answered. */
function ask() {
  let answer: (() => void) | null | undefined;
  void holdEdits().then((a) => (answer = a));
  return { now: async () => (await vi.advanceTimersByTimeAsync(0), answer) };
}

describe("holdEdits", () => {
  it("holds only 30 ms after it was asked, with the page live: a letter just typed is not in the document yet", async () => {
    const hold = ask();
    await vi.advanceTimersByTimeAsync(29);
    expect([await hold.now(), inert(), editsHeld()]).toEqual([undefined, false, false]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await hold.now()).toBeTypeOf("function");
    expect([inert(), editsHeld()]).toEqual([true, true]);
  });

  it("waits for a composition that starts inside those 30 ms", async () => {
    const hold = ask();
    await vi.advanceTimersByTimeAsync(10);
    at.start();
    await vi.advanceTimersByTimeAsync(100);
    expect([await hold.now(), inert()]).toEqual([undefined, false]);
    at.end();
    await vi.advanceTimersByTimeAsync(30);
    expect(await hold.now()).toBeTypeOf("function");
  });

  it("holds, and the release undoes it and gives the focus back", async () => {
    const release = (await held())!;
    expect([inert(), editsHeld()]).toEqual([true, true]);
    release();
    expect([inert(), editsHeld()]).toEqual([false, false]);
    expect(at.log).toEqual(["selection remembered", "blur, held false", 'focus {"preventScroll":true}', "selection put back"]);
  });

  it("takes the focus away before it refuses, so a field that keeps its text then still gets it in", async () => {
    await held();
    expect(at.log).toEqual(["selection remembered", "blur, held false"]);
  });

  it("puts back what was selected at the last release only, and only in a place that takes writing", async () => {
    const back = () => at.log.filter((l) => l === "selection put back").length;
    const [outer, inner] = [(await held())!, (await held())!];
    inner();
    expect(back()).toBe(0);
    outer();
    expect(back()).toBe(1);
    at.is.clear();
    (await held())!();
    expect(back()).toBe(1);
  });

  it("leaves the caret of a writer who is there again already, and of an element that is gone", async () => {
    const release = (await held())!;
    at.at.focus = at.field;
    release();
    const gone = (await held())!;
    at.field.isConnected = false;
    gone();
    expect(at.log.filter((l) => /^focus|put back/.test(l))).toEqual([]);
  });

  it("waits for a composition with the page live, and holds 30 ms after it ended", async () => {
    at.start();
    const hold = ask();
    await vi.advanceTimersByTimeAsync(400);
    expect([await hold.now(), inert(), editsHeld()]).toEqual([undefined, false, false]);
    at.end();
    await vi.advanceTimersByTimeAsync(29);
    expect([await hold.now(), inert()]).toEqual([undefined, false]);
    await vi.advanceTimersByTimeAsync(1);
    expect(await hold.now()).toBeTypeOf("function");
    expect([inert(), editsHeld()]).toEqual([true, true]);
  });

  it("asked just after a composition ended, it still waits for the letter", async () => {
    at.start();
    at.end();
    await vi.advanceTimersByTimeAsync(10);
    const hold = ask();
    expect([await hold.now(), editsHeld()]).toEqual([undefined, false]);
    await vi.advanceTimersByTimeAsync(20);
    expect(await hold.now()).toBeTypeOf("function");
  });

  it("waits for a new composition that starts inside the 30 ms", async () => {
    at.start();
    const hold = ask();
    at.end();
    await vi.advanceTimersByTimeAsync(20);
    at.start();
    await vi.advanceTimersByTimeAsync(500);
    expect([await hold.now(), inert()]).toEqual([undefined, false]);
    at.end();
    await vi.advanceTimersByTimeAsync(30);
    expect(await hold.now()).toBeTypeOf("function");
  });

  it("a composition still running at 1,500 ms: null, nothing held, and its end holds nothing", async () => {
    at.start();
    const hold = ask();
    await vi.advanceTimersByTimeAsync(1_499);
    expect(await hold.now()).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect([await hold.now(), inert(), editsHeld()]).toEqual([null, false, false]);
    await vi.advanceTimersByTimeAsync(500);
    at.end();
    await vi.advanceTimersByTimeAsync(1_000);
    expect([inert(), editsHeld(), at.log.length]).toEqual([false, false, 0]);
  });

  it("composing that never stops does not hold the asker for ever", async () => {
    at.start();
    const asked = ask();
    for (let t = 0; t < 1_600; t += 40) {
      await vi.advanceTimersByTimeAsync(20);
      at.end();
      await vi.advanceTimersByTimeAsync(20);
      at.start();
    }
    expect([await asked.now(), editsHeld()]).toEqual([null, false]);
  });

  it("a letter that ended too late to be in the document by 1,500 ms: null, and its timer holds nothing", async () => {
    for (const end of [1_471, 1_490, 1_499]) {
      at.start();
      const hold = ask();
      await vi.advanceTimersByTimeAsync(end);
      at.end();
      await vi.advanceTimersByTimeAsync(1_499 - end);
      expect(await hold.now()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect([await hold.now(), inert(), editsHeld()], String(end)).toEqual([null, false, false]);
      await vi.advanceTimersByTimeAsync(1_000);
      expect([await hold.now(), inert(), editsHeld()], String(end)).toEqual([null, false, false]);
    }
  });

  it("a letter in the document just before 1,500 ms is held", async () => {
    at.start();
    const hold = ask();
    await vi.advanceTimersByTimeAsync(1_469);
    at.end();
    await vi.advanceTimersByTimeAsync(30);
    expect(await hold.now()).toBeTypeOf("function");
  });

  it("a busy page that runs the letter's timer long after 1,500 ms takes no hold", async () => {
    at.start();
    const hold = ask();
    await vi.advanceTimersByTimeAsync(1_400);
    at.end();
    const clock = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 700);
    await vi.advanceTimersByTimeAsync(30);
    clock.mockRestore();
    expect([await hold.now(), inert(), editsHeld()]).toEqual([null, false, false]);
  });

  it("an element that left the page composes nothing, before or during the wait", async () => {
    const gone = { isConnected: true };
    at.start(gone);
    gone.isConnected = false;
    (await held())!();
    const going = { isConnected: true };
    at.start(going);
    const hold = ask();
    await vi.advanceTimersByTimeAsync(100);
    going.isConnected = false;
    await vi.advanceTimersByTimeAsync(30);
    expect(await hold.now()).toBeTypeOf("function");
  });

  it("the limit's own timer, run late, takes no hold either, though the composing element has left meanwhile", async () => {
    const going = { isConnected: true };
    at.start(going);
    const hold = ask();
    going.isConnected = false;
    const clock = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 5_000);
    await vi.advanceTimersByTimeAsync(1_500);
    clock.mockRestore();
    expect([await hold.now(), inert(), editsHeld()]).toEqual([null, false, false]);
  });

  it("an element composing at the limit that leaves before the late timer runs: null, however little late", async () => {
    for (const late of [1, 20, 29, 30, 500]) {
      const going = { isConnected: true };
      at.start(going);
      const hold = ask();
      await vi.advanceTimersByTimeAsync(1_499);
      const clock = vi.spyOn(performance, "now").mockReturnValue(performance.now() + 1 + late);
      going.isConnected = false;
      await vi.advanceTimersByTimeAsync(1);
      clock.mockRestore();
      expect([await hold.now(), inert(), editsHeld()], String(late)).toEqual([null, false, false]);
    }
  });

  it("two holds need two releases, and a release counts once", async () => {
    const [one, two] = [(await held())!, (await held())!];
    one();
    one();
    expect([inert(), editsHeld()]).toEqual([true, true]);
    two();
    expect([inert(), editsHeld()]).toEqual([false, false]);
    one();
    const three = (await held())!;
    two();
    expect(editsHeld()).toBe(true);
    three();
  });

  it("says once, at the last release, how many changes were refused", async () => {
    const refused = vi.fn();
    off = registerSaveSource({ queue: { settled: async () => ({ ok: true, revisions: {} }) }, open: () => [], refused });
    const [one, two] = [(await held())!, (await held())!];
    noteRefusedEdit();
    noteRefusedEdit();
    one();
    expect(refused).not.toHaveBeenCalled();
    two();
    expect(refused.mock.calls).toEqual([[2]]);
    (await held())!();
    expect(refused).toHaveBeenCalledTimes(1);
  });

  describe("letters typed during a hold, which an inert page sends to the body", () => {
    const refused = vi.fn();
    /** How often the release tells it, and with what count, after this was done in a hold. */
    const said = async (during: () => void) => {
      refused.mockClear();
      off = registerSaveSource({ queue: { settled: async () => ({ ok: true, revisions: {} }) }, open: () => [], refused });
      const release = (await held())!;
      during();
      expect(refused).not.toHaveBeenCalled();
      release();
      return refused.mock.calls.map(([count]) => count);
    };

    it("are said once at the release: letters, Option+letter, a dead key, Enter, Backspace, Delete, and Cmd with V, X or one of the last three", async () => {
      expect(await said(() => ["t", "w", "o", " "].forEach((key) => at.press(key)))).toEqual([4]);
      for (const key of ["a", "É", "字", "𝒜", " ", "Enter", "Backspace", "Delete", { key: "ß", altKey: true }, { key: "Dead", altKey: true }, { key: "Backspace", altKey: true },
        { key: "v", metaKey: true }, { key: "V", metaKey: true }, { key: "x", metaKey: true }, { key: "X", metaKey: true },
        { key: "Enter", metaKey: true }, { key: "Backspace", metaKey: true }, { key: "Delete", metaKey: true }])
        expect(await said(() => at.press(key)), JSON.stringify(key)).toEqual([1]);
    });

    it("are not: keys that type nothing, and any other with Cmd or Ctrl", async () => {
      for (const key of ["ArrowLeft", "Shift", "Alt", "Escape", "F1", "PageDown", { key: "s", metaKey: true }, { key: "Tab", metaKey: true }, { key: "Tab", ctrlKey: true }, { key: "a", ctrlKey: true },
        { key: "c", metaKey: true }, { key: "v", ctrlKey: true }, { key: "x", ctrlKey: true }, { key: "v", metaKey: true, ctrlKey: true }])
        expect(await said(() => at.press(key)), JSON.stringify(key)).toEqual([]);
    });

    it("Tab counts in the writing editor, where it indents, and in no other field", async () => {
      expect(await said(() => at.press("Tab"))).toEqual([1]);
      at.is.delete(".writing-surface");
      expect(await said(() => at.press("Tab"))).toEqual([]);
      expect(await said(() => at.press("a"))).toEqual([1]);
    });

    it("are not when the focus was in no place that takes writing", async () => {
      at.is.clear();
      expect(await said(() => ["a", "Enter", "Tab", { key: "v", metaKey: true }, { key: "Enter", metaKey: true }].forEach((key) => at.press(key)))).toEqual([]);
    });

    it("count for a second hold inside the first, which has taken the focus away already", async () => {
      const refused = vi.fn();
      off = registerSaveSource({ queue: { settled: async () => ({ ok: true, revisions: {} }) }, open: () => [], refused });
      const outer = (await held())!;
      at.is.clear();
      const inner = (await held())!;
      at.press("a");
      outer();
      expect(refused).not.toHaveBeenCalled();
      inner();
      expect(refused.mock.calls).toEqual([[1]]);
    });

    it("are not in a caller's own dialog, a letter composed there included, and that composition is waited for as any other", async () => {
      const field = { isConnected: true, tagName: "INPUT" };
      expect(await said(() => {
        at.press("a", field);
        at.start(field);
        at.press("Dead", field);
        at.end();
      })).toEqual([]);
      const next = ask();
      expect(await next.now()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(30);
      (await next.now())!();
    });

    it("are not before a hold, while one still waits for a composition, or after it", async () => {
      expect(await said(() => {})).toEqual([]);
      at.press("a");
      at.start();
      const hold = ask();
      at.press("b");
      at.end();
      await vi.advanceTimersByTimeAsync(30);
      (await hold.now())!();
      at.press("c");
      expect(await said(() => {})).toEqual([]);
    });
  });

  it("the release works after the source and the focused field are gone", async () => {
    const refused = vi.fn();
    const unregister = registerSaveSource({ queue: { settled: async () => ({ ok: true, revisions: {} }) }, open: () => [], refused });
    const release = (await held())!;
    noteRefusedEdit();
    unregister();
    at.field.isConnected = false;
    release();
    expect([inert(), editsHeld(), refused.mock.calls.length, at.log.filter((l) => l.startsWith("focus")).length]).toEqual([false, false, 0, 0]);
  });
});

describe("saveEverything", () => {
  const typed = (p: Project, title = p.title): Project => ({ ...p, title, revision: p.revision + 1 });
  function app(...projects: Project[]) {
    const map = new Map<string, string>();
    const store = { fail: new Set<string>(), hold: null as Promise<void> | null };
    const journal: Journal = {
      getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k), keys: () => [...map.keys()],
    };
    const queue = new SaveQueue(async (c: Change) => {
      if (store.hold) await store.hold;
      if (store.fail.has(c.header.id)) throw Error("disk full.");
    }, journal, () => {});
    const tabs = projects.map(({ id, title }) => ({ id, title }));
    off = registerSaveSource({ queue, open: () => tabs });
    return { queue, store, tabs, map };
  }

  it("without an editor there is nothing to save", async () => {
    expect(await saveEverything()).toEqual({ saved: true, revisions: {} });
  });

  it("a second source replaces the first, whose unregister then does nothing", async () => {
    const source = (n: number) => ({ queue: { settled: async () => ({ ok: true as const, revisions: { n } }) }, open: () => [] });
    const first = registerSaveSource(source(1));
    off = registerSaveSource(source(2));
    first();
    expect(await saveEverything()).toEqual({ saved: true, revisions: { n: 2 } });
    off();
    expect(await saveEverything()).toEqual({ saved: true, revisions: {} });
  });

  it("names each project once, with what went wrong, and says saved when it is", async () => {
    const [a, b, c] = [newProject("Essay"), newProject("Poems"), newProject("Fine")];
    const { queue, store, map } = app(a, b, c);
    map.set("folio.recovery." + b.id, JSON.stringify({ revision: 9, bodies: {} }));
    store.fail.add(a.id);
    queue.open(c.id, c);
    queue.enqueue(typed(c));
    queue.enqueue(typed(a));
    expect(await saveEverything()).toEqual({
      saved: false,
      message: "Your writing in “Essay” could not be saved: disk full. “Poems” has changes that are not saved yet.",
      unsaved: [a.id, b.id],
    });
    store.fail.clear();
    map.delete("folio.recovery." + b.id);
    expect(await saveEverything()).toEqual({ saved: true, revisions: { [a.id]: 2, [c.id]: 2 } });
  });

  it("does not say saved while a section is left in the journal without a header", async () => {
    const p = newProject("Essay");
    const { queue, map } = app(p);
    queue.open(p.id, p);
    const key = `folio.recovery-entry.${p.id}.${p.entries[0].id}.a`;
    map.set(key, JSON.stringify({ ...p.entries[0], title: "Latest title" }));
    expect(await saveEverything()).toEqual({ saved: false, message: "“Essay” has changes that are not saved yet.", unsaved: [p.id] });
    expect([...map.keys()]).toEqual([key]);
  });

  it("still names a project whose tab was closed before or while it was asked", async () => {
    const p = newProject("Closed");
    const { queue, store, tabs } = app(p);
    let land = () => {};
    store.hold = new Promise((r) => (land = r));
    store.fail.add(p.id);
    queue.enqueue(typed(p));
    const asked = saveEverything();
    tabs.length = 0;
    land();
    const answer = { saved: false, message: "Your writing in “Closed” could not be saved: disk full.", unsaved: [p.id] };
    expect(await asked).toEqual(answer);
    expect(await saveEverything()).toEqual(answer);
    off();
    off = registerSaveSource({ queue: { settled: async () => ({ ok: false, problems: [{ id: "x", reason: "journal-left" }] }) }, open: () => [] });
    expect(await saveEverything()).toEqual({ saved: false, message: "A project that is no longer open has changes that are not saved yet.", unsaved: ["x"] });
  });

  it("while a store never answers the hold can be released, and a failed or thrown answer changes nothing about that", async () => {
    const p = newProject("Slow");
    const { queue, store } = app(p);
    store.hold = new Promise(() => {});
    queue.enqueue(typed(p));
    const answered = vi.fn();
    const release = (await held())!;
    void saveEverything().then(answered);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(answered).not.toHaveBeenCalled();
    release();
    expect([inert(), editsHeld()]).toEqual([false, false]);
    for (const settled of [async () => ({ ok: false as const, problems: [] }), async () => Promise.reject(Error("gone"))]) {
      off();
      off = registerSaveSource({ queue: { settled }, open: () => [] });
      const again = (await held())!;
      await saveEverything().catch(() => {});
      expect(editsHeld()).toBe(true);
      again();
      expect(editsHeld()).toBe(false);
    }
  });
});
