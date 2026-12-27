import { expect, type Page } from "@playwright/test";

export const undo = (page: Page) => page.keyboard.press("ControlOrMeta+z");
export const redo = (page: Page) => page.keyboard.press("ControlOrMeta+Shift+z");

/** The waits of the specs that follow comments through Undo, over each spec's own reading of what is saved. */
export function historyOf<Stored extends { comments: string[] }>(stored: (page: Page) => Promise<Stored>) {
  const comments = (page: Page, ...where: string[]) => expect.poll(async () => (await stored(page)).comments).toEqual(where);
  const back = (page: Page, state: Stored) => expect.poll(() => stored(page)).toEqual(state);
  /** From the state after the last action: every Undo gives the state before it, every Redo the one after. */
  async function walk(page: Page, states: Stored[]) {
    await back(page, states[states.length - 1]);
    for (let i = states.length - 2; i >= 0; i--) {
      await undo(page);
      await back(page, states[i]);
    }
    for (const state of states.slice(1)) {
      await redo(page);
      await back(page, state);
    }
  }
  return { comments, back, walk };
}
