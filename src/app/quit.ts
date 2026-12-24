import { wordsOf } from "../save-queue";
import { holdEdits, STILL_TYPING } from "./saveGate";

/** The editor puts a letter in the document up to 20 ms after it is on the screen. */
const LETTER_LANDS_MS = 30;

export type QuitSteps = {
  save: () => Promise<void>;
  backup: () => Promise<void>;
  /** Ends the app. It can answer a moment before the page is gone. */
  finish: () => Promise<void>;
  setBusy: (busy: boolean) => void;
  setError: (text: string) => void;
};

/**
 * The one way out of the Mac app, for Cmd+Q and the window's close button. Edits are held before the last save and
 * until the app is gone: nothing asks the save queue again after it. Every end that leaves the app open gives the
 * page back. A quit asked for while one runs is ignored. `before` goes in front of the reason a step failed.
 */
export function makeQuit({ save, backup, finish, setBusy, setError }: QuitSteps): (before?: string) => Promise<void> {
  let running = false;
  return async (before = "") => {
    if (running) return;
    running = true;
    setError("");
    setBusy(true);
    let release: (() => void) | null = null;
    try {
      await new Promise((landed) => setTimeout(landed, LETTER_LANDS_MS));
      release = await holdEdits();
      if (release) {
        await save();
        await backup();
        await finish();
        return; // still held, still running: the app is going
      }
      setError(STILL_TYPING);
    } catch (e) {
      setError(before + wordsOf(e));
    }
    release?.();
    running = false;
    setBusy(false);
  };
}
