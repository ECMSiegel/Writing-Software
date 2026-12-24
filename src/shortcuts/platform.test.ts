// Keys on a Mac and off it: what is shown, what a press records, and that the shown key is the one
// that works. Node has a `navigator` of its own, so every case says which one it means.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { allActions, hintFor, labelWithHint } from "../actions/registry";
import { pasteKeyMessage } from "../native/clipboard";
import { formatChord, isModifierOnly, parseChord } from "./chords";
import { isMacPlatform } from "./platform";
import {
  BROWSER_RESERVED,
  checkOverrides,
  chordProblem,
  resolveChord,
  setShortcutOverrides,
  updateShortcutSet,
} from "./store";

const ev = (o: Partial<KeyboardEvent> & { key: string }) =>
  ({ code: "", metaKey: false, shiftKey: false, altKey: false, ctrlKey: false, ...o }) as KeyboardEvent;
const on = (platform: string, hint?: string) =>
  vi.stubGlobal("navigator", { platform, ...(hint === undefined ? {} : { userAgentData: { platform: hint } }) });
const windows = () => on("Win32");
const mac = () => on("MacIntel");

beforeEach(() => {
  vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {} });
});
afterEach(() => {
  setShortcutOverrides({});
  vi.unstubAllGlobals();
});

describe("isMacPlatform", () => {
  it("is true with no navigator, and on Mac, iPhone and iPad", () => {
    vi.stubGlobal("navigator", undefined);
    expect(isMacPlatform()).toBe(true);
    for (const name of ["MacIntel", "iPhone", "iPad"]) {
      on(name);
      expect(isMacPlatform(), name).toBe(true);
    }
    for (const name of ["Win32", "Linux x86_64", "Linux armv8l"]) {
      on(name);
      expect(isMacPlatform(), name).toBe(false);
    }
  });

  it("reads userAgentData first, and platform when that is missing or empty", () => {
    on("MacIntel", "Windows");
    expect(isMacPlatform()).toBe(false);
    on("Win32", "macOS");
    expect(isMacPlatform()).toBe(true);
    on("MacIntel", "");
    expect(isMacPlatform()).toBe(true);
  });
});

describe("what is shown", () => {
  it("writes the key in words on Windows", () => {
    windows();
    expect(hintFor("bold")).toBe("Ctrl+B");
    expect(labelWithHint("bold")).toBe("Bold (Ctrl+B)");
    expect(hintFor("commentOnSelection")).toBe("Ctrl+Alt+M");
    expect(hintFor("strikethrough")).toBe("Ctrl+Shift+X");
    expect(hintFor("insertPageBreak")).toBe("Shift+Enter");
    expect(pasteKeyMessage()).toBe("Press Ctrl+V to paste with its look.");
    const names = ["Enter", "Tab", "Escape", "Backspace", "Delete", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", " ", "F5"];
    expect(names.map((key) => formatChord({ key }))).toEqual(
      ["Enter", "Tab", "Esc", "Backspace", "Delete", "Up", "Down", "Left", "Right", "Space", "F5"]);
  });

  it("shows no Mac sign for any command", () => {
    windows();
    for (const { id } of allActions()) expect(hintFor(id), id).not.toMatch(/[⌘⌥⇧⌃↩⇥⎋⌫⌦]/);
  });

  it("is unchanged on a Mac and with no navigator", () => {
    for (const set of [mac, () => vi.stubGlobal("navigator", undefined)]) {
      set();
      expect(labelWithHint("bold")).toBe("Bold (⌘B)");
      expect(hintFor("commentOnSelection")).toBe("⌥⌘M");
      expect(pasteKeyMessage()).toBe("Press ⌘V to paste with its look.");
    }
  });
});

describe("what a press records", () => {
  it("is the app's own key for Ctrl on Windows, and the Windows key is ignored", () => {
    windows();
    expect(parseChord(ev({ key: "X", ctrlKey: true, shiftKey: true }))).toEqual({ key: "x", meta: true, shift: true });
    expect(parseChord(ev({ key: "b", metaKey: true }))).toEqual({ key: "b" });
    const result = updateShortcutSet(
      { type: "change", id: "focusMode", chord: parseChord(ev({ key: "J", ctrlKey: true, shiftKey: true })) },
      {},
      setShortcutOverrides,
    );
    expect(result.next).toEqual({ focusMode: { key: "j", meta: true, shift: true } });
    expect(hintFor("focusMode")).toBe("Ctrl+Shift+J");
    expect(resolveChord(ev({ key: "J", ctrlKey: true, shiftKey: true }), result.next)).toBe("focusMode");
    expect(resolveChord(ev({ key: "J", metaKey: true, shiftKey: true }), result.next)).toBeNull();
  });

  it("keeps Command and Control apart on a Mac", () => {
    mac();
    expect(parseChord(ev({ key: "b", metaKey: true }))).toEqual({ key: "b", meta: true });
    expect(parseChord(ev({ key: "b", ctrlKey: true }))).toEqual({ key: "b", ctrl: true });
  });

  it("is nothing while only AltGr is down", () => {
    expect(isModifierOnly({ key: "AltGraph" })).toBe(true);
  });
});

describe("AltGr types, and never runs a command", () => {
  // Chrome and Firefox drop Ctrl and Alt and say AltGraph; the specification only encourages it, so both ways are tried.
  const typed = (key: string, code: string, held: boolean) =>
    ({ ...ev({ key, code, ctrlKey: held, altKey: held }), getModifierState: (m: string) => m === "AltGraph" }) as KeyboardEvent;

  it.each([
    ["AltGr+2 on Spanish", "@", "Digit2"],
    ["AltGr+S on Polish", "ś", "KeyS"],
    ["AltGr+Q on German", "@", "KeyQ"],
    ["AltGr+0 on French", "@", "Digit0"],
    ["AltGr+2 on French, a dead key", "Dead", "Digit2"],
  ])("%s", (_, key, code) => {
    windows();
    const saved = { focusMode: { key: "q", meta: true, alt: true } };
    for (const held of [false, true]) {
      expect(parseChord(typed(key, code, held))).toEqual({ key });
      expect(resolveChord(typed(key, code, held), saved)).toBeNull();
      expect(chordProblem("focusMode", parseChord(typed(key, code, held)), {})).toBe("Add Ctrl or Alt to that shortcut.");
    }
  });

  it("leaves a real Ctrl+Alt alone, on a digit and on a layout with other letters", () => {
    windows();
    const real = (key: string, code: string) =>
      ({ ...ev({ key, code, ctrlKey: true, altKey: true }), getModifierState: () => false }) as KeyboardEvent;
    expect(resolveChord(real("2", "Digit2"), {})).toBe("heading2");
    expect(resolveChord(real("é", "Digit2"), {})).toBe("heading2");
    expect(resolveChord(real("ь", "KeyM"), {})).toBe("commentOnSelection");
  });
});

describe("a key saved with Control on a Mac, read on Windows", () => {
  const saved = { focusMode: { key: "j", ctrl: true } };

  it("is kept as saved, shown with Ctrl, and Ctrl runs it", () => {
    windows();
    expect(checkOverrides(saved).kept).toEqual(saved);
    setShortcutOverrides(saved);
    expect(hintFor("focusMode")).toBe("Ctrl+J");
    expect(resolveChord(ev({ key: "j", ctrlKey: true }), saved)).toBe("focusMode");
  });

  it("still needs Control on a Mac", () => {
    mac();
    expect(resolveChord(ev({ key: "j", ctrlKey: true }), saved)).toBe("focusMode");
    expect(resolveChord(ev({ key: "j", metaKey: true }), saved)).toBeNull();
  });

  it("with Command too, says the Windows key it can never be pressed with", () => {
    windows();
    expect(formatChord({ key: "k", ctrl: true, meta: true })).toBe("Ctrl+Win+K");
  });
});

describe("refusals and the browser's own keys", () => {
  it("names the keys of the keyboard in hand", () => {
    windows();
    expect(chordProblem("bold", { key: "j" }, {})).toBe("Add Ctrl or Alt to that shortcut.");
    expect(chordProblem("bold", { key: "c", meta: true }, {})).toBe("That shortcut is reserved.");
    mac();
    expect(chordProblem("bold", { key: "j" }, {})).toBe("Add Command, Control or Option to that shortcut.");
    expect(chordProblem("bold", { key: "c", meta: true }, {})).toBe("That shortcut is reserved by macOS.");
  });

  it("lists the keys some browser keeps, without refusing them", () => {
    windows();
    expect(BROWSER_RESERVED.map((c) => formatChord(c))).toEqual(["Ctrl+Shift+N", "Ctrl+Shift+P"]);
    const chord = { key: "n", meta: true, shift: true };
    expect(checkOverrides({ newSection: chord }).refused).toEqual([]);
  });
});
