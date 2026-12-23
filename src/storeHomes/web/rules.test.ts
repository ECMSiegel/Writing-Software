import { describe, expect, it } from "vitest";
import {
  HISTORY_CAP,
  checkSave,
  planBlobs,
  retained,
  type CheckSaveInput,
} from "./rules";

function baseInput(overrides: Partial<CheckSaveInput> = {}): CheckSaveInput {
  return {
    stored: {
      revision: 1,
      headerText: JSON.stringify({ id: "p1", title: "Draft", revision: 1 }),
      entryTexts: {
        e1: JSON.stringify({ id: "e1", text: "Keep this." }),
      },
      writeId: "w0",
    },
    sent: {
      revision: 2,
      headerText: JSON.stringify({ id: "p1", title: "Draft", revision: 2 }),
      entryTexts: {
        e1: JSON.stringify({ id: "e1", text: "Updated." }),
      },
    },
    baseRevision: 1,
    editingBase: 1,
    attempts: [],
    createOnly: false,
    ...overrides,
  };
}

describe("retained", () => {
  // Port of store.rs retention_keeps_recent_saves_then_thins_by_time + 5,000 synthetic revisions.
  it("keeps recent saves then thins by clock-aligned 5-minute and hourly windows up to HISTORY_CAP", () => {
    expect(HISTORY_CAP).toBe(2000);
    const now = 1_000_000_000;
    const minute = 60;
    const rows: { revision: number; savedAt: number }[] = [];
    let revision = 0;
    const at = (t: number) => {
      revision += 1;
      rows.push({ revision, savedAt: t });
      return revision;
    };

    // Three days ago: four saves inside one clock hour, one in the next hour.
    const oldHour = Math.floor((now - 3 * 24 * 3600) / 3600) * 3600;
    const old = [5, 20, 40, 55].map((m) => at(oldHour + m * minute));
    const nextHour = at(oldHour + 65 * minute);

    // Two hours ago: three saves in one 5-minute window, one in the next.
    const windowStart = Math.floor((now - 2 * 3600) / 300) * 300;
    const day = [0, 60, 120].map((s) => at(windowStart + s));
    const nextWindow = at(windowStart + 300);

    // The last ten minutes: every save, even seconds apart.
    const recent = Array.from({ length: 20 }, (_, i) =>
      at(now - 9 * minute + i * 5),
    );

    const keep = retained(rows, now);
    expect(keep.has(old[3])).toBe(true);
    expect(old.slice(0, 3).some((r) => keep.has(r))).toBe(false);
    expect(keep.has(nextHour)).toBe(true);
    expect(keep.has(day[2])).toBe(true);
    expect(day.slice(0, 2).some((r) => keep.has(r))).toBe(false);
    expect(keep.has(nextWindow)).toBe(true);
    expect(recent.every((r) => keep.has(r))).toBe(true);
    expect(keep.size).toBe(2 + 2 + recent.length);

    // Thinning is stable: pruning what is already pruned keeps the same rows.
    const survivors = rows.filter((r) => keep.has(r.revision));
    expect(retained(survivors, now)).toEqual(keep);

    // The cap keeps the newest saves.
    const flood = Array.from({ length: HISTORY_CAP + 50 }, (_, i) => ({
      revision: i + 1,
      savedAt: now,
    }));
    const capped = retained(flood, now);
    expect(capped.size).toBe(HISTORY_CAP);
    expect(capped.has(HISTORY_CAP + 50)).toBe(true);
    expect(capped.has(50)).toBe(false);
  });

  it("caps 5,000 synthetic revisions to at most HISTORY_CAP, keeping the newest", () => {
    const now = 1_700_000_000;
    const recent5000 = Array.from({ length: 5000 }, (_, i) => ({
      revision: i + 1,
      savedAt: now - (5000 - i) * 0.05,
    }));
    const keptRecent = retained(recent5000, now);
    expect(keptRecent.size).toBe(HISTORY_CAP);
    expect(keptRecent.has(5000)).toBe(true);
    expect(keptRecent.has(3001)).toBe(true);
    expect(keptRecent.has(3000)).toBe(false);

    // Mixed ages across 5,000 revisions never exceed HISTORY_CAP.
    const spread5000 = Array.from({ length: 5000 }, (_, i) => ({
      revision: i + 1,
      savedAt: now - (5000 - i) * 60,
    }));
    const keptSpread = retained(spread5000, now);
    expect(keptSpread.size).toBeLessThanOrEqual(HISTORY_CAP);
    expect(keptSpread.has(5000)).toBe(true);
  });
});

describe("planBlobs + retained (history sharing and age pruning)", () => {
  // Port of store.rs history_shares_unchanged_entries_and_prunes_by_age.
  it("shares unchanged entry blobs and sweeps only blobs no entry, kept history row, or snapshot names", () => {
    const now = 1_700_000_000;
    const twoDaysAgo = now - 2 * 24 * 3600;
    const hour = twoDaysAgo - (twoDaysAgo % 3600);

    // Revisions 1..5 archived; untouched section shares "b-untouched" across all revisions.
    const historyRows = [
      { revision: 1, savedAt: hour + 1, blobs: { s1: "b1", s2: "b-untouched" } },
      { revision: 2, savedAt: hour + 2, blobs: { s1: "b2", s2: "b-untouched" } },
      { revision: 3, savedAt: hour + 3, blobs: { s1: "b3", s2: "b-untouched" } },
      { revision: 4, savedAt: hour + 4, blobs: { s1: "b4", s2: "b-untouched" } },
      { revision: 5, savedAt: now - 30, blobs: { s1: "b5", s2: "b-untouched" } },
      { revision: 6, savedAt: now - 10, blobs: { s1: "b6", s2: "b-untouched" } },
    ];

    const keep = retained(
      historyRows.map(({ revision, savedAt }) => ({ revision, savedAt })),
      now,
    );
    expect([...keep].sort((a, b) => b - a)).toEqual([6, 5, 4]);

    const keptHistory = historyRows.filter((h) => keep.has(h.revision));
    const storedBlobs = [
      "b-untouched",
      "b1",
      "b2",
      "b3",
      "b4",
      "b5",
      "b6",
      "b7",
    ];
    const currentEntries = { s1: "b7", s2: "b-untouched" };

    // Revisions 1..3 were pruned, so b1..b3 are unreferenced; b4..b7 and b-untouched remain.
    expect(
      planBlobs({
        stored: storedBlobs,
        entries: currentEntries,
        history: keptHistory.map((h) => h.blobs),
        snapshots: [],
      }),
    ).toEqual(["b1", "b2", "b3"]);

    // A snapshot referencing b2 preserves b2.
    expect(
      planBlobs({
        stored: storedBlobs,
        entries: currentEntries,
        history: keptHistory.map((h) => h.blobs),
        snapshots: [{ s1: "b2", s2: "b-untouched" }],
      }),
    ).toEqual(["b1", "b3"]);

    // Numeric keys and Iterable collections (arrays/Sets with nullish gaps) work identically.
    expect(
      planBlobs<number>({
        stored: [1, 2, 3, 4],
        entries: [1, null, undefined],
        history: [new Set([2])],
        snapshots: [[3]],
      }),
    ).toEqual([4]);
  });
});

describe("checkSave", () => {
  it("writes a valid next revision when stored revision matches editingBase", () => {
    expect(checkSave(baseInput())).toEqual({ action: "write", editingBase: 1 });
  });

  // Port of store.rs stale and conflicting write checks (malformed_stale_and_conflicting_writes_preserve_data & delta_saves).
  it("handles retries, conflicts, lower revisions, and stale bases like Rust", () => {
    const stored = {
      revision: 2,
      headerText: JSON.stringify({ id: "p1", title: "Draft", revision: 2 }),
      entryTexts: {
        s1: JSON.stringify({ id: "s1", text: "Keep this." }),
        s2: JSON.stringify({ id: "s2", text: "Changed alone." }),
      },
      writeId: "w2",
    };

    // Identical delta retry at same revision is a no-op.
    expect(
      checkSave(
        baseInput({
          stored,
          sent: {
            revision: 2,
            headerText: stored.headerText,
            entryTexts: { s2: stored.entryTexts.s2 },
          },
          baseRevision: 1,
          editingBase: 2,
        }),
      ),
    ).toEqual({ action: "noop", editingBase: 2 });

    // Different header at same revision is a conflict.
    expect(
      checkSave(
        baseInput({
          stored,
          sent: {
            revision: 2,
            headerText: JSON.stringify({ id: "p1", title: "Conflict", revision: 2 }),
            entryTexts: { s2: stored.entryTexts.s2 },
          },
          baseRevision: 1,
          editingBase: 2,
        }),
      ),
    ).toEqual({
      action: "refuse",
      message: "A newer revision is already on disk. Your recovery journal has been kept.",
      editingBase: 2,
    });

    // Different entry body at same revision is a conflict.
    expect(
      checkSave(
        baseInput({
          stored,
          sent: {
            revision: 2,
            headerText: stored.headerText,
            entryTexts: { s1: JSON.stringify({ id: "s1", text: "Conflict" }) },
          },
          baseRevision: 1,
          editingBase: 2,
        }),
      ),
    ).toEqual({
      action: "refuse",
      message: "A newer revision is already on disk. Your recovery journal has been kept.",
      editingBase: 2,
    });

    // Lower sent revision is refused as newer revision on disk.
    expect(
      checkSave(
        baseInput({
          stored,
          sent: {
            revision: 1,
            headerText: stored.headerText,
            entryTexts: {},
          },
          baseRevision: 1,
          editingBase: 2,
        }),
      ),
    ).toEqual({
      action: "refuse",
      message: "A newer revision is already on disk. Your recovery journal has been kept.",
      editingBase: 2,
    });

    // baseRevision above stored revision is refused as older than expected.
    expect(
      checkSave(
        baseInput({
          stored,
          sent: {
            revision: 3,
            headerText: JSON.stringify({ id: "p1", title: "Draft", revision: 3 }),
            entryTexts: {},
          },
          baseRevision: 7,
          editingBase: 2,
        }),
      ),
    ).toEqual({
      action: "refuse",
      message: "The saved project is older than this editor expected. Retry to save every section.",
      editingBase: 2,
    });
  });

  // Tab-rule cases (O3 step 5).
  it("refuses when stored revision was raised from outside, even with higher header revision", () => {
    const res = checkSave(
      baseInput({
        stored: {
          revision: 5,
          headerText: "h5",
          entryTexts: { e1: "t5" },
          writeId: "other-tab-write",
        },
        sent: {
          revision: 6,
          headerText: "h6",
          entryTexts: { e1: "t6" },
        },
        baseRevision: null,
        editingBase: 4,
        attempts: [],
      }),
    );
    expect(res).toEqual({
      action: "refuse",
      message:
        "This project was changed in another tab or window. Your writing is kept in this tab's recovery journal. Reload to open the newer copy.",
      editingBase: 4,
    });
  });

  it("refuses when editingBase is null for an existing stored row", () => {
    const res = checkSave(
      baseInput({
        stored: {
          revision: 3,
          headerText: "h3",
          entryTexts: { e1: "t3" },
          writeId: "w3",
        },
        sent: {
          revision: 4,
          headerText: "h4",
          entryTexts: { e1: "t4" },
        },
        baseRevision: 3,
        editingBase: null,
        attempts: [],
      }),
    );
    expect(res).toEqual({
      action: "refuse",
      message: "This tab did not open this project. Reload to open it.",
      editingBase: null,
    });
  });

  it("handles createOnly with no stored row (write) and with a stored row (refused by rule 1)", () => {
    expect(
      checkSave(
        baseInput({
          stored: null,
          sent: { revision: 1, headerText: "h1", entryTexts: { e1: "t1" } },
          baseRevision: null,
          editingBase: null,
          createOnly: true,
        }),
      ),
    ).toEqual({ action: "write", editingBase: null });

    expect(
      checkSave(
        baseInput({
          stored: {
            revision: 1,
            headerText: "h1",
            entryTexts: { e1: "t1" },
            writeId: "w1",
          },
          sent: { revision: 1, headerText: "h1", entryTexts: { e1: "t1" } },
          baseRevision: null,
          editingBase: null,
          createOnly: true,
        }),
      ),
    ).toEqual({
      action: "refuse",
      message: "A project with this identity already exists; nothing was replaced.",
      editingBase: null,
    });
  });

  it("allows a plain save with no stored row only when both bases are null", () => {
    expect(
      checkSave(
        baseInput({
          stored: null,
          sent: { revision: 1, headerText: "h1", entryTexts: { e1: "t1" } },
          baseRevision: null,
          editingBase: null,
          createOnly: false,
        }),
      ),
    ).toEqual({ action: "write", editingBase: null });

    for (const [baseRevision, editingBase] of [
      [1, null],
      [null, 1],
      [1, 1],
    ] as const) {
      expect(
        checkSave(
          baseInput({
            stored: null,
            sent: { revision: 2, headerText: "h2", entryTexts: { e1: "t2" } },
            baseRevision,
            editingBase,
            createOnly: false,
          }),
        ),
      ).toEqual({
        action: "refuse",
        message:
          "The saved project is older than this editor expected. Retry to save every section.",
        editingBase,
      });
    }
  });

  it("returns noop for an identical retry even when editingBase is stale", () => {
    expect(
      checkSave(
        baseInput({
          stored: {
            revision: 5,
            headerText: "h5",
            entryTexts: { e1: "t5" },
            writeId: "w-unknown",
          },
          sent: {
            revision: 5,
            headerText: "h5",
            entryTexts: { e1: "t5" },
          },
          baseRevision: 4,
          editingBase: 4,
          attempts: [],
        }),
      ),
    ).toEqual({ action: "noop", editingBase: 4 });

    expect(
      checkSave(
        baseInput({
          stored: {
            revision: 5,
            headerText: "h5",
            entryTexts: { e1: "t5" },
            writeId: "w-unknown",
          },
          sent: {
            revision: 5,
            headerText: "h5",
            entryTexts: { e1: "t5" },
          },
          baseRevision: null,
          editingBase: null,
          attempts: [],
        }),
      ),
    ).toEqual({ action: "noop", editingBase: null });
  });

  it("accepts a newer edit after an unclear write when stored writeId matches any earlier attempt, and refuses when it matches none", () => {
    const R = 10;
    expect(
      checkSave(
        baseInput({
          stored: {
            revision: R + 1,
            headerText: "h11",
            entryTexts: { e1: "t11" },
            writeId: "attempt-1",
          },
          sent: {
            revision: R + 2,
            headerText: "h12",
            entryTexts: { e1: "t12" },
          },
          baseRevision: R,
          editingBase: R,
          attempts: [
            { writeId: "attempt-1", revision: R + 1 },
            { writeId: "attempt-2", revision: R + 2 },
          ],
        }),
      ),
    ).toEqual({ action: "write", editingBase: R + 1 });

    expect(
      checkSave(
        baseInput({
          stored: {
            revision: R + 1,
            headerText: "h11",
            entryTexts: { e1: "t11" },
            writeId: "other-tab",
          },
          sent: {
            revision: R + 2,
            headerText: "h12",
            entryTexts: { e1: "t12" },
          },
          baseRevision: R,
          editingBase: R,
          attempts: [
            { writeId: "attempt-1", revision: R + 1 },
            { writeId: "attempt-2", revision: R + 2 },
          ],
        }),
      ),
    ).toEqual({
      action: "refuse",
      message:
        "This project was changed in another tab or window. Your writing is kept in this tab's recovery journal. Reload to open the newer copy.",
      editingBase: R,
    });
  });
});
