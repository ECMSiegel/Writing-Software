// The login service of the browser version: Google sign-in, and the page of the small window in which a Drive folder is
// chosen. It keeps nothing of its own (the refresh token is sealed into a cookie in the writer's browser) and no writing
// passes through it. The host serves the app's files itself and calls this for /auth/* only (wrangler.jsonc). See
// docs/web-hosting.md.

const GOOGLE = {
  GOOGLE_AUTH_URL: "https://accounts.google.com/o/oauth2/v2/auth",
  GOOGLE_TOKEN_URL: "https://oauth2.googleapis.com/token",
};
const DRIVE = "https://www.googleapis.com/auth/drive.file";
const SESSION_SECONDS = 180 * 24 * 60 * 60;

const WORDS = {
  ok: ["Signed in", "You can close this window."],
  cancelled: ["Sign-in cancelled", "Nothing has changed. You can close this window."],
  "no-drive": ["Google Drive was not allowed", "Nothing is kept in your Google Drive. To use it, try again and tick the Google Drive box."],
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

// Google's chooser runs in this page only, never in the app's: what it needs of Google is let in here and nowhere else.
const FOLDER_CSP = "default-src 'none'; script-src 'self' https://apis.google.com; frame-src https://docs.google.com https://drive.google.com; " +
  "style-src 'self' 'unsafe-inline' https://www.gstatic.com; img-src 'self' data: https://*.gstatic.com https://*.googleusercontent.com; " +
  "connect-src 'self' https://apis.google.com; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
// The token is the app's own, from the sign-in service. What is picked goes to the app's tab, which asks Drive about it.
const FOLDER_JS = `const tag = document.currentScript;
const say = (words) => (document.getElementById("said").textContent = words);
const answer = (more) => {
  new BroadcastChannel("folio.drive.auth").postMessage({ kind: "folder", ...more });
  close();
};
const load = (src) => new Promise((done, failed) => {
  const script = document.createElement("script");
  script.src = src;
  script.onload = done;
  script.onerror = failed;
  document.head.append(script);
});
async function choose() {
  const got = await fetch("/auth/token", { method: "POST", headers: { "X-Writing-Software": "1" } });
  if (got.status === 401) return say("You are no longer signed in. Close this window and reconnect Google Drive.");
  if (!got.ok) throw new Error("no token");
  const { accessToken } = await got.json();
  await load("https://apis.google.com/js/api.js");
  await new Promise((done, failed) => gapi.load("picker", { callback: done, onerror: failed, timeout: 20000, ontimeout: failed }));
  const { picker } = google;
  const view = new picker.DocsView().setIncludeFolders(true).setSelectFolderEnabled(true)
    .setMimeTypes("application/vnd.google-apps.folder").setMode(picker.DocsViewMode.LIST);
  new picker.PickerBuilder().addView(view).setOAuthToken(accessToken).setDeveloperKey(tag.dataset.key)
    .setAppId(tag.dataset.app).setTitle("Choose a folder").setSize(innerWidth, innerHeight)
    .setCallback((data) => {
      const action = data[picker.Response.ACTION];
      if (action === picker.Action.CANCEL) return answer({});
      if (action !== picker.Action.PICKED) return;
      const folder = data[picker.Response.DOCUMENTS][0];
      answer({ id: folder[picker.Document.ID], name: folder[picker.Document.NAME] });
    })
    .build().setVisible(true);
}
choose().catch(() => say("Google's folder window did not load. Close this window and try again."));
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

function reply(status, body, type, cookies = [], csp) {
  const headers = new Headers({
    "Cache-Control": "no-store",
    // The chooser's key is limited to our address, so Google must be told that address, and no more of it.
    "Referrer-Policy": csp ? "strict-origin-when-cross-origin" : "no-referrer",
    "X-Content-Type-Options": "nosniff",
  });
  if (type) headers.set("Content-Type", `${type}; charset=utf-8`);
  // The host's _headers file does not reach an answer made here.
  if (type === "text/html")
    headers.set("Content-Security-Policy", csp ?? "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'");
  for (const value of cookies) headers.append("Set-Cookie", value);
  return new Response(body, { status, headers });
}

const json = (status, body, cookies) => reply(status, JSON.stringify(body), "application/json", cookies);

/** A page of a small window: the mark, a word of what happens, and the script that goes on from there. */
const small = (heading, words, rest) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Writing Software</title>
<link rel="icon" type="image/png" href="/icon-256.png">
<link rel="stylesheet" href="/boot.css">
<body>
<main class="signin-window">
<div role="img" aria-label="Writing Software">${LOGO}</div>
<h1>${heading}</h1>
<p id="said" role="status">${words}</p>
${rest}
</main>
`;

/** The window that was opened for Google ends here. It says how it went to the app's tabs and closes itself. */
const page = (result, cookies, status = 200) => reply(status,
  small(WORDS[result][0], WORDS[result][1],
    `<p><a href="/">Open Writing Software</a></p>\n<script src="/auth/done.js" data-result="${result}"></script>`), "text/html", cookies);

const attribute = (value) => value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
/** The window in which a folder is chosen. */
function folderPage(env) {
  // The project number is what the client id begins with.
  const script = `<script src="/auth/folder.js" data-key="${attribute(env.GOOGLE_API_KEY)}" ` +
    `data-app="${attribute(env.GOOGLE_CLIENT_ID.split("-")[0])}"></script>`;
  return reply(200, small("Choose a folder", "Opening Google's folder window…", script), "text/html", [], FOLDER_CSP);
}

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
  const askToken = async (fields) => {
    const body = new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, ...fields });
    try {
      const answer = await fetch(google("GOOGLE_TOKEN_URL"), { method: "POST", body, signal: AbortSignal.timeout(10_000) });
      return { ok: answer.ok, data: (await answer.json()) ?? {} };
    } catch {
      return { ok: false, data: {} };
    }
  };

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
  // Without the key of Google's chooser there is no chooser: no page, no script, and the app is told so below.
  const chooser = !!(env.GOOGLE_API_KEY && env.GOOGLE_CLIENT_ID);
  if (chooser && route === "GET /auth/folder") return folderPage(env);
  if (chooser && route === "GET /auth/folder.js") return reply(200, FOLDER_JS, "text/javascript");

  if (route === "POST /auth/token" || route === "POST /auth/signout") {
    // Another site cannot send this header without asking first, and nothing here says yes.
    if (request.headers.get("X-Writing-Software") !== "1" || request.headers.get("Origin") !== url.origin)
      return json(403, { error: "forbidden" });
    // This browser only. Taking the permission back at Google would sign out the writer's other computers too.
    if (url.pathname === "/auth/signout") return reply(204, null, null, [noSession]);

    if (!key) return json(503, { error: "not-configured" });
    const session = await unseal(key, cookie(request, sessionName) ?? "");
    if (!session) return json(401, { error: "signed-out" }, [noSession]);
    const { ok, data } = await askToken({ grant_type: "refresh_token", refresh_token: session.r });
    if (data.error === "invalid_grant") return json(401, { error: "signed-out" }, [noSession]);
    if (!ok || !data.access_token || !(data.expires_in > 0)) return json(502, { error: "unavailable" });
    const renewed = await seal(key, { r: data.refresh_token || session.r, e: session.e });
    const answer = { accessToken: data.access_token, expiresAt: Date.now() + data.expires_in * 1000, email: session.e, folder: chooser };
    return json(200, answer, [setCookie(sessionName, renewed, SESSION_SECONDS, "Strict")]);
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
