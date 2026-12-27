import { useEffect, useState, type RefObject } from "react";
import type { Project } from "../model";
import { desktop } from "../storage";
import { whileMounted } from "./whileMounted";

type MirrorError = { id: string; text: string };

/**
 * What went wrong with the readable copies of a project. The message can outlast its project's time on screen, so it
 * goes only when the copies of that very project were written: `written` says whose were (no id: everybody's) (F8).
 * Closing the banner takes it away too, without an id; a failure in the project on screen, Retry or Quit says it again.
 */
export function useMirrorError(current: RefObject<Project | null>) {
  const [mirrorError, setMirrorError] = useState<MirrorError | null>(null);
  const [written] = useState(() => (id?: string) => setMirrorError((was) => (id && was?.id !== id ? was : null)));
  useEffect(() => {
    if (!desktop) return;
    return whileMounted(import("@tauri-apps/api/event").then(({ listen }) =>
      listen<{ id: string; error: string | null }>(
        "folio:mirror-status",
        ({ payload: { id, error } }) => {
          if (error === null) written(id);
          else if (id === current.current?.id) setMirrorError({ id, text: error });
        },
      ),
    ));
  }, []);
  return { mirrorError: mirrorError?.text ?? "", written };
}
