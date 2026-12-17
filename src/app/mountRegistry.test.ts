import { describe, expect, it } from "vitest";
import { claimSlot, createMounts, type MountToken } from "./mountRegistry";

// SC-7: which mount of a section may publish. Only the current holder of this project, entry and epoch is live;
// opening a replacement supersedes the old holder at once; revoking is by identity and never brings an older token back.

function registry(start = 0) {
  const epoch = { current: start };
  return { epoch, mounts: createMounts(() => epoch.current) };
}

describe("createMounts (SC-7)", () => {
  it("a second open immediately supersedes the old holder, before the old one's cleanup runs", () => {
    const { mounts } = registry();
    const first = mounts.open("p", "a");
    expect(mounts.isLive(first)).toBe(true);
    const second = mounts.open("p", "a");
    expect(second.mount).not.toBe(first.mount);
    expect(mounts.isLive(first)).toBe(false);
    expect(mounts.isLive(second)).toBe(true);
    expect(mounts.holder("a")).toBe(second);
  });

  it("a raised epoch makes every older token dead; a token opened at the new epoch is live", () => {
    const { epoch, mounts } = registry(3);
    const a = mounts.open("p", "a");
    const b = mounts.open("p", "b");
    epoch.current = 4;
    expect(mounts.isLive(a)).toBe(false);
    expect(mounts.isLive(b)).toBe(false);
    expect(mounts.holder("a")).toBeNull();
    const again = mounts.open("p", "a");
    expect(again.epoch).toBe(4);
    expect(mounts.isLive(again)).toBe(true);
  });

  it("a token opened for an older epoch than the live one is dead from the start", () => {
    const { mounts } = registry(5);
    const stale = mounts.open("p", "a", 4);
    expect(stale.epoch).toBe(4);
    expect(mounts.isLive(stale)).toBe(false);
    expect(mounts.holder("a")).toBeNull();
  });

  it("revokeAll kills every token", () => {
    const { mounts } = registry();
    const tokens = ["a", "b", "c"].map((id) => mounts.open("p", id));
    mounts.revokeAll();
    for (const t of tokens) expect(mounts.isLive(t)).toBe(false);
    for (const id of ["a", "b", "c"]) expect(mounts.holder(id)).toBeNull();
  });

  it("revoke is by identity: the retired token's late revoke leaves its replacement live", () => {
    const { mounts } = registry();
    const first = mounts.open("p", "a");
    const second = mounts.open("p", "a");
    mounts.revoke(first);
    expect(mounts.isLive(second)).toBe(true);
    expect(mounts.holder("a")).toBe(second);
  });

  it("revoking the replacement first never resurrects the older token", () => {
    const { mounts } = registry();
    const first = mounts.open("p", "a");
    const second = mounts.open("p", "a");
    mounts.revoke(second);
    expect(mounts.isLive(second)).toBe(false);
    expect(mounts.isLive(first)).toBe(false);
    expect(mounts.holder("a")).toBeNull();
    mounts.revoke(first);
    expect(mounts.holder("a")).toBeNull();
  });

  it("an equal copy of a live token is not live: identity, not value", () => {
    const { mounts } = registry();
    const t = mounts.open("p", "a");
    const copy: MountToken = { ...t };
    expect(mounts.isLive(copy)).toBe(false);
    mounts.revoke(copy);
    expect(mounts.isLive(t)).toBe(true);
  });

  it("other entries stay independently writable", () => {
    const { mounts } = registry();
    const a = mounts.open("p", "a");
    const b = mounts.open("p", "b");
    mounts.open("p", "a");
    mounts.revoke(a);
    expect(mounts.isLive(b)).toBe(true);
    expect(mounts.holder("b")).toBe(b);
  });
});

describe("claimSlot: the editor registration of an entry (SC-7 step 4)", () => {
  const ed = (name: string) => ({ name });
  type Ed = ReturnType<typeof ed>;

  it("without a token it is exactly today's: the slot takes whatever is given, null included", () => {
    const slots: Record<string, Ed | null> = {};
    const owners = new Map<string, MountToken>();
    expect(claimSlot(slots, owners, "a", ed("one"))).toBe(true);
    expect(slots.a).toEqual(ed("one"));
    expect(claimSlot(slots, owners, "a", null)).toBe(true);
    expect(slots.a).toBeNull();
  });

  it("a null whose token is not the stored registration changes nothing; the matching null clears the slot", () => {
    const { mounts } = registry();
    const slots: Record<string, Ed | null> = {};
    const owners = new Map<string, MountToken>();
    const t1 = mounts.open("p", "a");
    const one = ed("one");
    expect(claimSlot(slots, owners, "a", one, t1)).toBe(true);
    const t2 = mounts.open("p", "a");
    const two = ed("two");
    expect(claimSlot(slots, owners, "a", two, t2)).toBe(true);
    // mount 1's late cleanup: ignored
    expect(claimSlot(slots, owners, "a", null, t1)).toBe(false);
    expect(slots.a).toBe(two);
    // a copy of mount 2's token is not mount 2's registration
    expect(claimSlot(slots, owners, "a", null, { ...t2 })).toBe(false);
    expect(slots.a).toBe(two);
    // mount 2's own cleanup clears it, even after it was revoked
    mounts.revoke(t2);
    expect(claimSlot(slots, owners, "a", null, t2)).toBe(true);
    expect(slots.a).toBeNull();
  });

  it("an untokened registration replaces a tokened one, so a later tokened null cannot clear it", () => {
    const { mounts } = registry();
    const slots: Record<string, Ed | null> = {};
    const owners = new Map<string, MountToken>();
    const t = mounts.open("p", "a");
    claimSlot(slots, owners, "a", ed("mode"), t);
    const plain = ed("ordinary");
    claimSlot(slots, owners, "a", plain);
    expect(claimSlot(slots, owners, "a", null, t)).toBe(false);
    expect(slots.a).toBe(plain);
  });
});
