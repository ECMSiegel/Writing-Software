import { storage } from "../storage";
import { home } from "../storeHomes/home";
import { typedCommentIn } from "./commentViewStore";

/**
 * Checks typed comment text against the saved project, skipping projects no longer in the library. One listed as
 * damaged is still there: it is read too, and a read that fails is the caller's to tell.
 */
export function typedCommentInStoredProject(): Promise<string | undefined> {
  return typedCommentIn(async (id) => {
    const { projects, damaged } = await storage.list();
    return damaged.includes(id) || projects.some((project) => project.id === id) ? home().loadRaw(id) : null;
  });
}
