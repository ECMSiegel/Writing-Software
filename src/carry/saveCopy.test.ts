import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { SaveResult } from "../native/saveFile";
import { readStoredBundle, type StoredBundle } from "./bundle";
import { hold, P, sample } from "./fixtures";
import { describeLastCopy, readLastCopy } from "./lastCopy";
import { packCarryFile } from "./pack";
import { saveCompleteCopy } from "./saveCopy";
import { readSync, writeSync } from "./sync";

let base: StoredBundle;
let project: StoredBundle;
let stored: Map<string, string>;
beforeAll(async () => {
  base = await sample();
});
beforeEach(() => {
  project = structuredClone(base);
  stored = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => stored.get(k) ?? null,
    setItem: (k: string, v: string) => void stored.set(k, v),
  });
  // The last copy is noted in the web version only.
  vi.stubEnv("VITE_FOLIO_HOME", "web");
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const HANDED: SaveResult = { outcome: "handed" };
/** The real packer over a project that can change under it; `save` answers what a test says. */
const io = (answer: SaveResult = HANDED) => ({
  read: vi.fn(async () => structuredClone(project)),
  pack: vi.fn(packCarryFile),
  save: vi.fn(async (_request: unknown) => answer),
});
const make = (how: ReturnType<typeof io>, record = true) => saveCompleteCopy({ id: P, title: "Book", record }, how);

/** Holds one step until the project has moved on, then lets it go. */
async function changedWhile(step: "pack" | "save") {
  const how = io();
  let release = () => {};
  const held = new Promise<void>((resolve) => void (release = resolve));
  const reached = vi.fn();
  if (step === "pack") how.pack.mockImplementation(async (bundle, options) => {
    reached();
    await held;
    return packCarryFile(bundle, options);
  });
  else how.save.mockImplementation(async () => {
    reached();
    await held;
    return HANDED;
  });
  const running = make(how);
  await vi.waitFor(() => expect(reached).toHaveBeenCalled());
  project.project.revision = base.project.revision + 1;
  release();
  await running;
}

describe("saveCompleteCopy", () => {
  it.each(["pack", "save"] as const)("records the revision it packed when the project changes during %s", async (step) => {
    await changedWhile(step);
    const R = base.project.revision;
    expect(readSync(P)).toEqual({ originId: P, revision: R });
    expect(readLastCopy(P)).toMatchObject({ revision: R, outcome: "handed" });
    expect(describeLastCopy(readLastCopy(P), R + 1)).toContain("You have changed the project since.");
  });

  it("records a copy saved to a place, keeping the file last brought in", async () => {
    writeSync(P, { originId: P, revision: 1, receivedFp: "fp1:" + "a".repeat(64) });
    const how = io({ outcome: "saved", path: "/x/Book.pwproject" });
    expect(await make(how)).toEqual({ result: { outcome: "saved", path: "/x/Book.pwproject" }, missing: [] });
    expect(readSync(P)).toEqual({ originId: P, revision: base.project.revision, receivedFp: "fp1:" + "a".repeat(64) });
    expect(readLastCopy(P)).toMatchObject({ outcome: "saved" });
    expect(how.pack.mock.calls[0][1]).toEqual({ basedOn: "fp1:" + "a".repeat(64) });
    expect(how.save).toHaveBeenCalledWith({
      name: "Book.pwproject",
      data: expect.any(Uint8Array),
      type: "application/zip",
      filters: [{ name: "Complete project", extensions: ["pwproject"] }],
    });
  });

  it.each(["cancelled", "failed", "a throwing pack"])("leaves earlier records as they were after %s", async (how) => {
    const earlier = new Map([
      ["folio.carry.sync." + P, '{"originId":"o","revision":1}'],
      ["folio.web.lastCopy." + P, '{"at":"2026-01-01T00:00:00.000Z","revision":1,"outcome":"handed"}'],
    ]);
    for (const [key, value] of earlier) stored.set(key, value);
    const steps = io(how === "cancelled" ? { outcome: "cancelled" } : { outcome: "failed", message: "no" });
    if (how === "a throwing pack") {
      steps.pack.mockRejectedValue(new Error("boom"));
      await expect(make(steps)).rejects.toThrow("boom");
      expect(steps.save).not.toHaveBeenCalled();
    } else await make(steps);
    expect(stored).toEqual(earlier);
  });

  it("writes nothing when not asked to record", async () => {
    await make(io({ outcome: "saved", path: "/x" }), false);
    expect(stored.size).toBe(0);
  });

  it("names what the project itself lacked", async () => {
    project.files = project.files.filter((_, i) => i !== 2);
    project.missing = [{ assetId: base.files[2].id, kind: "pdf", name: "paper.pdf" }];
    expect((await make(io())).missing).toEqual(["paper.pdf"]);
  });

  it("reads the stored project itself when given no other way", async () => {
    vi.unstubAllEnvs();
    hold(base);
    const steps = { ...io(), read: readStoredBundle };
    await saveCompleteCopy({ id: P, title: "Book", record: true }, steps);
    expect(readSync(P)).toEqual({ originId: P, revision: base.project.revision });
  });
});
