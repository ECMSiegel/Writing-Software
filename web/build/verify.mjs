import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, resolve } from "node:path";

const root = process.cwd();
const outDir = resolve(root, process.argv[2] || process.env.WEB_OUTDIR || "dist-web");
const MAX_BYTES = 25 * 1024 * 1024;
const problems = [];
// The build is public: nothing in it may look like a secret, or like the login service's own code.
const SECRETS = {
  "a Google client secret": /GOCSPX-[\w-]{20,}/,
  "a Google client id": /\d{6,}-\w{20,}\.apps\.googleusercontent\.com/,
  "a Google access token": /ya29\.[\w-]{20,}/,
  "a Google refresh token": /1\/\/0[\w-]{30,}/,
  "a private key": /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  "a secret of the login service": /GOOGLE_CLIENT_SECRET|SESSION_KEY/,
};

const walk = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => !d.isDirectory()).map((d) => join(d.parentPath, d.name)).sort();

function parseTopRule(css, selector) {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const re = new RegExp(`(?:^|\\}|;)\\s*${escaped}\\s*\\{([^{}]*)\\}`, "gm");
  const bodies = [];
  let match;
  while ((match = re.exec(clean))) {
    bodies.push(match[1]);
  }
  return bodies.length ? bodies.join(";\n") : null;
}

function parseDarkRoot(css, selector = ':root:not([data-theme="light"])') {
  const clean = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const mediaMatch = /@media\s*\(\s*prefers-color-scheme:\s*dark\s*\)\s*\{([\s\S]*?)\n\}/.exec(clean);
  if (!mediaMatch) return null;
  return parseTopRule(mediaMatch[1], selector);
}

function propValue(body, prop) {
  if (!body) return null;
  const match = new RegExp(`(?:^|;)\\s*${prop}\\s*:\\s*([^;]+)`).exec(body);
  return match ? match[1].trim().replace(/\s+/g, " ") : null;
}

/** A --type-* size at today's scale, as "13px". */
function typePx(stylesRootBody, token) {
  const scaleRaw = propValue(stylesRootBody, "--type-scale");
  const bodyRaw = propValue(stylesRootBody, token);
  if (!scaleRaw || !bodyRaw) return null;
  const scale = Number(scaleRaw);
  if (!Number.isFinite(scale)) return null;
  const resolved = bodyRaw
    .replaceAll("var(--type-scale)", String(scale))
    .replace(/(\d+(?:\.\d+)?)px/g, "$1")
    .replace(/\bcalc\(/g, "(")
    .replace(/\bmax\(/g, "Math.max(")
    .replace(/\bmin\(/g, "Math.min(");
  if (!/^[0-9+\-*/().,\sMath.maxmin]+$/.test(resolved)) return null;
  const px = Function(`"use strict"; return (${resolved});`)();
  return Number.isFinite(px) ? `${px}px` : null;
}

if (!existsSync(outDir)) {
  problems.push(`output directory does not exist: ${outDir}`);
} else {
  const files = walk(outDir);
  for (const full of files) {
    const rel = relative(outDir, full).split("\\").join("/");
    const size = statSync(full).size;
    if (size > MAX_BYTES) {
      problems.push(`file over 25 MiB: ${rel} (${size} bytes)`);
    }
    const bytes = readFileSync(full, "latin1");
    for (const [what, pattern] of Object.entries(SECRETS)) if (pattern.test(bytes)) problems.push(`${what} in ${rel}`);
    const ext = extname(full);
    if (rel === "_headers" || ext === ".js" || ext === ".mjs" || ext === ".html" || ext === ".css") {
      const text = readFileSync(full, "utf8");
      if (/unsafe-eval/i.test(text)) {
        problems.push(`unsafe-eval found in ${rel}`);
      }
      if (/ipc\.localhost/i.test(text)) {
        problems.push(`ipc.localhost found in ${rel}`);
      }
    }
  }

  const headersPath = join(outDir, "_headers");
  if (!existsSync(headersPath) || !readFileSync(headersPath, "utf8").includes("Content-Security-Policy")) {
    problems.push("_headers is missing or lacks Content-Security-Policy");
  } else if (readFileSync(headersPath, "utf8") !== readFileSync(join(root, "web/public/_headers"), "utf8")) {
    problems.push("_headers is not the whole of web/public/_headers");
  }

  const indexPath = join(outDir, "index.html");
  if (!existsSync(indexPath)) {
    problems.push("index.html is missing");
  } else {
    const html = readFileSync(indexPath, "utf8");
    if (!/<noscript[\s>]/i.test(html)) problems.push("index.html has no <noscript>");
    if (!/href=["']\/boot\.css["']/.test(html)) problems.push("index.html does not link /boot.css");
    if (!/src=["']\/boot\.js["']/.test(html)) problems.push("index.html does not load /boot.js");
    for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
      if (!/\bsrc\s*=/.test(m[1]) || m[2].trim()) {
        problems.push("index.html contains an inline <script>");
      }
    }
  }

  // The packages of vite.config.ts: one that asks for a file of the app gets a new name with every version, and each
  // update downloads it again.
  const PACKAGE = /^assets\/(helpers|react|editor|pdflib|fontkit|citeproc|jszip|docx|markdownIt|exportFonts|pdf\.worker\.min)-[^/]*\.js$/;
  const packages = files.map((full) => relative(outDir, full).split("\\").join("/")).filter((rel) => PACKAGE.test(rel));
  if (packages.length !== 11) problems.push(`expected 11 package files, found ${packages.join(", ")}`);
  for (const rel of packages) {
    for (const [, asked] of readFileSync(join(outDir, rel), "utf8").matchAll(/(?:from|import)\s*"\.\/([^"]+\.js)"/g)) {
      if (!PACKAGE.test(`assets/${asked}`)) problems.push(`${rel} asks for ${asked}, a file of the app`);
    }
  }

  const stylesPath = join(root, "src/styles.css");
  const bootCssPath = join(outDir, "boot.css");
  if (!existsSync(bootCssPath)) {
    problems.push("boot.css is missing");
  } else {
    const stylesCss = readFileSync(stylesPath, "utf8");
    const bootCss = readFileSync(bootCssPath, "utf8");
    const sRoot = parseTopRule(stylesCss, ":root");
    const sDark = parseDarkRoot(stylesCss);
    const bRoot = parseTopRule(bootCss, ":root");
    const bDark = parseDarkRoot(bootCss);
    const bBody = parseTopRule(bootCss, "body");

    for (const token of ["--paper", "--text", "--ui-font"]) {
      const want = propValue(sRoot, token);
      const got = propValue(bRoot, token);
      if (!want || got !== want) {
        problems.push(`boot.css light ${token} (${got}) differs from src/styles.css (${want})`);
      }
    }
    for (const token of ["--paper", "--text"]) {
      const want = propValue(sDark, token);
      const got = propValue(bDark, token);
      if (!want || got !== want) {
        problems.push(`boot.css dark ${token} (${got}) differs from src/styles.css (${want})`);
      }
    }

    const wantBodySize = typePx(sRoot, "--type-body");
    const gotBodySize = propValue(bBody, "font-size");
    const fallback = /^var\(\s*--type-body\s*,\s*([^)]*?)\s*\)$/.exec(gotBodySize ?? "")?.[1];
    if (!wantBodySize || fallback !== wantBodySize) {
      problems.push(`boot.css body font-size (${gotBodySize}) must be var(--type-body, ${wantBodySize}), the resolved --type-body`);
    }
    // The sign-in window's page (web/server/worker.js).
    const signin = parseTopRule(bootCss.replace(/@media[^{]*\{[\s\S]*?\n\}/g, ""), ".signin-window");
    for (const token of ["--accent-plain", "--space-5", "--space-6", "--emph-bold", "--focus-offset", "--type-large"]) {
      const want = token === "--type-large" ? typePx(sRoot, token) : propValue(sRoot, token);
      const got = propValue(signin, token);
      if (!want || got !== want) problems.push(`boot.css .signin-window ${token} (${got}) differs from src/styles.css (${want})`);
    }
    const gotDark = propValue(parseDarkRoot(bootCss, ":root .signin-window"), "--accent-plain");
    if (!gotDark || gotDark !== propValue(sDark, "--accent-plain")) problems.push(`boot.css .signin-window dark --accent-plain (${gotDark}) differs from src/styles.css`);
    if (propValue(bBody, "font-family") !== "var(--ui-font)") {
      problems.push("boot.css body font-family must be var(--ui-font)");
    }
    if (propValue(bBody, "color") !== "var(--text)") {
      problems.push("boot.css body color must be var(--text)");
    }
    if (propValue(bBody, "background") !== "var(--paper)") {
      problems.push("boot.css body background must be var(--paper)");
    }
  }

  const swPath = join(outDir, "sw.js");
  if (!existsSync(swPath)) {
    problems.push("sw.js is missing");
  } else {
    const swText = readFileSync(swPath, "utf8");
    const list = /const FILES = (\{.*\});/.exec(swText)?.[1];
    if (!list) problems.push("sw.js has no FILES list");
    // A file changed after finish.mjs is refused by every browser: nobody would get this version, or be told.
    for (const [url, hash] of Object.entries(JSON.parse(list ?? "{}"))) {
      const full = join(outDir, url === "/" ? "index.html" : url);
      if (!existsSync(full) || `sha256-${createHash("sha256").update(readFileSync(full)).digest("base64")}` !== hash) {
        problems.push(`sw.js was not made for this ${url}`);
      }
    }
    for (const full of walk(join(outDir, "assets"))) {
      const rel = "/" + relative(outDir, full).split("\\").join("/");
      if (!swText.includes(rel)) {
        problems.push(`sw.js precache list misses ${rel}`);
      }
    }
  }
}

for (const p of problems) {
  console.error(`problem: ${p}`);
}
console.log(`${problems.length} problems`);
process.exit(problems.length === 0 ? 0 : 1);
