import { describe, expect, it } from "vitest";
import { healthRows } from "./HealthPopover";
import { formatDate } from "../dates";
import type { Health } from "../native/health";

const healthy: Health = {
  savedAt: "2026-12-01T10:00:00.000Z",
  revision: 7,
  check: "ok",
  safetyCopyAt: null,
  readableCopyCurrent: true,
};
const saved = { state: "saved" as const };
const when = (iso: string) => formatDate(new Date(iso), true);

describe("healthRows", () => {
  it("lists the five facts in order", () => {
    expect(healthRows(healthy, saved, { state: "off" }).map((r) => r.label)).toEqual([
      "Last saved",
      "Storage check",
      "Safety copy from the last session",
      "Readable copy",
      "Last backup",
    ]);
  });

  it("shows the save time when saved, and says so while a save is waiting, running or failed", () => {
    const off = { state: "off" as const };
    expect(healthRows(healthy, saved, off)[0].value).toBe(when("2026-12-01T10:00:00.000Z"));
    expect(healthRows(healthy, { state: "pending" }, off)[0].value).toBe("Waiting to save");
    expect(healthRows(healthy, { state: "saving" }, off)[0].value).toBe("Saving now");
    expect(healthRows(healthy, { state: "error", message: "Disk full" }, off)[0].value).toContain("Disk full");
  });

  it("reports a passing check as Passed and anything else as a problem", () => {
    const off = { state: "off" as const };
    expect(healthRows(healthy, saved, off)[1].value).toBe("Passed");
    expect(healthRows({ ...healthy, check: "*** in database main ***" }, saved, off)[1].value).toMatch(/^Problem: /);
  });

  it("shows the safety copy time, or None yet", () => {
    const off = { state: "off" as const };
    expect(healthRows(healthy, saved, off)[2].value).toBe("None yet");
    const copied = "2026-11-30T09:30:00.000Z";
    expect(healthRows({ ...healthy, safetyCopyAt: copied }, saved, off)[2].value).toBe(when(copied));
  });

  it("says whether the readable copy matches the saved revision", () => {
    const off = { state: "off" as const };
    expect(healthRows(healthy, saved, off)[3].value).toBe("Up to date");
    expect(healthRows({ ...healthy, readableCopyCurrent: false }, saved, off)[3].value).toBe("Out of date");
  });

  it("shows the last backup as Off, None yet, or its time", () => {
    expect(healthRows(healthy, saved, { state: "off" })[4].value).toBe("Off");
    expect(healthRows(healthy, saved, { state: "none" })[4].value).toBe("None yet");
    const madeAt = "2026-12-01T08:00:00.000Z";
    expect(healthRows(healthy, saved, { state: "at", madeAt })[4].value).toBe(when(madeAt));
  });

  it("shows Checking for the health facts until they arrive", () => {
    const rows = healthRows(null, saved, { state: "off" });
    expect(rows.slice(1, 4).map((r) => r.value)).toEqual(["Checking", "Checking", "Checking"]);
  });

  it("says the health could not be read when the read failed, instead of Checking forever", () => {
    const rows = healthRows(null, saved, { state: "off" }, true);
    expect(rows.slice(1, 4).map((r) => r.value)).toEqual([
      "Could not be read",
      "Could not be read",
      "Could not be read",
    ]);
  });
});
