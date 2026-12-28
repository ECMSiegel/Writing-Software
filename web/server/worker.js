// The login service of the browser version: Google sign-in, and nothing else. It keeps nothing of its own (the refresh
// token is sealed into a cookie in the writer's browser) and no writing passes through it. The host serves the app's
// files itself and calls this for /auth/* only (wrangler.jsonc). See docs/web-hosting.md.

const GOOGLE = {
  GOOGLE_AUTH_URL: "https://accounts.google.com/o/oauth2/v2/auth",
  GOOGLE_TOKEN_URL: "https://oauth2.googleapis.com/token",
  GOOGLE_REVOKE_URL: "https://oauth2.googleapis.com/revoke",
};
const DRIVE = "https://www.googleapis.com/auth/drive.file";
const SESSION_SECONDS = 180 * 24 * 60 * 60;

const WORDS = {
  ok: ["Signed in", "You can close this window."],
  cancelled: ["Sign-in cancelled", "Nothing has changed. You can close this window."],
  "no-drive": ["Google Drive was not allowed", "Nothing is kept in your Drive. To use it, sign in again and tick the box for Drive."],
  failed: ["Sign-in did not work", "Close this window and try again."],
};
// The two letters of src/components/LogoMark.tsx, as the app draws them; worker.test.ts holds the two together.
const LOGO = `<svg viewBox="192 268.32 640.3 488.21" width="31.5" height="24" aria-hidden="true" focusable="false">
<g transform="translate(192.00 582.94) scale(0.41727)" fill="currentColor">
<path transform="scale(1 -1)" d="M205 754L335 267L495 754L651 754L811 267L941 754L1146 754L921 0L721 0L573 437L425 0L225 0L0 754Z"/>
<path transform="translate(752 395) skewX(-16.5) scale(1 -1)" d="M493 561Q461 587 429 599.5Q397 612 367 612Q329 612 305 594Q281 576 281 547Q281 527 293 514Q305 501 324.5 491.5Q344 482 368.5 475Q393 468 417 460Q513 428 557.5 374.5Q602 321 602 235Q602 177 582.5 130Q563 83 525.5 49.5Q488 16 433.5 -2.5Q379 -21 310 -21Q167 -21 45 64L129 222Q173 183 216 164Q259 145 301 145Q349 145 372.5 167Q396 189 396 217Q396 234 390 246.5Q384 259 370 269.5Q356 280 333.5 289Q311 298 279 309Q241 321 204.5 335.5Q168 350 139.5 374Q111 398 93.5 434.5Q76 471 76 527Q76 583 94.5 628.5Q113 674 146.5 706.5Q180 739 228.5 757Q277 775 337 775Q393 775 454 759.5Q515 744 571 714Z"/>
</g>
</svg>`;
// The site allows no script written into a page, so the callback page's few lines are a file of their own.
const DONE_JS = `new BroadcastChannel("folio.drive.auth").postMessage({ result: document.currentScript.dataset.result });
close();
`;

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64 = (text) => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
const random = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const utf8 = new TextEncoder();
const text = (bytes) => new TextDecoder().decode(bytes);

/** The key of the session cookie, or null while the three secrets are not all there and sound. */
async function keyOf(env) {
  try {
    const raw = unb64(env.SESSION_KEY);
    if (raw.length !== 32 || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET) return null;
    return await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  } catch {
    return null;
  }
}

async function seal(key, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, utf8.encode(JSON.stringify(value)));
  return `${b64(iv)}.${b64(new Uint8Array(box))}`;
}

/** Null for no cookie, a changed one, and one made with another key. */
async function unseal(key, sealed) {
  try {
    const [iv, box] = sealed.split(".").map(unb64);
    return JSON.parse(text(await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, box)));
  } catch {
    return null;
  }
}

function cookie(request, name) {
  for (const part of (request.headers.get("Cookie") ?? "").split(";")) {
    const at = part.indexOf("=");
    if (at > 0 && part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
}

// No signature check: the id_token came to us straight from Google's token endpoint over TLS, never through a browser.
function emailOf(idToken) {
  try {
    const { email } = JSON.parse(text(unb64(idToken.split(".")[1])));
    return typeof email === "string" ? email : "";
  } catch {
    return "";
  }
}

function reply(status, body, type, cookies = []) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  if (type) headers.set("Content-Type", `${type}; charset=utf-8`);
  // The host's _headers file does not reach an answer made here.
  if (type === "text/html")
    headers.set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(body, { status, headers });
}

const json = (status, body, cookies) => reply(status, JSON.stringify(body), "application/json", cookies);

/** The window that was opened for Google ends here. It says how it went to the app's tabs and closes itself. */
const page = (result, cookies, status = 200) => reply(status, `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Writing Software</title>
<link rel="icon" type="image/png" href="/icon-256.png">
<link rel="stylesheet" href="/boot.css">
<body>
<main class="signin-window">
<div role="img" aria-label="Writing Software">${LOGO}</div>
<h1>${WORDS[result][0]}</h1>
<p>${WORDS[result][1]}</p>
<p><a href="/">Open Writing Software</a></p>
</main>
<script src="/auth/done.js" data-result="${result}"></script>
`, "text/html", cookies);

async function auth(request, env, url) {
  // Only a test on this computer may put another address in Google's place, or go without Secure cookies.
  const local = url.hostname === "127.0.0.1";
  const plain = local && url.protocol === "http:";
  const google = (name) => (local && env[name]) || GOOGLE[name];
  const sessionName = `${plain ? "" : "__Secure-"}ws_session`;
  // One for each sign-in under way, so that two tabs do not undo each other.
  const stateName = (state) => `${plain ? "" : "__Secure-"}ws_state.${state}`;
  const setCookie = (name, value, seconds, sameSite) =>
    `${name}=${value}; Path=/auth; Max-Age=${seconds}; HttpOnly; SameSite=${sameSite}${plain ? "" : "; Secure"}`;
  const noSession = setCookie(sessionName, "", 0, "Strict");

  /** Google's answer, or an empty one that is not ok when none that can be read arrives. */
  const ask = async (name, fields) => {
    try {
      const answer = await fetch(google(name), { method: "POST", body: new URLSearchParams(fields), signal: AbortSignal.timeout(10_000) });
      return { ok: answer.ok, data: (await answer.json()) ?? {} };
    } catch {
      return { ok: false, data: {} };
    }
  };
  const askToken = (fields) =>
    ask("GOOGLE_TOKEN_URL", { client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...fields });

  const route = `${request.method} ${url.pathname}`;
  const key = await keyOf(env);

  if (route === "GET /auth/start") {
    if (!key) return page("failed", [], 503);
    const state = random();
    const verifier = random();
    const to = new URL(google("GOOGLE_AUTH_URL"));
    to.search = new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      redirect_uri: `${url.origin}/auth/callback`,
      response_type: "code",
      scope: `openid email ${DRIVE}`,
      access_type: "offline",
      prompt: "consent select_account",
      state,
      code_challenge: b64(new Uint8Array(await crypto.subtle.digest("SHA-256", utf8.encode(verifier)))),
      code_challenge_method: "S256",
    });
    const response = reply(302, null, null, [setCookie(stateName(state), verifier, 600, "Lax")]);
    response.headers.set("Location", to.href);
    return response;
  }

  if (route === "GET /auth/callback") {
    if (!key) return page("failed", [], 503);
    const state = url.searchParams.get("state") ?? "";
    const verifier = /^[\w-]{43}$/.test(state) && cookie(request, stateName(state));
    if (!verifier) return page("failed");
    const used = setCookie(stateName(state), "", 0, "Lax");
    // Google's own error text is never shown.
    const error = url.searchParams.get("error");
    if (error) return page(error === "access_denied" ? "cancelled" : "failed", [used]);
    const { ok, data } = await askToken({
      grant_type: "authorization_code",
      code: url.searchParams.get("code") ?? "",
      redirect_uri: `${url.origin}/auth/callback`,
      code_verifier: verifier,
    });
    if (!ok) return page("failed", [used]);
    // A person can untick Drive on Google's page.
    if (!String(data.scope).split(" ").includes(DRIVE)) return page("no-drive", [used]);
    const email = emailOf(String(data.id_token));
    if (!data.refresh_token || !email) return page("failed", [used]);
    const session = setCookie(sessionName, await seal(key, { r: data.refresh_token, e: email }), SESSION_SECONDS, "Strict");
    // A browser drops a larger cookie without a word, and "signed in" would be untrue.
    if (session.length > 4096) return page("failed", [used]);
    return page("ok", [used, session]);
  }

  if (route === "GET /auth/done.js") return reply(200, DONE_JS, "text/javascript");

  if (route === "POST /auth/token" || route === "POST /auth/signout") {
    // Another site cannot send this header without asking first, and nothing here says yes.
    if (request.headers.get("X-Writing-Software") !== "1" || request.headers.get("Origin") !== url.origin)
      return json(403, { error: "forbidden" });
    const session = key && (await unseal(key, cookie(request, sessionName) ?? ""));

    if (url.pathname === "/auth/signout") {
      if (session) await ask("GOOGLE_REVOKE_URL", { token: session.r });
      return reply(204, null, null, [noSession]);
    }

    if (!key) return json(503, { error: "not-configured" });
    if (!session) return json(401, { error: "signed-out" }, [noSession]);
    const { ok, data } = await askToken({ grant_type: "refresh_token", refresh_token: session.r });
    if (data.error === "invalid_grant") return json(401, { error: "signed-out" }, [noSession]);
    if (!ok || !data.access_token || !(data.expires_in > 0)) return json(502, { error: "unavailable" });
    const renewed = await seal(key, { r: data.refresh_token || session.r, e: session.e });
    return json(200, { accessToken: data.access_token, expiresAt: Date.now() + data.expires_in * 1000, email: session.e },
      [setCookie(sessionName, renewed, SESSION_SECONDS, "Strict")]);
  }

  return json(404, { error: "not-found" });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/auth/")) return env.ASSETS.fetch(request);
    try {
      return await auth(request, env, url);
    } catch {
      // The sign-in window shows a page, not a line of code.
      return /^\/auth\/(start|callback)$/.test(url.pathname) ? page("failed", [], 502) : json(502, { error: "unavailable" });
    }
  },
};
