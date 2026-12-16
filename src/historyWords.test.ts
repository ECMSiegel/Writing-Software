// MN-8: one name for snapshots (master Decision 4). The panel and the snapshot dialog no longer say
// "Versions", "Create snapshot", "Keep a named snapshot" or "Close versions".
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (file: string) => readFileSync(join(ROOT, file), "utf8");

describe("snapshot words", () => {
  const panel = read("src/history/HistoryPanel.tsx");
  const app = read("src/App.tsx");
  const dialog = app.slice(app.indexOf("const snapshot = () =>"), app.indexOf("const snapshot = () =>") + 300);

  it("the panel is titled Snapshots & history, never Versions", () => {
    expect(panel).not.toMatch(/>\s*Versions\s*</);
    expect(panel).toMatch(/>\s*Snapshots &amp; history\s*<|>\s*\{?"Snapshots & history"\}?\s*</);
  });
  it("the panel's button is Take snapshot and its close button is named Close snapshots & history", () => {
    expect(panel).not.toContain("Create snapshot");
    expect(panel).not.toContain("Close versions");
    expect(panel).toContain("Take snapshot");
    expect(panel).toContain('aria-label="Close snapshots & history"');
    expect(panel).not.toContain("Keep a version before");
  });
  it("the snapshot dialog is titled Take snapshot and keeps its Snapshot name field", () => {
    expect(dialog).toContain('const snapshot = () =>');
    expect(app).not.toContain("Keep a named snapshot");
    expect(dialog).toContain('title: "Take snapshot"');
    expect(dialog).toContain('label: "Snapshot name"');
  });
});
