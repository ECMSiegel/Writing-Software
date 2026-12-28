import { createHash, randomBytes } from "node:crypto";
import http from "node:http";

/**
 * A stand-in for Google's sign-in, for the tests: the consent page, the token and revoke addresses, at Google's own
 * paths. Made-up accounts only. `handle` answers a Request; `startFakeGoogle` serves it over HTTP.
 */
const DRIVE = "https://www.googleapis.com/auth/drive.file";
const CONSENT = "/o/oauth2/v2/auth";
const id = () => randomBytes(24).toString("base64url");
const json = (status: number, body: object) => Response.json(body, { status });

export function fakeGoogle() {
  const codes = new Map<string, { challenge: string; redirect: string; scope: string; email: string }>();
  const google = {
    /** The account of the next approval. */
    email: "writer@example.com",
    clientId: "test-client",
    clientSecret: "test-secret",
    /** True: the token and revoke addresses answer 500. */
    broken: false,
    /** The live grants: refresh token to account. */
    grants: new Map<string, string>(),
    /** Every access token given out, with its account: for a stand-in Drive. */
    access: new Map<string, string>(),
    /** What the server sent to the token and revoke addresses. */
    calls: [] as { path: string; form: Record<string, string> }[],
    /** The next token request is answered invalid_grant for every earlier sign-in. */
    forget: () => google.grants.clear(),
    handle,
  };

  const accessToken = (email: string) => {
    const token = `access-${id()}`;
    google.access.set(token, email);
    return token;
  };

  async function handle(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const query = url.searchParams;

    if (url.pathname === CONSENT) {
      const right = query.get("client_id") === google.clientId && query.get("response_type") === "code" &&
        query.get("access_type") === "offline" && query.get("code_challenge_method") === "S256" &&
        query.get("code_challenge") && query.get("state") && query.get("redirect_uri") && query.get("scope")?.includes(DRIVE);
      if (!right) return new Response("Bad sign-in request", { status: 400 });
      const hidden = [...query].map(([name, value]) => `<input type="hidden" name="${name}" value="${value.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">`);
      return new Response(`<!doctype html><meta charset="utf-8"><title>Stand-in Google</title>
<form action="${CONSENT}/consent">${hidden.join("")}
<label><input type="checkbox" name="drive" checked> Drive files of this app</label>
<button name="choice" value="approve">Continue</button> <button name="choice" value="cancel">Cancel</button></form>`,
        { headers: { "Content-Type": "text/html; charset=utf-8" } });
    }

    if (url.pathname === `${CONSENT}/consent`) {
      const back = new URL(query.get("redirect_uri")!);
      back.searchParams.set("state", query.get("state")!);
      if (query.get("choice") === "approve") {
        const code = `code-${id()}`;
        const scope = `openid email${query.has("drive") ? ` ${DRIVE}` : ""}`;
        codes.set(code, { challenge: query.get("code_challenge")!, redirect: query.get("redirect_uri")!, scope, email: google.email });
        back.searchParams.set("code", code);
      } else back.searchParams.set("error", "access_denied");
      return new Response(null, { status: 302, headers: { Location: back.href } });
    }

    if (request.method !== "POST" || (url.pathname !== "/token" && url.pathname !== "/revoke"))
      return new Response("Not found", { status: 404 });
    const form = Object.fromEntries(new URLSearchParams(await request.text()));
    google.calls.push({ path: url.pathname, form });
    if (google.broken) return json(500, { error: "internal_failure" });

    if (url.pathname === "/revoke") {
      const email = google.grants.get(form.token);
      if (!email) return json(400, { error: "invalid_token" });
      // As Google does: taking back one token takes back the account's whole permission.
      for (const [token, owner] of google.grants) if (owner === email) google.grants.delete(token);
      return new Response(null, { status: 200 });
    }

    if (form.client_id !== google.clientId || form.client_secret !== google.clientSecret) return json(401, { error: "invalid_client" });
    if (form.grant_type === "refresh_token") {
      const email = google.grants.get(form.refresh_token);
      if (!email) return json(400, { error: "invalid_grant", error_description: "Token has been expired or revoked." });
      return json(200, { access_token: accessToken(email), expires_in: 3599, token_type: "Bearer" });
    }
    const code = codes.get(form.code);
    codes.delete(form.code);
    if (!code || form.redirect_uri !== code.redirect ||
      createHash("sha256").update(form.code_verifier ?? "").digest("base64url") !== code.challenge)
      return json(400, { error: "invalid_grant", error_description: "Bad code." });
    const refresh = `refresh-${id()}`;
    google.grants.set(refresh, code.email);
    const claims = Buffer.from(JSON.stringify({ email: code.email })).toString("base64url");
    return json(200, {
      access_token: accessToken(code.email), expires_in: 3599, refresh_token: refresh,
      scope: code.scope, token_type: "Bearer", id_token: `header.${claims}.signature`,
    });
  }

  return google;
}

/**
 * The same over HTTP, on a port of its own. `env` is what web/build/serve.mjs needs to use it. The consent page is at
 * "localhost" so that the browser sees another site than the app's "127.0.0.1", as with the real Google.
 */
export async function startFakeGoogle() {
  const google = fakeGoogle();
  const server = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const answer = await google.handle(new Request(`http://${req.headers.host}${req.url}`, {
      method: req.method, body: chunks.length ? Buffer.concat(chunks) : undefined,
    }));
    res.writeHead(answer.status, [...answer.headers].flat());
    res.end(Buffer.from(await answer.arrayBuffer()));
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const port = (server.address() as { port: number }).port;
  return Object.assign(google, {
    url: `http://localhost:${port}`,
    env: {
      GOOGLE_AUTH_URL: `http://localhost:${port}${CONSENT}`,
      GOOGLE_TOKEN_URL: `http://127.0.0.1:${port}/token`,
      GOOGLE_REVOKE_URL: `http://127.0.0.1:${port}/revoke`,
      GOOGLE_CLIENT_ID: google.clientId,
      GOOGLE_CLIENT_SECRET: google.clientSecret,
      SESSION_KEY: randomBytes(32).toString("base64"),
    },
    close: () => new Promise<void>((done) => { server.close(() => done()); server.closeAllConnections(); }),
  });
}
