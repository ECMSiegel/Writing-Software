import { projectSelectionLabels } from "../actions/defs/projectSelection";
import type { NoticeAction } from "../components/Notice";
import { restoreProject } from "../native/trash";
import { whyOf, wordsOf } from "../save-queue";

/** The Undo of a move to Recently deleted, of one project or several. Its notice names them, so that one restored or
 *  erased since leaves it (`leftRecentlyDeleted`, components/noticeQueue.ts). One that cannot come back is left where
 *  it is, the rest still come, and the reason is said. */
export function trashUndo(
  ids: string[],
  refreshLibrary: () => Promise<unknown>,
  setError: (text: string) => void,
): NoticeAction {
  const restores = [...ids];
  return {
    label: "Undo",
    restores,
    run: async () => {
      const failed: unknown[] = [];
      for (const id of restores) await restoreProject(id).catch((e: unknown) => failed.push(e));
      try {
        await refreshLibrary();
      } catch (e) {
        setError(wordsOf(e));
      }
      if (failed.length) setError(projectSelectionLabels.notRestored(failed.length, whyOf("The reason", failed[0])));
    },
  };
}
