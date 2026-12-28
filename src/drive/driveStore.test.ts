import { beforeEach, describe, expect, it, vi } from "vitest";
import { fakeDrive, tokenFor } from "../../tests-web/fakeDrive";
import { driveApi, DriveError } from "./driveApi";
import { BLOCKED, OFFLINE, createDriveStore, type Env, SIGN_OUT_FAILED } from "./driveStore";
import { BLOCKED_FOLDER } from "./folder";
import { ACCOUNT_KEY, driveCopy, MARK_PREFIX } from "./marks";
import { MemStorage } from "./testWorld";
import { newProject } from "../model";
import { TokenError, tokenSource } from "./token";

const A = "writer@example.com";
const B = "other@example.com";

function setup() {
  const drive = fakeDrive();
  const real = drive.fetcher();
  const auth = { email: A as string | null, token: 200, signout: 204 as number | "offline", asked: 0, folder: true };
  const sent: string[] = [];
  const gates: { match: string; open: Promise<void> }[] = [];
  /** Requests whose method and address hold `match` wait until the function answered is called. */
  const hold = (match: string) => {
    let release!: () => void;
    gates.push({ match, open: new Promise<void>((done) => (release = done)) });
    return release;
  };
  const fetcher = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    const request = `${init?.method ?? "GET"} ${url}`;
    sent.push(request);
    await gates.find((g) => request.includes(g.match))?.open;
    if (url === "/auth/token") {
      auth.asked += 1;
      expect(init).toMatchObject({ method: "POST", headers: { "X-Writing-Software": "1" } });
      if (auth.token !== 200) return new Response("{}", { status: auth.token });
      if (!auth.email) return new Response('{"error":"signed-out"}', { status: 401 });
      return Response.json({ accessToken: tokenFor(auth.email), expiresAt: Date.now() + 3_600_000, email: auth.email, folder: auth.folder });
    }
    if (url === "/auth/signout") {
      if (auth.signout === "offline") throw new TypeError("Failed to fetch");
      return new Response(null, { status: auth.signout });
    }
    return real(input, init);
  });
  const kv = new MemStorage();
  const window = { closed: false };
  const channel = { onmessage: null as ((event: MessageEvent) => void) | null };
  const timers = new Set<{ ms: number; run(): void }>();
  const env: Env = {
    fetch: fetcher as typeof fetch,
    kv,
    shelf: {
      ids: async () => [], info: async () => null, read: async () => { throw new Error("none"); },
      add: async () => "", canReplace: async () => false, replace: async () => false, confirmed: () => {},
    },
    clock: {
      now: () => Date.now(),
      after(ms, run) {
        const timer = { ms, run };
        timers.add(timer);
        return () => void timers.delete(timer);
      },
    },
    openWindow: vi.fn(() => window as { closed: boolean } | null),
    channel: () => channel,
    hidden: () => false,
    online: () => true,
  };
  const store = createDriveStore(env);
  const says = (result: string) => channel.onmessage!({ data: { result } } as MessageEvent);
  const tick = (ms: number) => {
    for (const timer of [...timers]) if (timer.ms <= ms && timers.delete(timer)) timer.run();
  };
  const settle = async () => {
    for (let i = 0; i < 30; i++) await new Promise((done) => setImmediate(done));
  };
  return { drive, auth, env, kv, window, channel, store, says, tick, settle, fetcher, sent, hold };
}

describe("the store", () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => (t = setup()));

  it("asks nothing of someone who never signed in", async () => {
    await t.store.start();
    expect(t.fetcher).not.toHaveBeenCalled();
    expect(t.store.snapshot()).toEqual({ account: null, phase: "off", projects: {}, elsewhere: [] });
  });

  it("opens the sign-in window at the press, and is on when the page says so", async () => {
    const seen: string[] = [];
    t.store.subscribe(() => seen.push(t.store.snapshot().phase));
    t.store.signIn();
    expect(t.env.openWindow).toHaveBeenCalledWith("/auth/start");
    expect(t.store.snapshot().phase).toBe("signing-in");
    t.says("ok");
    await t.settle();
    expect(t.store.snapshot()).toMatchObject({ phase: "on", account: { email: A } });
    expect(t.kv.getItem(ACCOUNT_KEY)).toBe(A);
    expect(seen).toContain("on");
    // No token is stored.
    expect([...t.kv.data.values()].join()).not.toContain("made-up:");
  });

  it("says when the window is blocked", () => {
    t.env.openWindow = () => null;
    t.store.signIn();
    expect(t.store.snapshot()).toMatchObject({ phase: "off", message: BLOCKED });
  });

  it("opens nothing while offline, and says so", () => {
    t.env.online = () => false;
    t.store.signIn();
    expect(t.env.openWindow).not.toHaveBeenCalled();
    expect(t.store.snapshot()).toMatchObject({ phase: "off", message: OFFLINE });
  });

  it("goes back to off when the window is closed, and still takes a late yes", async () => {
    t.store.signIn();
    t.window.closed = true;
    t.tick(500);
    t.tick(1_000);
    expect(t.store.snapshot().phase).toBe("off");
    t.says("ok");
    await t.settle();
    expect(t.store.snapshot().phase).toBe("on");
  });

  it("says why nothing came of it", () => {
    for (const [result, message] of [["cancelled", undefined], ["no-drive", "Google Drive box"], ["failed", "did not work"]] as const) {
      t.store.signIn();
      t.says(result);
      expect(t.store.snapshot().phase).toBe("off");
      if (message) expect(t.store.snapshot().message).toContain(message);
      else expect(t.store.snapshot().message).toBeUndefined();
    }
  });

  it("asks to sign in again when the login has ended", async () => {
    t.kv.setItem(ACCOUNT_KEY, A);
    t.auth.email = null;
    await t.store.start();
    expect(t.store.snapshot()).toMatchObject({ phase: "reconnect", account: { email: A } });
  });

  for (const status of [502, 503])
    it(`is unavailable at ${status}, and tries again`, async () => {
      t.kv.setItem(ACCOUNT_KEY, A);
      t.auth.token = status;
      await t.store.start();
      expect(t.store.snapshot().phase).toBe("unavailable");
      t.auth.token = 200;
      t.tick(30_000);
      await t.settle();
      expect(t.store.snapshot().phase).toBe("on");
    });

  it("signs out only when the login is really ended", async () => {
    t.kv.setItem(ACCOUNT_KEY, A);
    await t.store.start();
    t.auth.signout = "offline";
    await t.store.signOut();
    expect(t.store.snapshot()).toMatchObject({ phase: "on", message: SIGN_OUT_FAILED });
    t.auth.signout = 204;
    await t.store.signOut();
    expect(t.store.snapshot()).toEqual({ account: null, phase: "off", projects: {}, elsewhere: [], message: undefined });
    expect(t.kv.getItem(ACCOUNT_KEY)).toBeNull();
    await expect(t.store.openFromDrive("file")).rejects.toThrow("Google Drive is not connected.");
  });

  it("sends the sign-out only after a token on its way, and asks for none meanwhile", async () => {
    // Its answer renews the login's cookie, and would undo the sign-out.
    t.kv.setItem(ACCOUNT_KEY, A);
    const token = t.hold("/auth/token");
    const signout = t.hold("/auth/signout");
    void t.store.start();
    await t.settle();
    const out = t.store.signOut();
    void t.store.syncNow();
    await t.settle();
    expect(t.sent).toEqual(["POST /auth/token"]);
    token();
    await t.settle();
    void t.store.syncNow();
    t.says("ok");
    await t.settle();
    expect(t.sent).toEqual(["POST /auth/token", "POST /auth/signout"]);
    signout();
    await out;
    await t.settle();
    expect(t.store.snapshot().phase).toBe("off");
  });

  it("sends nothing more with the token once signing out, not even the rest of an upload under way", async () => {
    const project = newProject("Tides");
    t.env.shelf.ids = async () => [project.id];
    t.env.shelf.info = async () =>
      ({ revision: project.revision, stamp: `${project.revision}:`, originId: project.id, title: "Tides", journal: false, aside: false, untouched: false });
    t.env.shelf.read = async () => ({ project, versions: [], files: [], missing: [] });
    t.kv.setItem(ACCOUNT_KEY, A);
    t.kv.setItem(MARK_PREFIX + project.id, `{"${A}":{}}`);
    const start = t.hold("uploadType=resumable");
    await t.store.start();
    await t.settle();
    void t.store.syncNow();
    await vi.waitFor(() => expect(t.sent.at(-1)).toContain("uploadType=resumable"));
    const signout = t.hold("/auth/signout");
    const out = t.store.signOut();
    await t.settle();
    const before = t.sent.length;
    // The session is answered while the sign-out is still on its way: the writing is not sent after it.
    start();
    await t.settle();
    signout();
    await out;
    await t.store.syncNow();
    await t.settle();
    expect(t.sent.slice(before)).toEqual([]);
  });

  it("claims a save for the signed-in account also while the login is away, and for nobody after", async () => {
    t.kv.setItem(ACCOUNT_KEY, A);
    t.auth.email = null;
    await t.store.start();
    t.store.touched("one", true);
    expect(t.kv.getItem(MARK_PREFIX + "one")).toBe(`{"${A}":{}}`);
    await t.store.signOut();
    t.store.touched("two", true);
    expect(t.kv.getItem(MARK_PREFIX + "two")).toBeNull();
  });

  it("changes over when another account is signed in from elsewhere", async () => {
    t.kv.setItem(ACCOUNT_KEY, A);
    await t.store.start();
    await t.settle();
    t.auth.email = B;
    t.says("ok");
    await t.settle();
    expect(t.store.snapshot()).toMatchObject({ phase: "on", account: { email: B } });
  });
});

describe("the warnings' copy", () => {
  it("is only one that Drive has confirmed and still has", () => {
    const kv = new MemStorage();
    const put = (mark: object) => kv.setItem(MARK_PREFIX + "p", JSON.stringify({ [A]: mark }));
    put({ fileId: "f", revision: 3, sending: {} });
    expect(driveCopy("p", kv)).toBeNull();
    put({ fileId: "f", head: "r1", revision: 3, sentAt: 0 });
    expect(driveCopy("p", kv)).toEqual({ at: "1970-01-01T00:00:00.000Z", revision: 3 });
    put({ fileId: "f", head: "r1", revision: 3, gone: true });
    expect(driveCopy("p", kv)).toBeNull();
  });
});

describe("the token", () => {
  const answer = (expiresAt: number) => Response.json({ accessToken: "made-up:x", expiresAt, email: A });

  it("is asked for once at a time, and again a minute before its end", async () => {
    let now = 0;
    const fetcher = vi.fn(async () => answer(now + 3_600_000));
    const source = tokenSource(fetcher as typeof fetch, () => now);
    await Promise.all([source.get(), source.get(), source.get()]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    now = 3_600_000 - 61_000;
    await source.get();
    expect(fetcher).toHaveBeenCalledTimes(1);
    now += 2_000;
    await source.get();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  for (const [status, kind] of [[401, "signed-out"], [502, "unavailable"], [503, "not-configured"], [404, "unavailable"]] as const)
    it(`is ${kind} at ${status}`, async () => {
      const source = tokenSource((async () => new Response("<html>", { status })) as typeof fetch);
      await expect(source.get()).rejects.toMatchObject({ kind });
    });

  it("is unavailable when the answer is no token, and an answer that comes after a sign-out began is nobody's", async () => {
    await expect(tokenSource((async () => new Response("<html>")) as typeof fetch).get()).rejects.toBeInstanceOf(TokenError);
    let done!: (r: Response) => void;
    const fetcher = vi.fn(() => new Promise<Response>((r) => (done = r)));
    const source = tokenSource(fetcher as typeof fetch);
    const first = source.get();
    let waited = false;
    const shut = source.shut().then(() => (waited = true));
    await expect(source.get()).rejects.toMatchObject({ kind: "signed-out" });
    expect([waited, fetcher.mock.calls.length]).toEqual([false, 1]);
    done(answer(Date.now() + 3_600_000));
    await expect(first).rejects.toMatchObject({ kind: "signed-out" });
    await shut;
    source.reopen();
    void source.get();
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});

describe("Drive's refusals", () => {
  const api = (...answers: [number, string?][]) => {
    const fresh: boolean[] = [];
    const fetcher = vi.fn(async () => {
      const [status, reason] = answers.shift() ?? [200];
      return new Response(JSON.stringify(status === 200 ? { files: [] } : { error: { errors: [{ reason }] } }), { status });
    });
    return { drive: driveApi(async (again) => (fresh.push(again), "made-up:x"), fetcher as typeof fetch), fresh, fetcher };
  };

  it("takes one new token after a 401, and then asks to sign in", async () => {
    const once = api([401]);
    await expect(once.drive.list()).resolves.toEqual([]);
    expect(once.fresh).toEqual([false, true]);
    await expect(api([401], [401]).drive.list()).rejects.toMatchObject({ kind: "auth" });
  });

  for (const [status, reason, kind] of [
    [403, "storageQuotaExceeded", "full"], [403, "rateLimitExceeded", "busy"], [403, "userRateLimitExceeded", "busy"],
    [429, "rateLimitExceeded", "busy"], [503, "backendError", "busy"], [404, "notFound", "gone"], [403, "forbidden", "other"],
  ] as const)
    it(`${status} ${reason} is ${kind}`, async () => {
      await expect(api([status, reason]).drive.list()).rejects.toMatchObject({ kind });
    });

  it("answers null for a file that is not there, and busy when Drive cannot be reached", async () => {
    await expect(api([404, "notFound"]).drive.get("x")).resolves.toBeNull();
    const offline = driveApi(async () => "made-up:x", (async () => { throw new TypeError("Failed"); }) as typeof fetch);
    await expect(offline.list()).rejects.toBeInstanceOf(DriveError);
    await expect(offline.list()).rejects.toMatchObject({ kind: "busy" });
  });

  it("gives up a request that is never answered, a large file later than a small one", async () => {
    const times: number[] = [];
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => (times.push(ms), AbortSignal.abort()));
    const never: typeof fetch = (url, init) => new Promise((resolve, reject) => {
      if (String(url).includes("uploadType")) return resolve(new Response(null, { headers: { Location: "https://up/1" } }));
      if (init?.signal?.aborted) reject(init.signal.reason);
    });
    const drive = driveApi(async () => "t", never);
    await expect(drive.list()).rejects.toMatchObject({ kind: "busy" });
    await expect(drive.upload("f", {}, new Uint8Array(10_000_000), true)).rejects.toMatchObject({ kind: "busy" });
    expect(times).toEqual([60_000, 60_000, 260_000]);
    timeout.mockRestore();
  });

  it("follows the pages of a long list", async () => {
    const pages = [{ files: [{ id: "1" }], nextPageToken: "next one" }, { files: [{ id: "2" }] }];
    const fetcher = vi.fn(async (_url: string) => Response.json(pages.shift()));
    await expect(driveApi(async () => "made-up:x", fetcher as unknown as typeof fetch).list()).resolves.toEqual([{ id: "1" }, { id: "2" }]);
    expect(fetcher.mock.calls[1][0]).toContain("pageToken=next%20one");
  });
});

describe("choosing a folder", () => {
  let t: ReturnType<typeof setup>;
  const picked = (id?: string) => t.store.snapshot().folder && { ...t.store.snapshot().folder, id };
  const answers = (more: object) => t.channel.onmessage!({ data: { kind: "folder", ...more } } as MessageEvent);
  beforeEach(async () => {
    t = setup();
    t.store.signIn();
    t.says("ok");
    await t.settle();
  });

  it("names the folder after signing in, and says whether one can be chosen", async () => {
    expect(t.store.snapshot().folder).toMatchObject({ name: "Writing Software", chooser: true });
    const without = setup();
    without.auth.folder = false;
    without.store.signIn();
    without.says("ok");
    await without.settle();
    expect(without.store.snapshot().folder).toMatchObject({ name: "Writing Software", chooser: false });
  });

  it("opens Google's chooser at the press, and takes the folder it answers with", async () => {
    const novel = t.drive.addFolder(A, "Novel");
    t.store.chooseFolder();
    expect(t.env.openWindow).toHaveBeenLastCalledWith("/auth/folder");
    expect(picked()).toMatchObject({ choosing: true });
    answers({ id: novel.id, name: "What the window says is not believed" });
    await t.settle();
    expect(t.store.snapshot().folder).toMatchObject({ name: "Novel", choosing: false });
  });

  it("takes nothing from a window that was not opened here", async () => {
    const novel = t.drive.addFolder(A, "Novel");
    answers({ id: novel.id });
    await t.settle();
    expect(t.store.snapshot().folder?.name).toBe("Writing Software");
  });

  it("changes nothing on Cancel, and says nothing", async () => {
    t.store.chooseFolder();
    answers({});
    await t.settle();
    expect(t.store.snapshot().folder).toMatchObject({ name: "Writing Software", choosing: false, failed: undefined });
  });

  it("opens nothing while offline, and says so", () => {
    t.env.online = () => false;
    vi.mocked(t.env.openWindow).mockClear();
    t.store.chooseFolder();
    expect(t.env.openWindow).not.toHaveBeenCalled();
    expect(t.store.snapshot().folder).toMatchObject({ failed: OFFLINE });
  });

  it("stops waiting when the window is closed", () => {
    t.store.chooseFolder();
    t.window.closed = true;
    t.tick(500);
    t.tick(1_000);
    expect(t.store.snapshot().folder?.choosing).toBe(false);
  });

  it("says when the window is blocked", () => {
    t.env.openWindow = () => null;
    t.store.chooseFolder();
    expect(t.store.snapshot().folder?.failed).toBe(BLOCKED_FOLDER);
  });

  it("forgets the folder at a sign-out", async () => {
    await t.store.signOut();
    expect(t.store.snapshot().folder).toBeUndefined();
  });
});
