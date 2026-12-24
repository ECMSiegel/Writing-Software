import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearNotice, current, dropUndo, finishNotice, postNotice, stay, subscribe } from "./noticeQueue";

const run = () => {};
const undo = (text: string, scope = "p", stepId = 1) => ({ text, action: { label: "Undo", run }, undoFor: { scope, stepId } });
/** Finishes the one on screen until none is left, and says what was shown. */
function seen(): string[] {
  const texts: string[] = [];
  for (let n; (n = current()); finishNotice(n.id)) texts.push(n.text);
  return texts;
}

beforeEach(() => void seen());

describe("the notice queue", () => {
  it("shows a notice at once when nothing is on screen", () => {
    postNotice({ text: "a" });
    expect(current()?.text).toBe("a");
  });

  it("makes a second plain notice wait until the first is finished", () => {
    postNotice({ text: "a" });
    const first = current()!;
    postNotice({ text: "b" });
    expect(current()).toBe(first);
    finishNotice(first.id);
    expect(seen()).toEqual(["b"]);
  });

  it("finishes only the notice asked for, and clearNotice the one on screen", () => {
    postNotice({ text: "a" });
    const { id } = current()!;
    finishNotice(id);
    postNotice({ text: "b" });
    finishNotice(id);
    postNotice({ text: "c" });
    expect(current()?.text).toBe("b");
    clearNotice();
    expect(seen()).toEqual(["c"]);
  });

  it("drops an equal text with no action, on screen or waiting", () => {
    for (const text of ["a", "a", "b", "b"]) postNotice({ text });
    expect(seen()).toEqual(["a", "b"]);
    postNotice({ text: "a" });
    postNotice({ text: "a", action: { label: "Show in Finder", run } });
    expect(seen()).toEqual(["a", "a"]);
  });

  it("lets a newer undo notice take the older one's place", () => {
    postNotice(undo("a", "p", 1));
    postNotice({ text: "plain" });
    postNotice(undo("b", "p", 2));
    expect(current()?.text).toBe("b");
    expect(seen()).toEqual(["b", "plain"]);
    postNotice({ text: "plain" });
    postNotice(undo("waiting", "p", 3));
    postNotice({ text: "later" });
    postNotice(undo("newest", "p", 4));
    expect(seen()).toEqual(["plain", "newest", "later"]);
  });

  it("puts the answer to a key press first: what it stood before comes back after it, an older answer does not", () => {
    postNotice(undo("offer"));
    postNotice({ text: "plain" });
    postNotice({ text: "refused", first: true });
    expect(current()?.text).toBe("refused");
    postNotice({ text: "refused again", first: true });
    expect(seen()).toEqual(["refused again", "offer", "plain"]);
  });

  it("gives a notice its whole time, and a plain one only the time to read it while another waits", () => {
    postNotice({ text: "PDF exported." });
    expect(stay()).toBe(6_000);
    postNotice(undo("offer"));
    expect(stay()).toBe(1_780);
    clearNotice();
    postNotice({ text: "A warning of a hundred letters or more has all of its six seconds, whatever waits behind it: it is long." });
    expect(stay()).toBe(10_000);
    clearNotice();
    postNotice({ text: "next" });
    expect(stay()).toBe(6_000);
    clearNotice();
    clearNotice();
    postNotice({ text: "a", lingerMs: 3_000 });
    postNotice({ text: "b" });
    expect(stay()).toBe(3_000);
  });

  it("makes an undo notice wait behind a plain one", () => {
    postNotice({ text: "plain" });
    postNotice(undo("a"));
    expect(seen()).toEqual(["plain", "a"]);
  });

  it("drops the undo notices that no longer hold, on screen and waiting, and the next shows", () => {
    postNotice(undo("on screen", "p", 1));
    postNotice({ text: "plain" });
    dropUndo((u) => u.stepId !== 1);
    expect(current()?.text).toBe("plain");
    postNotice(undo("waiting", "p", 2));
    dropUndo((u) => u.stepId !== 2);
    expect(seen()).toEqual(["plain"]);
  });

  it("leaves a notice with no step alone, whatever it offers", () => {
    postNotice({ text: "Moved to Recently deleted.", action: { label: "Undo", run } });
    dropUndo(() => false);
    expect(seen()).toEqual(["Moved to Recently deleted."]);
  });

  it("drops only the library's when the Projects page is left", () => {
    postNotice(undo("library", "library"));
    dropUndo((u) => u.scope !== "library");
    expect(current()).toBeNull();
    postNotice(undo("project", "p"));
    dropUndo((u) => u.scope !== "library");
    expect(seen()).toEqual(["project"]);
  });

  it("tells its listeners of each change and of nothing else", () => {
    const listener = vi.fn();
    const off = subscribe(listener);
    postNotice({ text: "a" });
    postNotice({ text: "a" });
    dropUndo(() => false);
    finishNotice(current()!.id);
    clearNotice();
    off();
    postNotice({ text: "b" });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
