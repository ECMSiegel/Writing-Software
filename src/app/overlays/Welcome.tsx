import { useEffect, useRef, useState } from "react";
import type { AppContext } from "../../actions/context";
import type { Question } from "../../carry/bringBack";
import { BringBackDialog } from "../../carry/BringBackDialog";
import { storage } from "../../storage";
import { bringWelcome, isFirstVisit, welcomedId } from "../../web/welcome";
import { dialogUp } from "../dialogUp";
import { defineOverlay } from "../overlays";

const openers = new Set<() => void>();
/** "About" (Settings > General > Updates): the Welcome project that is here, or brought in again. */
export function showWelcome() {
  for (const open of openers) open();
}

const NOT_HAD = "The Welcome project could not be loaded -- check the connection, then try again.";
let looked = false;

/** The browser version only. */
function Welcome({ ctx }: { ctx: AppContext }) {
  const app = useRef(ctx);
  app.current = ctx;
  const [question, setQuestion] = useState<Question | null>(null);
  const ready = Boolean(ctx.app.openProjectLink);
  const show = async (id: string) => {
    await app.current.refreshLibrary();
    await app.current.app.openProjectLink?.(id, null);
  };

  // A first visit. Once the app has read the list, so that nothing else is being opened.
  useEffect(() => {
    if (!ready || looked) return;
    looked = true;
    void (async () => {
      if (!(await isFirstVisit())) return;
      // Somebody who has already gone on to something else is not taken from it. Nothing is said if it fails.
      await bringWelcome(async (id) => {
        const { onProjects } = app.current;
        if (onProjects && !dialogUp()) await show(id);
        else await app.current.refreshLibrary();
      }, { ask: () => {}, tell: () => {} });
    })().catch(() => {});
  }, [ready]);

  useEffect(() => {
    let busy = false;
    const open = async () => {
      if (busy) return;
      busy = true;
      try {
        const id = welcomedId();
        if (id && (await storage.list()).projects.some((p) => p.id === id)) await show(id);
        else if (!(await bringWelcome(show, { ask: setQuestion, tell: app.current.notify }))) app.current.notify(NOT_HAD);
      } finally {
        busy = false;
      }
    };
    const pressed = () => void open().catch(() => app.current.notify(NOT_HAD));
    openers.add(pressed);
    return () => void openers.delete(pressed);
  }, []);

  // The editor follows no link. In the Welcome project a plain press does, or its links would be dead.
  useEffect(() => {
    const follow = (e: MouseEvent) => {
      const href = (e.target as Element).closest?.(".ProseMirror a[href]")?.getAttribute("href");
      if (!href || !/^(https:\/\/|\/(?!\/))/.test(href) || app.current.project?.id !== welcomedId()) return;
      if (e.button || e.shiftKey || e.altKey || !getSelection()?.isCollapsed) return;
      window.open(href, "_blank", "noopener,noreferrer");
    };
    document.addEventListener("click", follow);
    return () => document.removeEventListener("click", follow);
  }, []);

  return question && <BringBackDialog question={question} onClose={() => setQuestion(null)} />;
}

// The compile-time test that picks the web home (storeHomes/home.ts), so no other build holds any of this.
if (import.meta.env.VITE_FOLIO_HOME === "web")
  defineOverlay({ id: "welcome", render: (ctx) => <Welcome ctx={ctx} /> });
