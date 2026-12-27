import { afterEach, describe, expect, it, vi } from "vitest";

const invokeMock = vi.hoisted(() => vi.fn());
vi.mock("@tauri-apps/api/core", () => ({ invoke: invokeMock }));

const asDesktop = () => vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  invokeMock.mockReset();
});
import {
  pollZoteroUpdates,
  refreshFromZotero,
  fetchZoteroItems,
  zoteroItemKey,
  zoteroStatusText,
} from "./zotero";
import type { Source } from "./types";

const reply = (items: unknown[], extra: Record<string, unknown> = {}) => ({ items, notModified: false, version: 12, totalResults: items.length, ...extra });
const url = (key: string) => `http://zotero.org/users/12345/items/${key}`;
const item = (key: string, title = `Item ${key}`) => ({ id: url(key), type: "book", title });
const src = (id: string, extra: Partial<Source> = {}): Source => ({ id, kind: "book", title: id, authors: [], ...extra });

describe("refreshFromZotero", () => {
  it("(a) sends since when given and leaves it out for a full read", async () => {
    asDesktop();
    invokeMock.mockResolvedValue(reply([item("AAAA1111")]));
    await refreshFromZotero([], { since: 7 });
    expect(invokeMock.mock.calls[0][1].request.since).toBe(7);
    invokeMock.mockClear();
    await refreshFromZotero([], { since: 7, full: true });
    expect(invokeMock.mock.calls[0][1].request.since).toBeUndefined();
    invokeMock.mockClear();
    await refreshFromZotero([], {});
    expect(invokeMock.mock.calls[0][1].request.since).toBeUndefined();
  });

  it("(b) a not-modified reply gives mode unchanged and no result", async () => {
    asDesktop();
    invokeMock.mockResolvedValue({ items: [], notModified: true, version: 7 });
    const out = await refreshFromZotero([src("a", { cslId: url("AAAA1111") })], { since: 7 });
    expect(out.result).toBeNull();
    expect(out.zotero).toMatchObject({ mode: "unchanged", version: 7, removedSourceIds: [], backSourceIds: [] });
  });

  it("(c) a full read lists removed and back sources and ignores sources with no Zotero key", async () => {
    asDesktop();
    invokeMock.mockResolvedValue(reply([item("KEEP1111"), item("BACK2222")]));
    const sources = [
      src("kept", { cslId: url("KEEP1111") }),
      src("gone", { cslId: url("GONE3333") }),
      src("viaOrigin", { cslData: { zoteroOrigin: { itemKey: "GONE4444" } } }),
      src("back", { cslId: url("BACK2222"), notInZotero: true }),
      src("manual"),
      src("plainId", { cslId: "z1" }),
    ];
    const out = await refreshFromZotero(sources, { full: true });
    expect(out.zotero.mode).toBe("full");
    expect(out.zotero.version).toBe(12);
    expect(out.zotero.removedSourceIds.sort()).toEqual(["gone", "viaOrigin"]);
    expect(out.zotero.backSourceIds).toEqual(["back"]);
    expect(out.result?.zotero).toBe(out.zotero);
    expect(out.result?.existingSources).toHaveLength(6);
  });

  it("(c2) a full read leaves sources from a group library alone: only the personal library was read", async () => {
    asDesktop();
    invokeMock.mockResolvedValue(reply([item("KEEP1111")]));
    const group = (key: string) => `http://zotero.org/groups/123/items/${key}`;
    const sources = [
      src("fromGroupFile", { cslId: group("GRUP1111") }),
      src("fromGroupOrigin", { cslData: { zoteroOrigin: { itemKey: group("GRUP2222") } } }),
      src("rawKeyGroup", { cslData: { zoteroOrigin: { itemKey: "GRUP3333" } }, cslId: group("GRUP3333") }),
      src("gone", { cslId: url("GONE3333") }),
    ];
    const out = await refreshFromZotero(sources, { full: true });
    expect(out.zotero.removedSourceIds).toEqual(["gone"]);
  });

  it("(c3) a full read takes back the mark an older version gave a source from a group library", async () => {
    asDesktop();
    invokeMock.mockResolvedValue(reply([item("KEEP1111")]));
    const marked = { ...src("marked", { cslId: "http://zotero.org/groups/123/items/GRUP1111" }), notInZotero: true };
    expect((await refreshFromZotero([marked], { full: true })).zotero.backSourceIds).toEqual(["marked"]);
    invokeMock.mockResolvedValue(reply([]));
    expect((await refreshFromZotero([marked], { full: true })).zotero.removedSourceIds).toEqual([]);
  });

  it("(d) an empty reply marks nothing and says so", async () => {
    asDesktop();
    invokeMock.mockResolvedValue(reply([]));
    const out = await refreshFromZotero([src("a", { cslId: url("AAAA1111") })], { full: true });
    expect(out.zotero.removedSourceIds).toEqual([]);
    expect(zoteroStatusText(out.zotero)).toMatch(/empty|no items/i);
  });

  it("(e) an incremental read never marks anything removed", async () => {
    asDesktop();
    invokeMock.mockResolvedValue(reply([item("NEW00001")], { version: 20 }));
    const out = await refreshFromZotero([src("a", { cslId: url("AAAA1111") })], { since: 12 });
    expect(out.zotero).toMatchObject({ mode: "incremental", version: 20, removedSourceIds: [], backSourceIds: [] });
    expect(out.result?.sources).toHaveLength(1);
  });

  it("(f) a partial library propagates", async () => {
    asDesktop();
    invokeMock.mockResolvedValue(reply([item("AAAA1111")], { totalResults: 5 }));
    await expect(refreshFromZotero([], { full: true })).rejects.toThrow(/only part/i);
  });
});

describe("zoteroItemKey", () => {
  it("reads the key from an origin, or from a Zotero-form cslId, else null", () => {
    expect(zoteroItemKey(url("ABCD2345"))).toBe("ABCD2345");
    expect(zoteroItemKey(src("a", { cslId: url("ABCD2345") }))).toBe("ABCD2345");
    expect(zoteroItemKey(src("a", { cslData: { zoteroOrigin: { itemKey: url("WXYZ6789") } }, cslId: url("ABCD2345") }))).toBe("WXYZ6789");
    expect(zoteroItemKey(src("a", { cslData: { zoteroOrigin: { itemKey: "RAWKEY12" } } }))).toBe("RAWKEY12");
    expect(zoteroItemKey(src("a", { cslId: "z1" }))).toBeNull();
    expect(zoteroItemKey(src("a"))).toBeNull();
  });
});

describe("pollZoteroUpdates with a starting version", () => {
  it("(g) sends since on the first request, updates only when the version changes, and stops on abort", async () => {
    asDesktop();
    vi.useFakeTimers();
    const controller = new AbortController();
    const onUpdate = vi.fn();
    invokeMock
      .mockResolvedValueOnce(reply([], { version: 7 }))
      .mockResolvedValueOnce(reply([item("NEW00001")], { version: 8 }))
      .mockResolvedValue(reply([], { version: 8 }));
    const done = pollZoteroUpdates({ resource: "users/0/items", since: 7, signal: controller.signal, onUpdate });
    await vi.advanceTimersByTimeAsync(0);
    expect(invokeMock.mock.calls[0][1].request.since).toBe(7);
    expect(onUpdate).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(invokeMock.mock.calls[1][1].request.since).toBe(7);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(onUpdate).toHaveBeenCalledTimes(1);
    controller.abort();
    await done;
    const calls = invokeMock.mock.calls.length;
    await vi.advanceTimersByTimeAsync(120_000);
    expect(invokeMock.mock.calls.length).toBe(calls);
  });
});

describe("a Zotero watch that is stopped", () => {
  it("says nothing about an answer that was on its way", async () => {
    asDesktop();
    const controller = new AbortController();
    const onUpdate = vi.fn();
    let answer!: (value: unknown) => void;
    invokeMock.mockReturnValueOnce(new Promise((resolve) => { answer = resolve; }));
    const done = pollZoteroUpdates({ resource: "users/0/items", since: 7, signal: controller.signal, onUpdate });
    controller.abort();
    answer(reply([item("NEW00001")], { version: 8 }));
    await done;
    expect(onUpdate).not.toHaveBeenCalled();
  });
});

describe("Rust error texts", () => {
  it("(h) pass through fetchZoteroItems unchanged", async () => {
    asDesktop();
    for (const text of [
      "Zotero is not running. Open Zotero, then try again.",
    ]) {
      invokeMock.mockRejectedValueOnce(text);
      await expect(fetchZoteroItems({ resource: "users/0/items" })).rejects.toThrow(new RegExp(`^${text.replace(/[.*+?^${}()|[\]\\>]/g, "\\$&")}$`));
    }
  });
});
