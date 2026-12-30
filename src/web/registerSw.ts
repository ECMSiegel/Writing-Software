// The browser version's worker (web/sw/sw.template.js) and the way onto a new version (CONTRACTS K2, K3.5).
import { atWork } from "../app/atWork";
import { wordsOf } from "../save-queue";
import { handOver, WORK_MS, type Given } from "./handoff";
import { lateParts } from "./lateParts";

const READY = "A new version is ready.";
const NOT_STARTED = "The update did not start. Try again.";
/** How long an update waits for the new worker to take over. */
const START_MS = 10_000;

let registration: ServiceWorkerRegistration | undefined;
let tell: ((text: string) => void) | undefined;
/** Another version has taken over since this page was loaded. */
let old = false;
/** The app is on this page. It alone can hold unsaved words, so then the page is never loaded anew by itself. */
let app = false;
const COPY_FAILED = "folio.web.copyFailed";
let leave = () => location.reload();

/** A page with no app loses nothing by going to the new version; a copy it is still making goes first. */
const loadAnew = (): unknown => !app && (atWork() ? setTimeout(loadAnew, 1000) : leave());

/** Asked as the app is about to be shown. False: a newer version has taken over, and this page is on its way to it. */
export function mayShowApp(): boolean {
  app ||= !old;
  return app;
}

/** As the page starts, the gate page too. `takeOff` takes the app off the page and loads it anew. */
export function watchUpdates(takeOff: () => void): void {
  leave = takeOff;
  const workers = navigator.serviceWorker;
  let from = workers?.controller;
  // A page fetched past the worker (Shift and Reload) has none in charge of it: then the one that is there counts.
  if (!from) workers?.getRegistration().then((found) => (from ??= found?.active ?? null), () => {});
  // The app is not reloaded from here: only an update still being waited for does that (applyUpdate). This one may
  // come late, with the writer typing again.
  workers?.addEventListener("controllerchange", () => {
    // From none, or the same: the first worker, which holds this very version.
    if (from && from !== workers.controller) {
      old = true;
      tell?.(READY);
      // Not at once, as after a wipe (wipe.ts): the tab that asked for the update gets the writer's lock back first.
      setTimeout(loadAnew, 3000);
    }
    from = workers.controller;
  });
}

/**
 * Registers the worker, and calls `say` whenever there is a new version to go to. Without a worker the app works as
 * before. A copy that cannot be made is `told` of once, and again only after one could be made in between.
 */
export async function registerServiceWorker(say: (text: string) => void, told: (text: string) => void): Promise<void> {
  const failed = () => {
    if (localStorage.getItem(COPY_FAILED)) return;
    told(navigator.serviceWorker.controller
      ? "A newer version could not be kept in this browser, so you stay on the one you have."
      : "This browser could not keep the app for use with no network.");
    try {
      localStorage.setItem(COPY_FAILED, "1");
    } catch {
      // Full storage: told again at the next load.
    }
  };
  tell = say;
  // Once a worker is in charge the code comes from its copy, and an update that waits is told of without delay.
  if (!navigator.serviceWorker?.controller) await lateParts();
  // A part of this version that is no longer anywhere. With no network a reload would only lose the page, unless a
  // newer version has taken over and is kept here (the worker that switches itself off keeps none).
  addEventListener("vite:preloadError", async () => {
    if (navigator.onLine || (old && (await caches.keys()).length)) say("Reload to get the newest version.");
  });
  const workers = navigator.serviceWorker;
  const found = (registration = await workers?.register("/sw.js").catch(() => undefined));
  if (old || found?.waiting) say(READY);
  if (!found) return void (workers && failed());
  // Only a worker that is there to remove itself listens to this.
  found.active?.postMessage("REGISTERED");
  const watch = () => {
    // Asked here and not at the event: Safari may put the first worker in charge before it says that it is installed.
    // The active one, not the one in charge: a page fetched past the worker has none.
    const { active } = found;
    const next = found.installing;
    // Its first change is one of two: installed, or given up.
    next?.addEventListener("statechange", () => {
      if (next.state === "redundant") return failed();
      localStorage.removeItem(COPY_FAILED);
      if (active) say(READY);
    }, { once: true });
  };
  watch();
  found.addEventListener("updatefound", watch);
  // The browser looks for a new version when a page is loaded; a tab can stay open for weeks.
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden) found.update().catch(() => {});
  });
}

/** Asks the waiting worker to take over. True once it has, or when none waits because it already did. */
function takenOver(): Promise<boolean> {
  const waiting = registration?.waiting;
  if (!waiting) return Promise.resolve(true);
  return new Promise((resolve) => {
    const end = (done: boolean) => {
      clearTimeout(timer);
      navigator.serviceWorker.removeEventListener("controllerchange", yes);
      resolve(done);
    };
    const yes = () => end(true);
    const timer = setTimeout(end, START_MS, false);
    navigator.serviceWorker.addEventListener("controllerchange", yes);
    waiting.postMessage("SKIP_WAITING");
  });
}

/** K2's order: hold edits, save everything, and only then take the new version and load the page anew. */
export async function applyUpdate(): Promise<{ applied: true } | { applied: false; message: string }> {
  // A save that never answers must not keep the page held: then the hold is released, and a late answer is ignored.
  const givenUp = new AbortController();
  let clock: ReturnType<typeof setTimeout> | undefined;
  const hung = new Promise<Given>((resolve) => {
    clock = setTimeout(() => {
      givenUp.abort();
      resolve({ saved: false, message: NOT_STARTED });
    }, WORK_MS);
  });
  let given: Given | undefined;
  let message = NOT_STARTED;
  try {
    given = await Promise.race([handOver(leave)(givenUp.signal), hung]);
    clearTimeout(clock);
    // Its hint is written for another tab.
    if (!given.saved) return { applied: false, message: given.message.replace("tab there", "tab") };
    if (await takenOver()) {
      await given.leave();
      return { applied: true };
    }
  } catch (e) {
    message = wordsOf(e);
  }
  if (given?.saved) given.stay();
  return { applied: false, message };
}
