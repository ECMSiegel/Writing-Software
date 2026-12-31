/**
 * The store the interface reads (web launch plan, Contract 3), for useSyncExternalStore, and what ties the engine to
 * the page. Only the tab that writes starts it (web/WriterGate).
 */
import { wordsOf } from "../save-queue";
import { onStored } from "../storeHomes/web/webHome";
import { driveApi, DriveError } from "./driveApi";
import { folderKeeper, type FolderState } from "./folder";
import { ACCOUNT_KEY, noteSave } from "./marks";
import { webShelf } from "./shelf";
import { type Clock, createEngine, type Elsewhere, type Engine, type ProjectState, type Shelf } from "./sync";
import { AUTH_POST, type Token, TokenError, tokenSource } from "./token";

export type DriveState = {
  account: { email: string } | null;
  phase: "off" | "signing-in" | "on" | "reconnect" | "unavailable";
  projects: Record<string, ProjectState>;
  elsewhere: Elsewhere[];
  /** Drive has been gone through: until then `projects` does not tell of all of them. */
  looked?: boolean;
  /** Moves when the engine adds or replaces a project here. */
  changed?: number;
  /** The projects it kept twice, each with the second one. */
  kept?: { id: string; copy: string }[];
  /** Why the last press did not sign in or out. */
  message?: string;
  /** Where in Drive the projects are saved. */
  folder?: FolderState;
};

export const OFFLINE = "You are offline. Connect, then try again.";
export const BLOCKED = "The browser blocked the sign-in window. Allow pop-ups for this page, then try again.";
export const SIGN_OUT_FAILED = "Could not sign out. Check the connection, then try again.";
const SAID: Record<string, string> = {
  "no-drive": "Google Drive was not allowed. Try again and leave the Google Drive box ticked.",
  failed: "Signing in did not work. Try again.",
};
const OFF: DriveState = { account: null, phase: "off", projects: {}, elsewhere: [] };
/** How long an opening waits for Drive. */
const OPEN_MS = 4_000;

export type Env = {
  fetch: typeof fetch;
  readonly kv: Storage;
  shelf: Shelf;
  clock: Clock;
  openWindow(url: string): { readonly closed: boolean } | null;
  channel(): { onmessage: ((event: MessageEvent) => void) | null };
  hidden(): boolean;
  online(): boolean;
};

export function createDriveStore(env: Env) {
  let state = OFF;
  const subscribers = new Set<() => void>();
  const set = (next: Partial<DriveState>) => {
    state = { ...state, ...next };
    for (const tell of subscribers) tell();
  };
  const tokens = tokenSource(env.fetch, () => env.clock.now());
  const kept = () => env.kv.getItem(ACCOUNT_KEY);
  let engine: Engine | null = null;
  let folders: ReturnType<typeof folderKeeper> | null = null;
  let connecting: Promise<void> | null = null;
  let channel: ReturnType<Env["channel"]> | null = null;
  /** Moves at a sign-out: an answer on its way is then nobody's. */
  let turn = 0;
  /** A sign-out is under way: no token is asked for, and nothing goes to Drive. */
  let leaving = false;
  let tries = 0;
  let cancelRetry: (() => void) | null = null;
  let cancelWatch: (() => void) | null = null;
  let looked = 0;

  const resting = (): DriveState["phase"] => (engine ? "on" : kept() ? "reconnect" : "off");
  function drop(): void {
    engine?.stop();
    engine = null;
    folders?.stop();
    folders = null;
    cancelRetry?.();
    cancelRetry = null;
  }

  async function reach(): Promise<void> {
    if (leaving) return;
    const mine = turn;
    cancelRetry?.();
    let email: string;
    let chooser: boolean | undefined;
    try {
      ({ email, folder: chooser } = await tokens.get(true));
    } catch (e) {
      if (mine !== turn) return;
      const account = kept();
      drop();
      const signedOut = e instanceof TokenError && e.kind === "signed-out";
      set({ account: account ? { email: account } : null, phase: signedOut ? (account ? "reconnect" : "off") : "unavailable" });
      if (!signedOut) cancelRetry = env.clock.after(Math.min(30_000 * 2 ** tries++, 15 * 60_000), () => void connect());
      return;
    }
    if (mine !== turn) return;
    tries = 0;
    env.kv.setItem(ACCOUNT_KEY, email);
    if (engine && state.account?.email === email) {
      set({ phase: "on", message: undefined });
      void engine.check();
      return;
    }
    drop();
    const token = async (fresh: boolean) => {
      if (leaving) throw new DriveError("busy", "Signing out.");
      let held: Token;
      try {
        held = await tokens.get(fresh);
      } catch (e) {
        const signedOut = e instanceof TokenError && e.kind === "signed-out";
        throw new DriveError(signedOut ? "auth" : "busy", wordsOf(e));
      }
      // The login is one for the whole site: nothing of this account's goes under another's.
      if (held.email !== email) {
        void connect();
        throw new DriveError("busy", "Another account is signed in.");
      }
      return held.accessToken;
    };
    // Asked at each request, so that the rest of an upload under way does not go after a sign-out.
    const send: typeof fetch = (input, init) =>
      leaving || engine !== next ? Promise.reject(new TypeError("Signed out.")) : env.fetch(input, init);
    const drive = driveApi(token, send);
    const next: Engine = createEngine({
      drive,
      shelf: env.shelf,
      kv: env.kv,
      clock: env.clock,
      account: email,
      publish: (projects, elsewhere, looked) => void (engine === next && set({ projects, elsewhere, looked })),
      changed: (kept) => {
        if (engine === next)
          set({ changed: (state.changed ?? 0) + 1, ...(kept && { kept: [...(state.kept ?? []), kept] }) });
      },
      lost: () => {
        if (engine !== next) return;
        engine = null;
        folders = null;
        set({ phase: "reconnect" });
      },
      hidden: env.hidden,
    });
    engine = next;
    const keeper = folderKeeper(drive, env.clock, (folder) => void (engine === next && set({ folder })), chooser);
    folders = keeper;
    set({ account: { email }, phase: "on", projects: {}, elsewhere: [], looked: undefined, message: undefined, folder: undefined });
    looked = env.clock.now();
    // After the look, so that a move that is owed does not stand before the projects.
    void next.check().then(() => keeper.look());
  }
  /** One after another. */
  function connect(): Promise<void> {
    const next: Promise<void> = (connecting ?? Promise.resolve())
      .then(reach)
      .catch((e) => set({ phase: resting(), message: wordsOf(e) }))
      .finally(() => {
        if (connecting === next) connecting = null;
      });
    return (connecting = next);
  }

  /** What the login service's last page says (Contract 1). */
  function listen(): void {
    if (channel) return;
    channel = env.channel();
    channel.onmessage = ({ data }) => {
      const { result, kind, id } = (data ?? {}) as { result?: unknown; kind?: unknown; id?: unknown };
      if (kind === "folder") return folders?.answered(id);
      // Also late: Google's pages can make the window look closed while it is still open.
      if (result === "ok") void connect();
      else if (state.phase === "signing-in" && typeof result === "string") set({ phase: resting(), message: SAID[result] });
    };
  }

  const signedIn = (): Engine => {
    if (!engine) throw new Error("Google Drive is not connected.");
    return engine;
  };

  return {
    subscribe(tell: () => void): () => void {
      subscribers.add(tell);
      return () => void subscribers.delete(tell);
    },
    snapshot: (): DriveState => state,
    /** At the start of the writing tab: nothing is asked of anyone who never signed in. */
    start(): Promise<void> {
      listen();
      const account = kept();
      if (!account) return Promise.resolve();
      set({ account: { email: account } });
      return connect();
    },
    /** Must be called in the press itself, or the window is blocked. */
    signIn(): void {
      listen();
      if (!env.online()) return set({ message: OFFLINE });
      const popup = env.openWindow("/auth/start");
      if (!popup) return set({ message: BLOCKED });
      cancelWatch?.();
      set({ phase: "signing-in", message: undefined });
      const watch = () => {
        if (state.phase !== "signing-in") return;
        // A moment more: the page says its word and closes at once.
        cancelWatch = popup.closed
          ? env.clock.after(1_000, () => void (state.phase === "signing-in" && set({ phase: resting() })))
          : env.clock.after(500, watch);
      };
      watch();
    },
    /** Google's chooser, in a window of its own. Must be called in the press itself, as signIn. */
    chooseFolder(): void {
      listen();
      if (env.online()) folders?.opened(env.openWindow("/auth/folder"));
      else folders?.opened(null, OFFLINE);
    },
    /** For the Settings row, and to try a stopped move again: another computer may have chosen another folder. */
    lookAtFolder: async (): Promise<void> => folders?.look(),
    /** Ends the login of this browser; other computers stay signed in. */
    async signOut(): Promise<void> {
      if (leaving) return;
      leaving = true;
      turn += 1;
      cancelWatch?.();
      await tokens.shut();
      const answer = await env.fetch("/auth/signout", AUTH_POST).catch(() => null);
      leaving = false;
      tokens.reopen();
      // Said, and not passed over: the login would still be in this browser.
      if (!answer?.ok) {
        if (engine) void engine.online();
        else if (kept()) await connect();
        return set({ phase: resting(), message: SIGN_OUT_FAILED });
      }
      drop();
      env.kv.removeItem(ACCOUNT_KEY);
      set({ ...OFF, looked: undefined, kept: undefined, message: undefined, folder: undefined });
    },
    openFromDrive: async (fileId: string): Promise<string> => signedIn().openFromDrive(fileId),
    putBack: async (projectId: string): Promise<void> => signedIn().putBack(projectId),
    async syncNow(): Promise<void> {
      if (engine) await engine.syncNow();
      else if (kept()) await connect();
    },
    async beforeOpen(id: string): Promise<void> {
      if (!env.online()) return;
      const from = env.clock.now();
      // At the start of the page the login may still be on its way.
      if (!engine && connecting) {
        let off = () => {};
        await Promise.race([connecting, new Promise<void>((done) => (off = env.clock.after(OPEN_MS, done)))]);
        off();
      }
      const left = OPEN_MS - (env.clock.now() - from);
      if (engine && left > 0) await engine.beforeOpen(id, left);
    },
    /** A save has landed in the browser. */
    touched(id: string, made: boolean): void {
      if (engine) engine.touched(id, made);
      else noteSave(env.kv, id, kept(), made);
    },
    hidden(): void {
      void engine?.hidden();
    },
    /** Back at the page: another computer may have written meanwhile. */
    visible(): void {
      if (!engine || env.clock.now() - looked < 60_000) return;
      looked = env.clock.now();
      void engine.check();
    },
    online(): void {
      const keeper = folders;
      if (engine) void engine.online().then(() => keeper?.look());
      else if (state.phase === "unavailable") void connect();
    },
  };
}

export const driveStore = createDriveStore({
  fetch: (...a) => fetch(...a),
  get kv() {
    return localStorage;
  },
  shelf: webShelf,
  clock: {
    now: () => Date.now(),
    after(ms, run) {
      const timer = setTimeout(run, ms);
      return () => clearTimeout(timer);
    },
  },
  openWindow: (url) => url === "/auth/folder"
    ? window.open(url, "folio-drive-folder", "popup,width=900,height=640")
    : window.open(url, "folio-drive-sign-in", "popup,width=520,height=680"),
  channel: () => new BroadcastChannel("folio.drive.auth"),
  hidden: () => document.hidden,
  online: () => navigator.onLine,
});

let started = false;
export function startDrive(): void {
  if (started) return;
  started = true;
  onStored((id, made) => driveStore.touched(id, made));
  document.addEventListener("visibilitychange", () => (document.hidden ? driveStore.hidden() : driveStore.visible()));
  addEventListener("online", () => driveStore.online());
  void driveStore.start();
}
