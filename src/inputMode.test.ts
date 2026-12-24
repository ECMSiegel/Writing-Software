import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Mode = typeof import("./inputMode");

let mode: Mode;
let win: EventTarget & { matchMedia: () => { matches: boolean } };
let root: { dataset: Record<string, string> };
let reduced: boolean;

beforeEach(async () => {
  reduced = false;
  win = Object.assign(new EventTarget(), { matchMedia: () => ({ matches: reduced }) });
  root = { dataset: {} };
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", { documentElement: root });
  vi.resetModules();
  mode = await import("./inputMode");
});
afterEach(() => vi.unstubAllGlobals());

const send = (type: string, props: Record<string, number> = {}) => win.dispatchEvent(Object.assign(new Event(type), props));
const move = (movementX: number, movementY: number, screenX: number, screenY: number) =>
  send("pointermove", { movementX, movementY, screenX, screenY });

describe("input mode", () => {
  it("imports without a window or a document", async () => {
    vi.unstubAllGlobals();
    vi.resetModules();
    const bare = await import("./inputMode");
    expect(bare.lastInput()).toBe("key");
    bare.noteInput("pointer");
    expect(bare.lastInput()).toBe("pointer");
  });

  it("starts as key and says so on the root once installed", () => {
    mode.installInputMode();
    expect(mode.lastInput()).toBe("key");
    expect(root.dataset.input).toBe("key");
  });

  it("follows pointerdown, pointerup and keydown", () => {
    mode.installInputMode();
    for (const type of ["pointerdown", "pointerup"]) {
      send("keydown");
      expect([mode.lastInput(), root.dataset.input], type).toEqual(["key", "key"]);
      send(type, { screenX: 1, screenY: 1 });
      expect([mode.lastInput(), root.dataset.input], type).toEqual(["pointer", "pointer"]);
    }
  });

  it("ignores a pointermove that did not move: the layout moved, not the pointer", () => {
    mode.installInputMode();
    send("pointerdown", { screenX: 5, screenY: 5 });
    send("keydown");
    move(0, 0, 5, 5);
    expect(mode.lastInput()).toBe("key");
    move(0, 0, 5, 5);
    expect(root.dataset.input).toBe("key");
  });

  it("counts a pointermove that moved, on either axis", () => {
    mode.installInputMode();
    move(1, 0, 5, 5);
    expect(root.dataset.input).toBe("pointer");
    send("keydown");
    move(0, -1, 5, 5);
    expect(root.dataset.input).toBe("pointer");
  });

  it("counts a move by its new place on screen where the engine reports no movement", () => {
    mode.installInputMode();
    move(0, 0, 5, 5); // the first sighting: nowhere to have moved from
    expect(mode.lastInput()).toBe("key");
    move(0, 0, 6, 5);
    expect(mode.lastInput()).toBe("pointer");
    send("keydown");
    move(0, 0, 6, 7);
    expect(mode.lastInput()).toBe("pointer");
  });

  it("a key noted from outside (the Mac menu bar) wins until the next pointerdown, and marks the root", () => {
    mode.installInputMode();
    send("pointerdown", { screenX: 5, screenY: 5 });
    mode.noteInput("key");
    expect(root.dataset.input).toBe("key");
    move(0, 0, 5, 5);
    expect(mode.lastInput()).toBe("key");
    send("pointerdown", { screenX: 5, screenY: 5 });
    expect(mode.lastInput()).toBe("pointer");
  });

  it("the remover takes every listener away", () => {
    mode.installInputMode()();
    send("pointerdown", { screenX: 1, screenY: 1 });
    send("pointerup", { screenX: 1, screenY: 1 });
    move(1, 1, 9, 9);
    expect(mode.lastInput()).toBe("key");
    mode.noteInput("pointer");
    send("keydown");
    expect(mode.lastInput()).toBe("pointer");
  });

  it("animatesNow: only for a pointer less than a second old, never under Reduce Motion", () => {
    expect(mode.POINTER_FRESH_MS).toBe(1000);
    const at = 50_000;
    vi.spyOn(performance, "now").mockReturnValue(at);
    expect(mode.animatesNow()).toBe(false);
    mode.noteInput("pointer");
    expect(mode.animatesNow()).toBe(true);
    expect(mode.animatesNow(at + 999)).toBe(true);
    expect(mode.animatesNow(at + 1000)).toBe(false);
    reduced = true;
    expect(mode.animatesNow()).toBe(false);
    reduced = false;
    mode.noteInput("key");
    expect(mode.animatesNow()).toBe(false);
    vi.restoreAllMocks();
  });
});
