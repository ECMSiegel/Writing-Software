import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { formatChord, parseChord, sameChord } from "./chords";
import { allActions } from "../actions/registry";
import { exportKeySet, importKeySet } from "../actions/keyset";
import { appStorage } from "../app/sessionState";
import { getSchema } from "@tiptap/core";
import { documentExtensions } from "../editor/extensions";
import {
  RESERVED,
  SHORTCUTS_KEY,
  chordFor,
  chordProblem,
  getShortcutOverrides,
  hintFor,
  shortcutActions,
  readShortcuts,
  resolveChord,
  setShortcutOverrides,
  updateShortcutSet,
  writeShortcuts,
} from "./store";

// The rebindable actions that carry a default chord, in the shape these tests were written for.
const ACTIONS = allActions()
  .filter((a) => a.defaultChord && !a.fixedChord)
  .map((a) => ({
    id: a.id,
    label: a.label,
    scope: a.where,
    default: a.defaultChord!,
  }));
const ev = (o: Partial<KeyboardEvent> & { key: string }) =>
  ({
    code: "",
    metaKey: false,
    shiftKey: false,
    altKey: false,
    ctrlKey: false,
    ...o,
  }) as KeyboardEvent;
const memory = (initial?: string) => {
  let v = initial ?? null;
  return {
    getItem: () => v,
    setItem: (_k: string, x: string) => {
      v = x;
    },
  };
};

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    get length() {
      return values.size;
    },
    clear: () => values.clear(),
    getItem: (key: string) => values.get(key) ?? null,
    key: (index: number) => [...values.keys()][index] ?? null,
    removeItem: (key: string) => values.delete(key),
    setItem: (key: string, value: string) => values.set(key, String(value)),
  } as Storage);
});

afterEach(() => {
  setShortcutOverrides({});
  vi.unstubAllGlobals();
});

describe("chords", () => {
  it("round-trips parse and format, modifiers in control-option-shift-command order", () => {
    const c = parseChord(ev({ key: "F", metaKey: true, shiftKey: true }));
    expect(c).toEqual({ key: "f", meta: true, shift: true });
    expect(formatChord(c)).toBe("⇧⌘F");
    expect(
      formatChord({ key: "k", ctrl: true, alt: true, shift: true, meta: true }),
    ).toBe("⌃⌥⇧⌘K");
    expect(formatChord(parseChord(ev({ key: "Enter", shiftKey: true })))).toBe(
      "⇧↩",
    );
  });
  it("reads Alt chords from the physical key", () => {
    expect(
      parseChord(ev({ key: "¬", code: "KeyL", altKey: true, metaKey: true }))
        .key,
    ).toBe("l");
  });
  it("compares ignoring case and unset modifiers", () => {
    expect(
      sameChord(
        { key: "S", meta: true },
        { key: "s", meta: true, shift: false },
      ),
    ).toBe(true);
    expect(
      sameChord(
        { key: "s", meta: true },
        { key: "s", meta: true, shift: true },
      ),
    ).toBe(false);
  });
});

describe("store", () => {
  it("uses the folio.workspace.shortcuts key", () => {
    expect(SHORTCUTS_KEY).toBe("folio.workspace.shortcuts");
  });
  it("gives defaults when the store is empty or corrupt", () => {
    for (const raw of [
      undefined,
      "not json",
      "[]",
      "null",
      '{"focusMode":5,"bogus":{"key":"a"}}',
    ]) {
      const o = readShortcuts(memory(raw));
      expect(o).toEqual({});
      expect(hintFor("focusMode", o)).toBe("⇧⌘F");
    }
  });
  it("drops overrides for read-only actions", () => {
    expect(readShortcuts(memory('{"insertPageBreak":{"key":"p"}}'))).toEqual(
      {},
    );
  });
  it("writes and reads back overrides", () => {
    const s = memory();
    writeShortcuts(s, { focusMode: { key: "g", meta: true, shift: true } });
    expect(readShortcuts(s).focusMode).toEqual({
      key: "g",
      meta: true,
      shift: true,
    });
  });
  it("resolveChord uses defaults and prefers overrides", () => {
    const press = ev({ key: "f", metaKey: true, shiftKey: true });
    expect(resolveChord(press, {})).toBe("focusMode");
    expect(resolveChord(ev({ key: "s", ctrlKey: true }), {})).toBe("save");
    const o = { focusMode: { key: "g", meta: true, shift: true } };
    expect(resolveChord(press, o)).toBeNull();
    expect(
      resolveChord(ev({ key: "g", metaKey: true, shiftKey: true }), o),
    ).toBe("focusMode");
    expect(hintFor("focusMode", o)).toBe("⇧⌘G");
  });
  it("maps Option+Cmd+S to snapshot and Shift+Cmd+X to strikethrough", () => {
    expect(
      resolveChord(ev({ key: "s", metaKey: true, altKey: true }), {}),
    ).toBe("snapshot");
    expect(
      resolveChord(ev({ key: "X", metaKey: true, shiftKey: true }), {}),
    ).toBe("strikethrough");
    expect(
      resolveChord(ev({ key: "S", metaKey: true, shiftKey: true }), {}),
    ).toBeNull();
    expect(resolveChord(ev({ key: "s", metaKey: true }), {})).toBe("save");
  });
  it("keeps a key the writer saved, on a new default or instead of one", () => {
    const saved = (o: object) => readShortcuts({ getItem: () => JSON.stringify(o) });
    const taken = [
      ["keepAsFragment", { key: "m", meta: true, shift: true }],
      ["commentOnSelection", { key: "m", meta: true, alt: true }],
      ["strikethrough", { key: "x", meta: true, shift: true }],
    ] as const;
    for (const [id, chord] of taken) {
      const kept = saved({ snapshot: chord });
      expect(kept.snapshot, id).toEqual(chord);
      expect(chordFor(id, kept), id).toBeUndefined();
    }
    const own = {
      strikethrough: { key: "j", meta: true, ctrl: true },
      keepAsFragment: { key: "k", meta: true, ctrl: true },
      commentOnSelection: { key: "l", meta: true, ctrl: true },
    };
    expect(saved(own)).toEqual(own);
    for (const [id, chord] of Object.entries(own)) expect(chordFor(id, own), id).toEqual(chord);
  });
  // The order of the marks is part of every saved document: 0.7.0's, with D2's two wherever they join.
  it("keeps the document's marks in their saved order", () => {
    const marks = Object.keys(getSchema(documentExtensions()).marks).filter((m) => m !== "superscript" && m !== "subscript");
    expect(marks).toEqual(["link", "bold", "code", "italic", "strike", "underline", "textFormat"]);
  });
  it("refuses reserved chords and duplicates", () => {
    expect(chordProblem("save", { key: "c", meta: true }, {})).toBe(
      "That shortcut is reserved by macOS.",
    );
    expect(chordProblem("save", { key: "k", meta: true }, {})).toBe(
      "That shortcut is taken by Find in project.",
    );
    expect(chordProblem("save", { key: "s", meta: true }, {})).toBeNull();
    expect(
      chordProblem("focusMode", { key: "g", meta: true, shift: true }, {}),
    ).toBeNull();
  });
  it("keeps defaults unique and unreserved", () => {
    for (const a of ACTIONS) {
      expect(RESERVED.some((r) => sameChord(r, a.default))).toBe(false);
      expect(
        ACTIONS.filter((b) => sameChord(b.default, a.default)),
      ).toHaveLength(1);
    }
  });
});

describe("chordProblem: modifiers and folding (T162)", () => {
  const msg = "Add Command, Control or Option to that shortcut.";
  it("refuses chords with no Command, Control or Option", () => {
    for (const chord of [
      { key: "g" },
      { key: "g", shift: true },
      { key: "Enter" },
      { key: " " },
      { key: "Backspace" },
      { key: "Tab" },
      { key: "ArrowLeft" },
    ]) {
      expect(chordProblem("save", chord, {})).toBe(msg);
    }
  });
  it("still accepts Option chords and function keys", () => {
    expect(chordProblem("save", { key: "j", alt: true }, {})).toBeNull();
    expect(chordProblem("save", { key: "F5" }, {})).toBeNull();
    expect(
      chordProblem("save", { key: "g", meta: true, shift: true }, {}),
    ).toBeNull();
  });
  it("compares Control chords folded into Command", () => {
    expect(chordProblem("newSection", { key: "s", ctrl: true }, {})).toBe(
      "That shortcut is taken by Save.",
    );
    expect(chordProblem("newSection", { key: "c", ctrl: true }, {})).toBe(
      "That shortcut is reserved by macOS.",
    );
  });
});

describe("focusToolbar (X1)", () => {
  it("defaults to Cmd+Alt+T, is listed, unique and accepted by the chord rules", () => {
    expect(ACTIONS.find((a) => a.id === "focusToolbar")?.default).toEqual({
      key: "t",
      meta: true,
      alt: true,
    });
    expect(hintFor("focusToolbar", {})).toBe("⌥⌘T");
    const defaults = ACTIONS.map((a) => formatChord(a.default));
    expect(new Set(defaults).size).toBe(defaults.length);
    expect(
      chordProblem("focusToolbar", { key: "t", meta: true, alt: true }, {}),
    ).toBeNull();
    expect(
      resolveChord(
        ev({ key: "t", code: "KeyT", metaKey: true, altKey: true }),
        {},
      ),
    ).toBe("focusToolbar");
  });
});

describe("readShortcuts drops stored overrides that are now refused (T162 repair)", () => {
  it("drops a stored bare-letter override", () => {
    expect(readShortcuts(memory('{"save":{"key":"g"}}'))).toEqual({});
  });
  it("drops a stored Control chord that collides with another action or a reserved chord", () => {
    expect(
      readShortcuts(memory('{"newSection":{"key":"s","ctrl":true}}')),
    ).toEqual({});
    expect(
      readShortcuts(memory('{"newSection":{"key":"c","ctrl":true}}')),
    ).toEqual({});
  });
  it("keeps valid overrides next to dropped ones, including function keys", () => {
    const raw =
      '{"save":{"key":"g"},"newSection":{"key":"j","alt":true},"focusMode":{"key":"F5"}}';
    expect(readShortcuts(memory(raw))).toEqual({
      newSection: { key: "j", alt: true },
      focusMode: { key: "F5" },
    });
  });
  it("keeps a saved override on a key that is now an editor-library key (T353 repair)", () => {
    // HEAD only refused clashes among rebindable actions, so these were all saved and honoured.
    const raw = JSON.stringify({
      focusMode: { key: "8", meta: true, shift: true },
      keepAsFragment: { key: "7", meta: true, shift: true },
      newSection: { key: "b", meta: true, shift: true },
      findInProject: { key: "0", meta: true, alt: true },
      toggleSidebar: { key: "1", meta: true, alt: true },
      toggleAppearance: { key: "2", meta: true, alt: true },
    });
    expect(readShortcuts(memory(raw))).toEqual(JSON.parse(raw));
  });
  it("still refuses those keys for a new assignment", () => {
    expect(
      chordProblem("focusMode", { key: "8", meta: true, shift: true }, {}),
    ).toMatch(/taken by/);
  });
  // Real presses of the editor-library keys (Shift and Option change the typed key, not the code).
  const libraryKeys = [
    {
      chord: { key: "8", meta: true, shift: true },
      press: ev({ key: "*", code: "Digit8", metaKey: true, shiftKey: true }),
      fixed: "bulletList",
    },
    {
      chord: { key: "7", meta: true, shift: true },
      press: ev({ key: "&", code: "Digit7", metaKey: true, shiftKey: true }),
      fixed: "orderedList",
    },
    {
      chord: { key: "b", meta: true, shift: true },
      press: ev({ key: "B", code: "KeyB", metaKey: true, shiftKey: true }),
      fixed: "blockquote",
    },
    {
      chord: { key: "0", meta: true, alt: true },
      press: ev({ key: "º", code: "Digit0", metaKey: true, altKey: true }),
      fixed: "normalText",
    },
    {
      chord: { key: "1", meta: true, alt: true },
      press: ev({ key: "¡", code: "Digit1", metaKey: true, altKey: true }),
      fixed: "heading1",
    },
    {
      chord: { key: "2", meta: true, alt: true },
      press: ev({ key: "™", code: "Digit2", metaKey: true, altKey: true }),
      fixed: "heading2",
    },
  ];
  it("runs the person's action for a kept override on an editor-library key, whatever the group order (T353 repair 2)", () => {
    for (const id of [
      "findInProject",
      "commandPalette",
      "focusMode",
      "keepAsFragment",
      "newSection",
      "toggleSidebar",
    ]) {
      for (const { chord, press } of libraryKeys) {
        const kept = readShortcuts(memory(JSON.stringify({ [id]: chord })));
        expect(kept, `${id} kept on ${formatChord(chord)}`).toEqual({
          [id]: chord,
        });
        expect(
          resolveChord(press, kept),
          `${id} on ${formatChord(chord)}`,
        ).toBe(id);
      }
    }
  });
  it("leaves the editor-library keys to their own actions when no override claims them, and refuses them for new assignments", () => {
    for (const { chord, press, fixed } of libraryKeys) {
      expect(resolveChord(press, {}), formatChord(chord)).toBe(fixed);
      expect(
        resolveChord(press, {
          findInProject: { key: "j", meta: true, alt: true },
        }),
        formatChord(chord),
      ).toBe(fixed);
      for (const id of ["findInProject", "commandPalette"])
        expect(
          chordProblem(id, chord, {}),
          `${id} on ${formatChord(chord)}`,
        ).toMatch(/taken by/);
    }
  });
  it("treats a formatting action's current key as taken: its default until it is rebound, then its override (MY15 repair)", () => {
    const cmdB = { key: "b", meta: true };
    expect(chordProblem("focusMode", cmdB, {})).toBe(
      "That shortcut is taken by Bold.",
    );
    const rebound = { bold: { key: "g", meta: true, shift: true } };
    expect(chordProblem("focusMode", cmdB, rebound)).toBeNull();
    expect(chordProblem("focusMode", rebound.bold, rebound)).toBe(
      "That shortcut is taken by Bold.",
    );
    expect(resolveChord(ev({ key: "b", metaKey: true }), rebound)).toBeNull();
  });
  it("an old override on a formatting default keeps working and wins the press (MY15 repair)", () => {
    const old = readShortcuts(
      memory(
        '{"focusMode":{"key":"8","meta":true,"shift":true},"findInProject":{"key":"b","meta":true,"shift":true}}',
      ),
    );
    expect(old).toEqual({
      focusMode: { key: "8", meta: true, shift: true },
      findInProject: { key: "b", meta: true, shift: true },
    });
    expect(
      resolveChord(
        ev({ key: "*", code: "Digit8", metaKey: true, shiftKey: true }),
        old,
      ),
    ).toBe("focusMode");
    expect(
      resolveChord(
        ev({ key: "B", code: "KeyB", metaKey: true, shiftKey: true }),
        old,
      ),
    ).toBe("findInProject");
  });
  it("never throws on corrupt storage", () => {
    expect(readShortcuts(memory("{not json"))).toEqual({});
    expect(readShortcuts(memory('{"save":null,"newSection":5}'))).toEqual({});
  });
});

describe("commandPalette (E3)", () => {
  it("is an app-scope action defaulting to Cmd+Shift+P, unreserved and unique", () => {
    const palette = ACTIONS.find((a) => a.id === "commandPalette");
    expect(palette).toMatchObject({
      label: "Command palette",
      scope: "app",
      default: { key: "p", meta: true, shift: true },
    });
    expect(hintFor("commandPalette", {})).toBe("⇧⌘P");
    expect(
      chordProblem("commandPalette", { key: "p", meta: true, shift: true }, {}),
    ).toBeNull();
    expect(
      resolveChord(ev({ key: "P", metaKey: true, shiftKey: true }), {}),
    ).toBe("commandPalette");
  });
  it("no default chord collides with another default or a reserved chord, Control folded into Command", () => {
    const fold = (c: {
      key: string;
      meta?: boolean;
      ctrl?: boolean;
      shift?: boolean;
      alt?: boolean;
    }) => formatChord({ ...c, meta: c.meta || c.ctrl, ctrl: false });
    const seen = new Set<string>();
    for (const a of ACTIONS) {
      const f = fold(a.default);
      expect(seen.has(f), `${a.id} collides on ${f}`).toBe(false);
      seen.add(f);
      expect(
        RESERVED.some((r) => fold(r) === f),
        `${a.id} is reserved`,
      ).toBe(false);
    }
  });
});

describe("a formatting default held by another saved key (T362 third pass)", () => {
  const old = { focusMode: { key: "8", meta: true, shift: true } };
  it("shows no key for Bullet list while Focus mode keeps Shift+Cmd+8", () => {
    expect(chordFor("bulletList", old)).toBeUndefined();
    expect(hintFor("bulletList", old)).toBe("");
    expect(
      resolveChord(ev({ key: "8", metaKey: true, shiftKey: true }), old),
    ).toBe("focusMode");
    expect(hintFor("orderedList", old)).toBe("⇧⌘7");
  });
  it("lets Bullet list take a new key normally", () => {
    const next = { key: "l", meta: true, alt: true };
    expect(chordProblem("bulletList", next, old)).toBeNull();
    expect(chordFor("bulletList", { ...old, bulletList: next })).toEqual(next);
  });
});

describe("shortcut updates remain readable and round-trip", () => {
  it("keeps a deterministic sequence of changes valid, including old formatting overrides", () => {
    const old = {
      focusMode: { key: "8", meta: true, shift: true },
      findInProject: { key: "b", meta: true, shift: true },
    };
    const ids = shortcutActions()
      .filter((action) => !action.fixedChord)
      .map((action) => action.id);
    const fixedChords = allActions()
      .filter((action) => action.fixedChord && action.defaultChord)
      .map((action) => action.defaultChord!);
    const candidates = [
      { key: "g", meta: true, shift: true },
      { key: "j", meta: true, alt: true },
      { key: "8", meta: true, shift: true },
      { key: "b", meta: true, shift: true },
      { key: "s", meta: true },
      { key: "a", meta: true },
      { key: "q", meta: true, shift: true },
    ].filter((candidate) =>
      fixedChords.every((fixed) => !sameChord(candidate, fixed)),
    );
    let seed = 0x362;
    const pick = <T>(items: T[]) => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return items[seed % items.length];
    };
    setShortcutOverrides(old);

    for (let step = 0; step < 48; step += 1) {
      const id = pick(ids);
      if (step % 4 === 0) {
        updateShortcutSet({ type: "change", id, chord: pick(candidates) });
      } else if (step % 4 === 1) {
        updateShortcutSet({ type: "reset", id });
      } else if (step % 4 === 2) {
        updateShortcutSet({ type: "reset-all" });
      }

      const state = getShortcutOverrides();
      expect(readShortcuts(memory(JSON.stringify(state)))).toEqual(state);
      expect(readShortcuts(appStorage())).toEqual(state);
      const assigned = allActions()
        .filter((action) => !action.target)
        .flatMap((action) => {
          const chord = chordFor(action.id, state);
          return chord ? [{ id: action.id, chord }] : [];
        });
      for (let i = 0; i < assigned.length; i += 1) {
        for (let j = i + 1; j < assigned.length; j += 1) {
          expect(
            sameChord(assigned[i].chord, assigned[j].chord),
            `${assigned[i].id} and ${assigned[j].id} share a shortcut after step ${step}`,
          ).toBe(false);
        }
      }

      const beforeImport = JSON.stringify(state);
      const storedBeforeImport = appStorage().getItem(SHORTCUTS_KEY);
      const imported = importKeySet(exportKeySet());
      expect(imported).toEqual({
        applied: Object.keys(state).length,
        refused: [],
      });
      expect(JSON.stringify(getShortcutOverrides())).toBe(beforeImport);
      expect(appStorage().getItem(SHORTCUTS_KEY)).toBe(storedBeforeImport);
    }
  });
});

describe("the Shortcuts list", () => {
  it("leaves out actions that need a right-clicked target and keeps fixed ones", () => {
    const ids = shortcutActions().map((a) => a.id);
    expect(allActions().some((a) => a.target)).toBe(true);
    expect(shortcutActions().some((a) => a.target)).toBe(false);
    expect(ids).toContain("edit.undo");
    expect(ids).toContain("bold");
  });
});

describe("saved keys beat the Find defaults (T397 repair)", () => {
  const mine = [
    { key: "g", meta: true },
    { key: "g", meta: true, shift: true },
    { key: "f", meta: true },
    { key: "f", meta: true, alt: true },
  ];
  for (const chord of mine) {
    it(`keeps a saved ${formatChord(chord)} for another action`, () => {
      const s = memory(JSON.stringify({ focusMode: chord }));
      const read = readShortcuts(s);
      expect(read).toEqual({ focusMode: chord });
      expect(
        resolveChord(
          ev({ key: chord.key, metaKey: true, shiftKey: !!chord.shift, altKey: !!chord.alt }),
          read,
        ),
      ).toBe("focusMode");
      const displaced = allActions().filter(
        (a) => a.yieldsKey && a.defaultChord && sameChord(a.defaultChord, chord),
      );
      expect(displaced).toHaveLength(1);
      expect(chordFor(displaced[0].id, read)).toBeUndefined();
      expect(hintFor(displaced[0].id, read)).toBe("");
    });
  }
  it("lets a new key be recorded over an unused Find default, not over Save", () => {
    expect(chordProblem("focusMode", { key: "g", meta: true, shift: true }, {})).toBeNull();
    expect(chordProblem("focusMode", { key: "s", meta: true }, {})).toMatch(/taken by Save/);
  });
});
