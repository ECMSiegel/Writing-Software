import { wordsOf } from "../save-queue";
import { typedCommentInStoredProject } from "../comments/typedCommentInStoredProject";
import { holdEdits, STILL_TYPING } from "./saveGate";

export type QuitSteps = {
  save: () => Promise<void>;
  backup: () => Promise<void>;
  /** Ends the app. It can answer a moment before the page is gone. */
  finish: () => Promise<void>;
  setBusy: (busy: boolean) => void;
  setError: (text: string) => void;
  /** A comment whose text waits for its card's Save button. */
  typedComment?: () => Promise<string | undefined>;
};

/**
 * The one way out of the Mac app, for Cmd+Q and the window's close button. Edits are held before the last save and
 * until the app is gone: nothing asks the save queue again after it. Every end that leaves the app open gives the
 * page back. A quit asked for while one runs is ignored. `before` goes in front of the reason a step failed.
 */
export function makeQuit({ save, backup, finish, setBusy, setError, typedComment = typedCommentInStoredProject }: QuitSteps): (before?: string) => Promise<void> {
  let running = false;
  return async (before = "") => {
    if (running) return;
    running = true;
    setError("");
    setBusy(true);
    let release: (() => void) | null = null;
    let leaving = false;
    try {
      release = await holdEdits();
      if (!release) {
        setError(STILL_TYPING);
        return;
      }
      await save();
      let title: string | undefined;
      try {
        title = await typedComment();
      } catch (e) {
        setError(`Could not check for an unsaved comment. ${wordsOf(e)}`);
        return;
      }
      if (title) {
        setError(`A comment typed in “${title}” is not saved yet. Turn on Comments in that project, save or cancel the comment, then quit again.`);
        return;
      }
      await backup();
      await finish();
      leaving = true; // still held, still running: the app is going
    } catch (e) {
      setError(before + wordsOf(e));
    } finally {
      if (!leaving) {
        release?.();
        running = false;
        setBusy(false);
      }
    }
  };
}
