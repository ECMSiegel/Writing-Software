import { afterEach, describe, expect, it, vi } from "vitest";
import { holdEdits, registerSaveSource, setGateDomForTesting } from "../app/saveGate";
import {
  pasteKeyMessage,
  plainPasteArmed,
  runClipboardWith,
  type ClipboardEnv,
  type ClipboardItemLike,
} from "./clipboard";

/** A clipboard item as the browser hands it over. */
function item(parts: Record<string, string>): ClipboardItemLike {
  return {
    types: Object.keys(parts),
    getType: async (type) => {
      if (!(type in parts)) throw new Error(`no ${type}`);
      return new Blob([parts[type]], { type });
    },
  };
}

let clock = 1_000_000;
/** Stands for the element a paste was asked for. */
const PLACE = {} as Element;

function fake(over: Partial<ClipboardEnv> = {}) {
  const env = {
    desktop: false,
    invoke: vi.fn(async (_name: string) => {}),
    read: vi.fn(async () => [item({ "text/html": "<p><strong>bold</strong></p>", "text/plain": "bold" })]),
    readText: vi.fn(async () => "bold"),
    execCommand: vi.fn((_name: string) => true),
    aim: (): (() => Element | null) => () => PLACE,
    deliver: vi.fn((_data: { html?: string; text: string }, _at?: Element) => {}),
    now: () => clock,
    plainKeyHint: () => "",
  };
  return Object.assign(env, over) as typeof env;
}

const refused = async () => {
  throw new DOMException("Read permission denied.", "NotAllowedError");
};

// The armed flag is one per page: never leave it set for the next test.
afterEach(() => {
  plainPasteArmed();
});

describe("in the Mac app", () => {
  it("cut, copy and paste send the Mac's own command and build nothing here", async () => {
    for (const action of ["cut", "copy", "paste"] as const) {
      const env = fake({ desktop: true });
      await runClipboardWith(env, action);
      expect(env.invoke.mock.calls).toEqual([[action]]);
      expect(env.deliver).not.toHaveBeenCalled();
      expect(env.read).not.toHaveBeenCalled();
      expect(env.readText).not.toHaveBeenCalled();
      expect(env.execCommand).not.toHaveBeenCalled();
      expect(plainPasteArmed()).toBe(false);
    }
  });

  it("a plain paste sends the plain command, with the flag already up when it is sent", async () => {
    let armedWhenSent = false;
    const env = fake({
      desktop: true,
      invoke: vi.fn(async () => {
        armedWhenSent = plainPasteArmed();
      }),
    });
    await runClipboardWith(env, "pastePlain");
    expect(env.invoke.mock.calls).toEqual([["pasteAsPlainText"]]);
    expect(env.deliver).not.toHaveBeenCalled();
    expect(armedWhenSent).toBe(true);
  });

  it("the flag is true once, and only for a second after the plain paste", async () => {
    const env = fake({ desktop: true });
    await runClipboardWith(env, "pastePlain");
    clock += 999;
    expect(plainPasteArmed()).toBe(true);
    expect(plainPasteArmed()).toBe(false);

    await runClipboardWith(env, "pastePlain");
    clock += 1000;
    expect(plainPasteArmed()).toBe(false);
  });

  it("a paste that keeps its look clears a plain paste nobody used", async () => {
    const env = fake({ desktop: true });
    await runClipboardWith(env, "pastePlain");
    await runClipboardWith(env, "paste");
    expect(plainPasteArmed()).toBe(false);
  });

  it("a plain paste the Mac refuses leaves the flag down and says so", async () => {
    const env = fake({ desktop: true, invoke: vi.fn(async () => Promise.reject("refused")) });
    await expect(runClipboardWith(env, "pastePlain")).rejects.toThrow("refused");
    expect(plainPasteArmed()).toBe(false);
  });
});

describe("in a browser", () => {
  it("paste delivers the look and the words together", async () => {
    const env = fake();
    await runClipboardWith(env, "paste");
    expect(env.deliver.mock.calls).toEqual([[{ html: "<p><strong>bold</strong></p>", text: "bold" }, PLACE]]);
    expect(env.readText).not.toHaveBeenCalled();
    expect(env.invoke).not.toHaveBeenCalled();
    expect(plainPasteArmed()).toBe(false);
  });

  it("the clipboard is read inside the click, before anything is awaited", () => {
    const env = fake();
    void runClipboardWith(env, "paste");
    expect(env.read).toHaveBeenCalledTimes(1);
    const plain = fake();
    void runClipboardWith(plain, "pastePlain");
    expect(plain.readText).toHaveBeenCalledTimes(1);
  });

  it("a clipboard with only words pastes the words", async () => {
    const env = fake({ read: vi.fn(async () => [item({ "text/plain": "words" })]) });
    await runClipboardWith(env, "paste");
    expect(env.deliver.mock.calls).toEqual([[{ text: "words" }, PLACE]]);
  });

  it("an empty clipboard pastes nothing and is not an error", async () => {
    const env = fake({ read: vi.fn(async () => []) });
    await runClipboardWith(env, "paste");
    expect(env.deliver).not.toHaveBeenCalled();
  });

  it("where the look cannot be read, paste names the key, pastes nothing and never falls back to plain", async () => {
    const cannot: Partial<ClipboardEnv>[] = [
      { read: undefined },
      { read: vi.fn(refused) },
      { read: vi.fn(async () => [{ types: ["text/html"], getType: refused }]) },
      { read: vi.fn(async () => [item({ "image/png": "x" })]) },
    ];
    for (const over of cannot) {
      const env = fake(over);
      await expect(runClipboardWith(env, "paste")).rejects.toThrow(pasteKeyMessage());
      expect(env.deliver).not.toHaveBeenCalled();
      expect(env.readText).not.toHaveBeenCalled();
    }
    expect(pasteKeyMessage()).toBe("Press ⌘V to paste with its look.");
  });

  it("a plain paste delivers words only, and the flag is up while it lands and down after", async () => {
    let armedAtDelivery = false;
    const env = fake({
      deliver: vi.fn(() => {
        armedAtDelivery = plainPasteArmed();
      }),
    });
    await runClipboardWith(env, "pastePlain");
    expect(env.deliver.mock.calls).toEqual([[{ text: "bold" }, PLACE]]);
    expect(env.read).not.toHaveBeenCalled();
    expect(armedAtDelivery).toBe(true);

    await runClipboardWith(fake(), "pastePlain"); // lands where nobody asks about the flag
    expect(plainPasteArmed()).toBe(false);
  });

  it("a plain paste whose place is gone or changed after the read delivers nothing and says so", async () => {
    let moved = false;
    const env = fake({
      aim: () => () => (moved ? null : PLACE),
      readText: vi.fn(async () => {
        moved = true;
        return "bold";
      }),
    });
    await expect(runClipboardWith(env, "pastePlain")).rejects.toThrow("Nothing was pasted. The place you were pasting into changed.");
    expect(env.deliver).not.toHaveBeenCalled();
    expect(plainPasteArmed()).toBe(false);
  });

  it("an ordinary paste whose place is gone or changed after the read delivers nothing and says so", async () => {
    let moved = false;
    const env = fake({
      aim: () => () => (moved ? null : PLACE),
      read: vi.fn(async () => {
        moved = true;
        return [item({ "text/plain": "bold" })];
      }),
    });
    await expect(runClipboardWith(env, "paste")).rejects.toThrow("Nothing was pasted. The place you were pasting into changed.");
    expect(env.deliver).not.toHaveBeenCalled();
  });

  it("a paste whose read ends while the page is held delivers nothing and counts as a refused change", async () => {
    setGateDomForTesting({ root: () => null, active: () => null, selection: () => () => {}, listen: () => () => {} });
    const said: number[] = [];
    const off = registerSaveSource({ queue: { settled: async () => ({ ok: true, revisions: {} }) }, open: () => [], refused: (n) => void said.push(n) });
    try {
      for (const action of ["paste", "pastePlain"] as const) {
        const release = await holdEdits();
        const env = fake();
        await runClipboardWith(env, action);
        expect(env.deliver).not.toHaveBeenCalled();
        release!();
      }
      expect(said).toEqual([1, 1]);
    } finally {
      off();
      setGateDomForTesting(null);
    }
  });

  it("the second starts when the words land, not while the browser asks for permission", async () => {
    let armedAtDelivery = false;
    const env = fake({
      readText: vi.fn(async () => {
        clock += 5000;
        return "bold";
      }),
      deliver: vi.fn(() => {
        armedAtDelivery = plainPasteArmed();
      }),
    });
    await runClipboardWith(env, "pastePlain");
    expect(armedAtDelivery).toBe(true);
  });

  it("a refused plain paste leaves the flag down, pastes nothing, and names the key when there is one", async () => {
    for (const readText of [undefined, vi.fn(refused)]) {
      const env = fake({ readText });
      await expect(runClipboardWith(env, "pastePlain")).rejects.toThrow(
        /^The browser did not allow paste from the menu\.$/,
      );
      expect(plainPasteArmed()).toBe(false);
      expect(env.deliver).not.toHaveBeenCalled();
    }
    const keyed = fake({ readText: vi.fn(refused), plainKeyHint: () => "⇧⌘V" });
    await expect(runClipboardWith(keyed, "pastePlain")).rejects.toThrow(
      /^The browser did not allow paste from the menu\. Press ⇧⌘V to paste without formatting\.$/,
    );
  });

  it("cut and copy are the browser's own, inside the click, and say when they are refused", async () => {
    for (const action of ["cut", "copy"] as const) {
      const env = fake();
      const done = runClipboardWith(env, action);
      expect(env.execCommand.mock.calls).toEqual([[action]]);
      await done;
      const no = fake({ execCommand: vi.fn(() => false) });
      await expect(runClipboardWith(no, action)).rejects.toThrow(
        `The browser did not allow ${action} from the menu.`,
      );
    }
  });
});
