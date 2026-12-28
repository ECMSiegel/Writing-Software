import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fakeGoogle } from "../../tests-web/fakeGoogle";
import worker from "./worker.js";

const SITE = "https://app.example.com";
const LOCAL = "http://127.0.0.1:8787";
const KEY = Buffer.alloc(32, 7).toString("base64");
const DRIVE = "https://www.googleapis.com/auth/drive.file";
const env = { GOOGLE_CLIENT_ID: "test-client", GOOGLE_CLIENT_SECRET: "test-secret", SESSION_KEY: KEY };

let google: ReturnType<typeof fakeGoogle>;
/** Every address the worker asked Google at. */
let asked: string[];
beforeEach(() => {
  google = fakeGoogle();
  asked = [];
  vi.stubGlobal("fetch", (input: string, init: RequestInit) => {
    asked.push(String(input));
    return google.handle(new Request(input, init));
  });
});
afterEach(() => vi.unstubAllGlobals());

/** As much of a browser as the service needs: its own cookies, sent back to it. */
function browser(site = SITE, secrets: Record<string, unknown> = env) {
  const jar = new Map<string, string>();
  const self = {
    site,
    jar,
    secrets,
    async send(path: string, { method = "GET", headers = {} as Record<string, string> } = {}) {
      const cookies = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
      const response: Response = await worker.fetch(
        new Request(site + path, { method, headers: { ...(cookies && { Cookie: cookies }), ...headers } }), self.secrets);
      for (const line of response.headers.getSetCookie()) {
        const [pair] = line.split(";");
        const at = pair.indexOf("=");
        if (/Max-Age=0\b/.test(line)) jar.delete(pair.slice(0, at));
        else jar.set(pair.slice(0, at), pair.slice(at + 1));
      }
      return response;
    },
    post: (path: string, headers: Record<string, string> = { Origin: site, "X-Writing-Software": "1" }) =>
      self.send(path, { method: "POST", headers }),
    /** Presses Sign in and answers Google's page; the address Google sends the window back to. */
    async consent(choice = "approve", drive = true) {
      const start = await self.send("/auth/start");
      const to = new URL(start.headers.get("Location")!);
      const answer = new URL(to);
      answer.pathname += "/consent";
      answer.searchParams.set("choice", choice);
      if (drive) answer.searchParams.set("drive", "on");
      const back = new URL((await google.handle(new Request(answer))).headers.get("Location")!);
      return back.pathname + back.search;
    },
    signIn: async (choice?: string, drive?: boolean) => self.send(await self.consent(choice, drive)),
    session: () => [...jar].find(([name]) => name.endsWith("ws_session"))?.[1],
  };
  return self;
}

const result = async (response: Response) => /data-result="([^"]*)"/.exec(await response.text())?.[1];
const sessionLine = (response: Response) => response.headers.getSetCookie().find((line) => line.includes("ws_session="));

describe("start", () => {
  it("sends the window to Google with PKCE, state, offline access and the three scopes", async () => {
    const response = await browser().send("/auth/start");
    expect(response.status).toBe(302);
    const to = new URL(response.headers.get("Location")!);
    expect(to.origin + to.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(to.searchParams)).toMatchObject({
      client_id: "test-client", redirect_uri: `${SITE}/auth/callback`, response_type: "code",
      scope: `openid email ${DRIVE}`, access_type: "offline", prompt: "consent select_account", code_challenge_method: "S256",
    });
    expect(to.searchParams.get("state")).toMatch(/^[\w-]{43}$/);
    expect(to.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
    const [cookie] = response.headers.getSetCookie();
    expect(cookie).toMatch(/^__Secure-ws_state\.[\w-]{43}=[\w-]{43}; Path=\/auth; Max-Age=600; HttpOnly; SameSite=Lax; Secure$/);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    // The verifier stays at home: only its hash is sent.
    expect(to.href).not.toContain(cookie.split(/[=;]/)[1]);
  });

  it("takes no address from whoever calls it", async () => {
    const response = await browser().send("/auth/start?redirect_uri=https://evil.example.com&next=//evil.example.com&state=x");
    const to = new URL(response.headers.get("Location")!);
    expect(to.host).toBe("accounts.google.com");
    expect(to.href).not.toContain("evil");
    expect(to.searchParams.get("state")).not.toBe("x");
  });

  it("is only for GET", async () => {
    expect((await browser().send("/auth/start", { method: "POST" })).status).toBe(404);
  });
});

describe("signing in", () => {
  it("keeps the refresh token sealed in a strict cookie and gives the page short-lived tokens", async () => {
    const b = browser();
    const done = await b.signIn();
    expect(await result(done)).toBe("ok");
    expect(sessionLine(done)).toMatch(/^__Secure-ws_session=[\w-]+\.[\w-]+; Path=\/auth; Max-Age=15552000; HttpOnly; SameSite=Strict; Secure$/);
    // The state is used up.
    expect([...b.jar.keys()]).toEqual(["__Secure-ws_session"]);
    const [refresh] = [...google.grants.keys()];

    const before = b.session();
    const response = await b.post("/auth/token");
    expect(response.status).toBe(200);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    const body = await response.json();
    expect(Object.keys(body).sort()).toEqual(["accessToken", "email", "expiresAt", "folder"]);
    expect(google.access.get(body.accessToken)).toBe("writer@example.com");
    expect(body.email).toBe("writer@example.com");
    expect(Math.abs(body.expiresAt - Date.now() - 3599_000)).toBeLessThan(5000);
    // Renewed, with another IV.
    expect(b.session()).not.toBe(before);
    expect(sessionLine(response)).toContain("Max-Age=15552000");
    for (const value of [before!, b.session()!])
      for (const part of value.split(".")) expect(Buffer.from(part, "base64url").toString("latin1")).not.toContain(refresh);
    expect(asked).toEqual(["https://oauth2.googleapis.com/token", "https://oauth2.googleapis.com/token"]);
  });

  it("two tabs under way at once both get through", async () => {
    const b = browser();
    const first = await b.consent();
    const second = await b.consent();
    expect(await result(await b.send(second))).toBe("ok");
    expect(await result(await b.send(first))).toBe("ok");
    expect((await b.post("/auth/token")).status).toBe(200);
  });

  for (const [name, choice, drive, expected] of [
    ["Cancel on Google's page", "cancel", true, "cancelled"],
    ["the Drive box unticked", "approve", false, "no-drive"],
  ] as const)
    it(`${name}: ${expected}, and no session`, async () => {
      const b = browser();
      expect(await result(await b.signIn(choice, drive))).toBe(expected);
      expect(b.jar.size).toBe(0);
    });

  it("a failed exchange keeps the session there was", async () => {
    const b = browser();
    await b.signIn();
    const had = b.session();
    const back = await b.consent();
    google.broken = true;
    expect(await result(await b.send(back))).toBe("failed");
    expect(b.session()).toBe(had);
  });

  it("without a refresh token there is no session", async () => {
    const b = browser();
    const back = await b.consent();
    vi.stubGlobal("fetch", async () => Response.json({ access_token: "a", scope: DRIVE, id_token: "x.eyJlbWFpbCI6ImFAZXhhbXBsZS5jb20ifQ.y" }));
    expect(await result(await b.send(back))).toBe("failed");
    expect(b.session()).toBeUndefined();
  });

  it("the largest tokens Google names still fit a cookie; larger is not called signed in", async () => {
    for (const [length, expected] of [[512, "ok"], [4000, "failed"]] as const) {
      const b = browser();
      const back = await b.consent();
      const claims = Buffer.from(JSON.stringify({ email: `${"a".repeat(64)}@${"b".repeat(240)}.example.com` })).toString("base64url");
      vi.stubGlobal("fetch", async () => Response.json({ access_token: "a", refresh_token: "r".repeat(length), scope: DRIVE, id_token: `x.${claims}.y` }));
      const done = await b.send(back);
      expect(await result(done)).toBe(expected);
      if (expected === "ok") expect(sessionLine(done)!.length).toBeLessThan(4096);
      else expect(b.session()).toBeUndefined();
    }
  });
});

describe("state", () => {
  it("the callback opened by itself asks Google nothing", async () => {
    for (const path of ["/auth/callback", "/auth/callback?code=abc&state=" + "a".repeat(43), "/auth/callback?error=access_denied"]) {
      const response = await browser().send(path);
      expect(await result(response)).toBe("failed");
      expect(response.headers.getSetCookie()).toEqual([]);
    }
    expect(asked).toEqual([]);
  });

  it("another sign-in's state, or none, is refused", async () => {
    const mine = browser();
    const theirs = browser();
    const back = new URL(SITE + (await theirs.consent()));
    await mine.consent();
    expect(await result(await mine.send(back.pathname + back.search))).toBe("failed");
    back.searchParams.delete("state");
    expect(await result(await theirs.send(back.pathname + back.search))).toBe("failed");
    expect(asked).toEqual([]);
  });

  it("a state that the service did not make is refused, whatever cookie is there for it", async () => {
    const b = browser();
    b.jar.set("__Secure-ws_state.x", "v");
    expect(await result(await b.send("/auth/callback?code=c&state=x"))).toBe("failed");
    expect(asked).toEqual([]);
  });

  it("a callback used twice gives nothing the second time, even with the cookie put back", async () => {
    const b = browser();
    const back = await b.consent();
    const cookies = [...b.jar];
    expect(await result(await b.send(back))).toBe("ok");
    expect(await result(await b.send(back))).toBe("failed");
    const other = browser();
    for (const [name, value] of cookies) other.jar.set(name, value);
    expect(await result(await other.send(back))).toBe("failed");
    expect(other.session()).toBeUndefined();
  });
});

describe("another site", () => {
  const bad: [string, Record<string, string>][] = [
    ["no header", { Origin: SITE }],
    ["no Origin", { "X-Writing-Software": "1" }],
    ["its own Origin", { Origin: "https://evil.example.com", "X-Writing-Software": "1" }],
    ["a null Origin", { Origin: "null", "X-Writing-Software": "1" }],
    ["a sister address", { Origin: "https://example.com", "X-Writing-Software": "1" }],
    ["http instead of https", { Origin: "http://app.example.com", "X-Writing-Software": "1" }],
  ];
  for (const path of ["/auth/token", "/auth/signout"])
    for (const [name, headers] of bad)
      it(`${path} with ${name} is refused`, async () => {
        const b = browser();
        await b.signIn();
        const had = b.session();
        asked = [];
        const response = await b.post(path, headers);
        expect(response.status).toBe(403);
        expect(response.headers.getSetCookie()).toEqual([]);
        expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
        expect(b.session()).toBe(had);
        expect(asked).toEqual([]);
      });

  it("is given no leave by a preflight, and GET does nothing", async () => {
    for (const method of ["OPTIONS", "GET"]) {
      const response = await browser().send("/auth/token", { method, headers: { Origin: "https://evil.example.com" } });
      expect(response.status).toBe(404);
      expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
    }
  });
});

describe("token", () => {
  const signedOut = async (response: Response) => {
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error: "signed-out" });
    expect(sessionLine(response)).toMatch(/^__Secure-ws_session=; .*Max-Age=0/);
  };

  it("without a session", async () => {
    await signedOut(await browser().post("/auth/token"));
    expect(asked).toEqual([]);
  });

  it("a changed cookie, a cut one, nonsense and another key are all signed out, and Google is not asked", async () => {
    const b = browser();
    await b.signIn();
    const good = b.session()!;
    const [iv, box] = good.split(".");
    const flipped = `${iv}.${box.slice(0, 10)}${box[10] === "A" ? "B" : "A"}${box.slice(11)}`;
    asked = [];
    for (const value of [flipped, iv, `${iv}.`, "%%%.%%%", "x", ""]) {
      b.jar.set("__Secure-ws_session", value);
      await signedOut(await b.post("/auth/token"));
    }
    b.jar.set("__Secure-ws_session", good);
    b.secrets = { ...env, SESSION_KEY: Buffer.alloc(32, 8).toString("base64") };
    await signedOut(await b.post("/auth/token"));
    expect(asked).toEqual([]);
  });

  it("invalid_grant ends the session", async () => {
    const b = browser();
    await b.signIn();
    google.forget();
    await signedOut(await b.post("/auth/token"));
    expect(b.session()).toBeUndefined();
  });

  for (const [name, fetched] of [
    ["500", async () => Response.json({ error: "internal_failure" }, { status: 500 })],
    ["429", async () => Response.json({ error: "rate_limit_exceeded" }, { status: 429 })],
    ["a wrong client secret", async () => Response.json({ error: "invalid_client" }, { status: 401 })],
    ["a page that is not JSON", async () => new Response("<h1>Sorry</h1>", { status: 502 })],
    ["the word null", async () => Response.json(null)],
    ["an answer without a token", async () => Response.json({ expires_in: 3599 })],
    ["no network", async () => { throw new TypeError("fetch failed"); }],
  ] as const)
    it(`${name} is unavailable and keeps the session`, async () => {
      const b = browser();
      await b.signIn();
      const had = b.session();
      vi.stubGlobal("fetch", fetched);
      const response = await b.post("/auth/token");
      expect(response.status).toBe(502);
      expect(await response.json()).toEqual({ error: "unavailable" });
      expect(response.headers.getSetCookie()).toEqual([]);
      expect(b.session()).toBe(had);
    });

  it("two requests at the same moment both get a token", async () => {
    const b = browser();
    await b.signIn();
    const both = await Promise.all([b.post("/auth/token"), b.post("/auth/token")]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await b.post("/auth/token")).status).toBe(200);
  });

  it("a refresh token Google replaces is the one kept", async () => {
    const b = browser();
    await b.signIn();
    const sent: string[] = [];
    vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
      sent.push(new URLSearchParams(init.body as URLSearchParams).get("refresh_token")!);
      return Response.json({ access_token: "a", expires_in: 60, refresh_token: "refresh-new" });
    });
    await b.post("/auth/token");
    await b.post("/auth/token");
    expect(sent[1]).toBe("refresh-new");
  });
});

describe("signout", () => {
  it("signs out this browser only, and asks Google nothing", async () => {
    const b = browser();
    const other = browser();
    await b.signIn();
    await other.signIn();
    asked = [];
    const response = await b.post("/auth/signout");
    expect(response.status).toBe(204);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(asked).toEqual([]);
    expect(b.session()).toBeUndefined();
    expect((await b.post("/auth/token")).status).toBe(401);
    expect((await other.post("/auth/token")).status).toBe(200);
  });

  it("clears the cookie when there is no session either", async () => {
    const response = await browser().post("/auth/signout");
    expect(response.status).toBe(204);
    expect(sessionLine(response)).toContain("Max-Age=0");
  });
});

describe("secrets", () => {
  for (const [name, secrets] of [
    ["none", {}],
    ["no client id", { ...env, GOOGLE_CLIENT_ID: undefined }],
    ["no client secret", { ...env, GOOGLE_CLIENT_SECRET: "" }],
    ["a key of 16 bytes", { ...env, SESSION_KEY: Buffer.alloc(16).toString("base64") }],
    ["a key that is not base64", { ...env, SESSION_KEY: "not a key!" }],
  ] as const)
    it(`${name}: not configured`, async () => {
      const b = browser(SITE, secrets);
      const token = await b.post("/auth/token");
      expect(token.status).toBe(503);
      expect(await token.json()).toEqual({ error: "not-configured" });
      for (const path of ["/auth/start", "/auth/callback"]) {
        const response = await b.send(path);
        expect(response.status).toBe(503);
        expect(await result(response)).toBe("failed");
      }
      expect((await b.post("/auth/signout")).status).toBe(204);
      expect(asked).toEqual([]);
    });

  it("a key pasted with a line break still works", async () => {
    expect((await browser(SITE, { ...env, SESSION_KEY: `${KEY}\n` }).send("/auth/start")).status).toBe(302);
  });
});

describe("where it runs", () => {
  const elsewhere = {
    ...env,
    GOOGLE_AUTH_URL: "https://evil.example.com/auth",
    GOOGLE_TOKEN_URL: "https://evil.example.com/token",
  };

  it("on a real address only Google's addresses are used, whatever the settings say", async () => {
    for (const site of [SITE, "http://app.example.com", "https://127.0.0.1.example.com", "http://localhost:8787"]) {
      const b = browser(site, elsewhere);
      asked = [];
      expect(await result(await b.signIn())).toBe("ok");
      // Over plain http no cookie is Secure for the test, but the worker does not know that: it keeps Secure.
      expect([...b.jar.keys()]).toEqual(["__Secure-ws_session"]);
      await b.post("/auth/token");
      await b.post("/auth/signout");
      expect(asked.every((address) => address.startsWith("https://oauth2.googleapis.com/"))).toBe(true);
      expect((await b.send("/auth/start")).headers.get("Location")).toMatch(/^https:\/\/accounts\.google\.com\//);
    }
  });

  it("http on 127.0.0.1 may use a stand-in and drops Secure", async () => {
    const b = browser(LOCAL, { ...env, GOOGLE_AUTH_URL: "http://localhost:9/o/oauth2/v2/auth", GOOGLE_TOKEN_URL: "http://127.0.0.1:9/token" });
    const start = await b.send("/auth/start");
    expect(start.headers.get("Location")).toMatch(/^http:\/\/localhost:9\//);
    expect(start.headers.getSetCookie()[0]).toMatch(/^ws_state\./);
    expect(start.headers.getSetCookie()[0]).not.toContain("Secure");
    b.jar.clear();
    const done = await b.signIn();
    expect(sessionLine(done)).toMatch(/^ws_session=.*; SameSite=Strict$/);
    expect((await b.post("/auth/token")).status).toBe(200);
    expect(asked).toEqual(["http://127.0.0.1:9/token", "http://127.0.0.1:9/token"]);
  });
});

describe("pages and the rest", () => {
  const hostile = "<script>alert(1)</script>";

  it("never shows what Google or the address says", async () => {
    const b = browser();
    const back = new URL(SITE + (await b.consent()));
    back.searchParams.delete("code");
    back.searchParams.set("error", hostile);
    back.searchParams.set("error_description", hostile);
    const refused = await (await b.send(back.pathname + back.search)).text();
    expect(refused).toContain('data-result="failed"');
    expect(refused).not.toContain("alert");
    const next = await b.consent();
    vi.stubGlobal("fetch", async () => Response.json({ error: hostile, error_description: hostile }, { status: 400 }));
    expect(await (await b.send(next)).text()).not.toContain("alert");
    await (await b.send(`/auth/callback?state=${encodeURIComponent(hostile)}`)).text().then((words) => expect(words).not.toContain("alert"));
  });

  it("the callback's page has no script of its own, and strict headers", async () => {
    const response = await browser().send("/auth/callback");
    expect(response.headers.get("Content-Type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("Content-Security-Policy")).toContain("default-src 'none'; script-src 'self'; style-src 'self'");
    expect(response.headers.get("Referrer-Policy")).toBe("no-referrer");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    const html = await response.text();
    expect(html.match(/<script[^>]*>[^<]*<\/script>/g)).toEqual(['<script src="/auth/done.js" data-result="failed"></script>']);
    expect(html).not.toMatch(/ style=|<style|\son\w+=/);
    const script = await browser().send("/auth/done.js");
    expect(script.headers.get("Content-Type")).toBe("text/javascript; charset=utf-8");
    expect(await script.text()).toContain('new BroadcastChannel("folio.drive.auth")');
  });

  it("draws the app's own logo", async () => {
    const html = await (await browser().send("/auth/callback")).text();
    const mark = readFileSync("src/components/LogoMark.tsx", "utf8");
    const paths = [...mark.matchAll(/^ {2}[ws]: "([^"]+)",$/gm)].map((m) => m[1]);
    expect(paths).toHaveLength(2);
    for (const path of paths) expect(html).toContain(`d="${path}"`);
    expect(html).toContain(/viewBox="([^"]+)"/.exec(mark)![0]);
  });

  it("an unforeseen fault shows the window a page and the app a code", async () => {
    const b = browser();
    const back = await b.consent();
    vi.spyOn(crypto.subtle, "encrypt").mockRejectedValue(new Error("boom"));
    const callback = await b.send(back);
    expect(callback.status).toBe(502);
    expect(await result(callback)).toBe("failed");
    vi.restoreAllMocks();
    await b.signIn();
    vi.spyOn(crypto.subtle, "encrypt").mockRejectedValue(new Error("boom"));
    const token = await b.post("/auth/token");
    expect(await token.json()).toEqual({ error: "unavailable" });
    vi.restoreAllMocks();
  });

  it("writes nothing to the log", async () => {
    const spies = (["log", "info", "warn", "error", "debug"] as const).map((name) => vi.spyOn(console, name));
    const b = browser();
    await b.signIn();
    google.broken = true;
    await b.post("/auth/token");
    await b.post("/auth/signout");
    for (const spy of spies) expect(spy).not.toHaveBeenCalled();
    vi.restoreAllMocks();
  });

  it("an unknown address under /auth/ is not the app's page", async () => {
    const response = await browser().send("/auth/nothing");
    expect(response.status).toBe(404);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
  });

  it("everything else is the host's files", async () => {
    const served: string[] = [];
    const assets = { fetch: async (request: Request) => (served.push(new URL(request.url).pathname), new Response("file")) };
    for (const path of ["/", "/index.html", "/auth", "/authx", "/assets/a.js", "//auth/start"]) {
      const response = await worker.fetch(new Request(SITE + path), { ...env, ASSETS: assets });
      expect(await response.text()).toBe("file");
    }
    expect(served).toEqual(["/", "/index.html", "/auth", "/authx", "/assets/a.js", "//auth/start"]);
  });
});

describe("the folder window", () => {
  const withKey = { ...env, GOOGLE_CLIENT_ID: "12345-abc.apps.googleusercontent.com", GOOGLE_API_KEY: 'a"key' };

  it("lets Google's chooser into its own page only, and tells Google no more than our address", async () => {
    const response = await browser(SITE, withKey).send("/auth/folder");
    expect(response.status).toBe(200);
    const csp = response.headers.get("Content-Security-Policy")!;
    expect(csp).toContain("script-src 'self' https://apis.google.com;");
    expect(csp).toContain("frame-src https://docs.google.com");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(response.headers.get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    const html = await response.text();
    // The project number is what the client id begins with; the key is written as text, not as markup.
    expect(html).toContain('<script src="/auth/folder.js" data-key="a&quot;key" data-app="12345"></script>');
    expect(html).not.toContain("abc.apps");
    expect(html).not.toContain("test-secret");
    const other = await browser(SITE, withKey).send("/auth/start");
    expect(other.headers.get("Referrer-Policy")).toBe("no-referrer");
    const signIn = await browser(SITE, withKey).send("/auth/callback");
    expect(signIn.headers.get("Content-Security-Policy")).not.toContain("google");
  });

  it("is not there without the key, and the token answer says whether it is", async () => {
    for (const path of ["/auth/folder", "/auth/folder.js"]) {
      const response = await browser().send(path);
      expect([path, response.status]).toEqual([path, 404]);
      expect(await response.text()).not.toContain("folder");
    }
    for (const [secrets, folder] of [[env, false], [withKey, true]] as const) {
      const b = browser(SITE, { ...secrets, GOOGLE_CLIENT_ID: env.GOOGLE_CLIENT_ID });
      await b.signIn();
      expect(await (await b.post("/auth/token")).json()).toMatchObject({ folder });
    }
  });

  it("serves its script, which takes the token the app takes and answers over the sign-in channel", async () => {
    const response = await browser(SITE, withKey).send("/auth/folder.js");
    expect(response.headers.get("Content-Type")).toContain("text/javascript");
    const script = await response.text();
    expect(script).toContain('fetch("/auth/token"');
    expect(script).toContain('new BroadcastChannel("folio.drive.auth")');
    expect(() => new Function(script)).not.toThrow();
  });
});
