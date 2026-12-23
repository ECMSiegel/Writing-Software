import http from "node:http";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, join, resolve } from "node:path";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".wasm": "application/wasm",
  ".txt": "text/plain; charset=utf-8",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".otf": "font/otf",
};

let activeDir = resolve(process.env.WEB_OUTDIR || "dist-web");
const port = Number(process.env.PLAYWRIGHT_WEB_PORT || 1430);

function parseHeadersFile(dir) {
  const file = join(dir, "_headers");
  if (!existsSync(file)) return [];
  const rules = [];
  let current = null;
  for (const rawLine of readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!/^\s/.test(rawLine)) {
      current = { pattern: trimmed, headers: [] };
      rules.push(current);
    } else if (current) {
      const colon = trimmed.indexOf(":");
      if (colon > 0) {
        current.headers.push([trimmed.slice(0, colon).trim(), trimmed.slice(colon + 1).trim()]);
      }
    }
  }
  return rules;
}

function matchPattern(pattern, urlPath) {
  if (pattern === "/*") return true;
  if (pattern.endsWith("/*")) {
    return urlPath.startsWith(pattern.slice(0, -1));
  }
  return urlPath === pattern;
}

function headersFor(dir, urlPath) {
  const out = {};
  for (const rule of parseHeadersFile(dir)) {
    if (matchPattern(rule.pattern, urlPath)) {
      for (const [k, v] of rule.headers) out[k] = v;
    }
  }
  return out;
}

function readBody(req) {
  return new Promise((resolveBody) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolveBody(Buffer.concat(chunks).toString("utf8")));
  });
}

const server = http.createServer(async (req, res) => {
  const reqUrl = new URL(req.url || "/", `http://127.0.0.1:${port}`);
  if (reqUrl.pathname === "/__swap") {
    let dirParam = reqUrl.searchParams.get("dir") || "";
    if (!dirParam && req.method === "POST") {
      const raw = (await readBody(req)).trim();
      if (raw.startsWith("{")) {
        try {
          dirParam = String(JSON.parse(raw).dir || "");
        } catch {
          dirParam = "";
        }
      } else {
        dirParam = raw;
      }
    }
    const nextDir = dirParam ? resolve(dirParam) : "";
    if (!nextDir || !existsSync(nextDir) || !statSync(nextDir).isDirectory()) {
      res.writeHead(400, { "Content-Type": "application/json; charset=utf-8" });
      res.end(JSON.stringify({ ok: false, error: "Invalid directory" }));
      return;
    }
    activeDir = nextDir;
    res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
    res.end(JSON.stringify({ ok: true, dir: activeDir }));
    return;
  }

  let urlPath;
  try {
    urlPath = decodeURIComponent(reqUrl.pathname);
  } catch {
    res.writeHead(400).end("Bad request");
    return;
  }

  const relPath = urlPath === "/" ? "index.html" : urlPath.replace(/^\/+/, "");
  let filePath = resolve(activeDir, relPath);
  if (filePath !== activeDir && !filePath.startsWith(activeDir + "/")) {
    res.writeHead(403).end("Forbidden");
    return;
  }
  if (existsSync(filePath) && statSync(filePath).isDirectory()) {
    filePath = join(filePath, "index.html");
  }
  if (!existsSync(filePath)) {
    res.writeHead(404).end("Not found");
    return;
  }

  const headers = {
    "Content-Type": MIME[extname(filePath)] || "application/octet-stream",
    ...headersFor(activeDir, urlPath),
  };
  res.writeHead(200, headers);
  createReadStream(filePath).pipe(res);
});

server.listen(port, "127.0.0.1", () => {
  console.log(`serving ${activeDir} on http://127.0.0.1:${port}`);
});
