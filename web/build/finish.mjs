import { execSync } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

const root = process.cwd();
const outDir = resolve(root, process.env.WEB_OUTDIR || "dist-web");

if (!existsSync(outDir)) {
  throw new Error(`Web build directory not found: ${outDir}`);
}

copyFileSync(join(root, "src-tauri/icons/icon.png"), join(outDir, "icon-512.png"));
copyFileSync(join(root, "src-tauri/icons/128x128@2x.png"), join(outDir, "icon-256.png"));

// The privacy page is not to go online without a contact address.
if (readFileSync(join(outDir, "privacy.html"), "utf8").includes("CONTACT_EMAIL_NOT_SET")) {
  const said = "privacy.html has no contact address yet (CONTACT_EMAIL_NOT_SET in web/public/privacy.html).";
  if (process.env.WEB_PUBLISH === "1") throw new Error(`Not built for publishing: ${said}`);
  console.warn(`\n!!!!!!!!!! NOT READY TO PUBLISH: ${said} !!!!!!!!!!\n`);
}

let commit = "unknown";
try {
  commit = execSync("git rev-parse --short HEAD", { cwd: root, encoding: "utf8" }).trim();
} catch {
  // Keep fallback when git metadata is unavailable.
}

const builtAt = new Date().toISOString();
writeFileSync(join(outDir, "version.json"), JSON.stringify({ commit, builtAt }, null, 2) + "\n");

const walkFiles = (dir) =>
  readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((d) => !d.isDirectory()).map((d) => join(d.parentPath, d.name));

const swTemplatePath = join(root, "web/sw/sw.template.js");
// The privacy page is always the host's own: a host may send /privacy.html on to /privacy, as it does /index.html.
const skip = new Set(["sw.js", "_headers", "robots.txt", "version.json", "privacy.html", "page.css"]);
// What each file holds goes with its name: the worker keeps only those very files.
const hashOf = (full) => `sha256-${createHash("sha256").update(readFileSync(full)).digest("base64")}`;
const files = { "/": hashOf(join(outDir, "index.html")) };
for (const full of walkFiles(outDir)) {
  const rel = relative(outDir, full).split("\\").join("/");
  if (!skip.has(rel)) files[`/${rel}`] = hashOf(full);
}
const buildId = `${commit}-${Date.now()}`;
const kill = process.env.SW_KILL === "1" ? "true" : "false";
const filled = readFileSync(swTemplatePath, "utf8")
  .replaceAll("__PRECACHE__", JSON.stringify(files))
  .replaceAll("__BUILD_ID__", JSON.stringify(buildId))
  .replaceAll("__KILL__", kill);
writeFileSync(join(outDir, "sw.js"), filled);
