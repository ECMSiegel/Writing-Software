import { invoke } from "@tauri-apps/api/core";
import { emit } from "@tauri-apps/api/event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { setDesktopForTesting } from "../storage";
import { projectHealth } from "./health";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => true, invoke: vi.fn() }));
vi.mock("@tauri-apps/api/event", () => ({ emit: vi.fn(() => Promise.resolve()) }));

const ID = "11111111-1111-4111-8111-111111111111";
const mac = (copies: () => Promise<void>) => {
  vi.mocked(emit).mockClear();
  // project_health looks at the revision in project.json alone, which can be right though a text copy was not written.
  const facts = { check: "ok", readableCopyCurrent: true };
  vi.mocked(invoke).mockReset().mockImplementation((command) => (command === "flush_mirrors" ? copies() : Promise.resolve(facts)));
};

beforeEach(() => setDesktopForTesting(true));
afterEach(() => setDesktopForTesting(false));

it("has the readable copies written before it says whether they are up to date", async () => {
  let written = false;
  mac(async () => {
    await new Promise((done) => setTimeout(done));
    written = true;
  });
  const read = projectHealth(ID);
  expect(vi.mocked(invoke).mock.calls).toEqual([["flush_mirrors", { id: ID }]]);
  expect(await read).toEqual({ check: "ok", readableCopyCurrent: true });
  expect(written).toBe(true);
  expect(vi.mocked(invoke).mock.calls[1]).toEqual(["project_health", { id: ID }]);
});

it("takes the message of a failed copy away once the copies are written", async () => {
  mac(() => Promise.resolve());
  await projectHealth(ID);
  expect(vi.mocked(emit).mock.calls).toEqual([["folio:mirror-status", { id: ID, error: null }]]);
});

it("calls the copies out of date when they cannot be written, and still tells the rest", async () => {
  mac(() => Promise.reject("Database saved, but portable copy failed for “Essay”: disk full."));
  expect(await projectHealth(ID)).toEqual({ check: "ok", readableCopyCurrent: false });
  expect(emit).not.toHaveBeenCalled();
});
