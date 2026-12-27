import { beforeEach, describe, expect, it, vi } from "vitest";
import { current, finishNotice, leftRecentlyDeleted, postNotice } from "../components/noticeQueue";
import { restoreProject } from "../native/trash";
import { trashUndo } from "./trashUndo";

vi.mock("../native/trash", () => ({ restoreProject: vi.fn(async () => {}) }));

const restore = vi.mocked(restoreProject);
const said: string[] = [];
const undoOf = (...ids: string[]) =>
  trashUndo(ids, async () => {}, (text) => void said.push(text));
const restored = () => restore.mock.calls.map(([id]) => id);

beforeEach(() => {
  restore.mockReset();
  restore.mockResolvedValue(undefined);
  said.length = 0;
  for (let n; (n = current()); ) finishNotice(n.id);
});

describe("the Undo of a move to Recently deleted", () => {
  it("loses a project that was restored or erased, and goes with the last", async () => {
    postNotice({ text: "Saved." });
    postNotice({ text: "Moved 2 projects", action: undoOf("a", "b") });
    const plain = current()!;
    leftRecentlyDeleted("a");
    finishNotice(plain.id);
    const notice = current()!;
    expect(notice.action?.restores).toEqual(["b"]);
    await notice.action!.run();
    expect(restored()).toEqual(["b"]);
    leftRecentlyDeleted("b");
    expect(current()).toBeNull();
  });

  it("keeps a notice that names no project, and one that names others", () => {
    postNotice({ text: "Deleted section.", action: { label: "Undo", run: () => {} } });
    leftRecentlyDeleted("a");
    expect(current()?.text).toBe("Deleted section.");
    finishNotice(current()!.id);
    postNotice({ text: "Moved", action: undoOf("b") });
    leftRecentlyDeleted("a");
    expect(current()?.text).toBe("Moved");
  });

  it("says why when a project cannot come back, and still restores the rest", async () => {
    restore.mockRejectedValueOnce(new Error("This project is not stored in this browser."));
    await undoOf("a", "b").run();
    expect(restored()).toEqual(["a", "b"]);
    expect(said).toEqual(["Could not restore 1 project. This project is not stored in this browser."]);
  });

  it("puts the Mac's bare words in a sentence, without the path", async () => {
    restore.mockRejectedValue("No such file or directory (os error 2): /Users/someone/x");
    await undoOf("a", "b").run();
    expect(said).toEqual(["Could not restore 2 projects. The reason: No such file or directory (os error 2)."]);
  });
});
