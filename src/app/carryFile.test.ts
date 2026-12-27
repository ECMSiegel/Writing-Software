import { beforeEach, describe, expect, it, vi } from "vitest";
import { saveCompleteCopy } from "../carry/saveCopy";
import { newProject } from "../model";
import type { SaveResult } from "../native/saveFile";
import { readProjectArchive } from "../projectArchive";
import { makeCarryFile } from "./carryFile";
import { storage } from "../storage";
import { saveEverything } from "./saveGate";

vi.mock("./saveGate", () => ({ saveEverything: vi.fn() }));
vi.mock("../projectArchive", () => ({ readProjectArchive: vi.fn() }));
vi.mock("../carry/saveCopy", async (real) => ({ ...(await real<object>()), saveCompleteCopy: vi.fn() }));

const project = newProject("Book");
const setNotice = vi.fn();
const exportProject = () =>
  makeCarryFile({ queue: {} as never, current: { current: project }, project, setNotice, enter: vi.fn() })
    .exportCompleteProject();
const answers = (result: SaveResult, missing: string[] = []) =>
  vi.mocked(saveCompleteCopy).mockResolvedValue({ result, missing });

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(saveEverything).mockResolvedValue({ saved: true, revisions: {} });
  answers({ outcome: "handed" });
});

describe("exporting the complete project", () => {
  const unsaved = "Your latest changes are not saved yet, so the file would miss them: ";

  it("makes no file when the latest writing is not saved, and says why", async () => {
    vi.mocked(saveEverything).mockResolvedValue({ saved: false, message: "“Book” has changes that are not saved yet.", unsaved: [project.id] });
    await exportProject();
    expect(saveCompleteCopy).not.toHaveBeenCalled();
    expect(setNotice.mock.calls).toEqual([[unsaved + "“Book” has changes that are not saved yet."]]);
  });

  it("says to open the tab when it is another project that is not saved", async () => {
    vi.mocked(saveEverything).mockResolvedValue({ saved: false, message: "“Other” has changes that are not saved yet.", unsaved: ["other"] });
    await exportProject();
    expect(setNotice.mock.calls).toEqual(
      [[unsaved + "“Other” has changes that are not saved yet. Open that project's tab, then try again."]]);
  });

  it("copies only after everything is saved", async () => {
    let saved = () => {};
    vi.mocked(saveEverything).mockReturnValue(
      new Promise((resolve) => void (saved = () => resolve({ saved: true, revisions: {} }))));
    const running = exportProject();
    await Promise.resolve();
    expect(saveCompleteCopy).not.toHaveBeenCalled();
    saved();
    await running;
    expect(saveCompleteCopy).toHaveBeenCalledWith({ id: project.id, title: "Book", record: true });
  });

  it.each<[SaveResult, string]>([
    [{ outcome: "saved", path: "/x/Book.pwproject" }, "Saved to /x/Book.pwproject."],
    [{ outcome: "handed" }, "A copy was handed to your browser."],
    [{ outcome: "failed", message: "no room" }, "A copy could not be made: no room"],
  ])("says what happened: %o", async (result, said) => {
    answers(result);
    await exportProject();
    expect(setNotice.mock.calls).toEqual([[said]]);
  });

  it("says nothing when the writer cancels", async () => {
    answers({ outcome: "cancelled" }, ["paper.pdf"]);
    await exportProject();
    expect(setNotice).not.toHaveBeenCalled();
  });

  it.each<[unknown, string]>([[new Error("the store is busy"), "the store is busy"], ["database is locked", "database is locked"]])(
    "says why when the copy cannot be made (%s)", async (thrown, said) => {
      vi.mocked(saveCompleteCopy).mockRejectedValue(thrown);
      await exportProject();
      expect(setNotice.mock.calls).toEqual([["A copy could not be made: " + said]]);
    });

  it("names what the project itself lacked", async () => {
    answers({ outcome: "handed" }, ["paper.pdf", "A page"]);
    await exportProject();
    expect(setNotice.mock.calls)
      .toEqual([["A copy was handed to your browser. The project itself lacked: paper.pdf, A page."]]);
  });
});

it("F6: a recovered project does not open over one that was typed in meanwhile and cannot be saved", async () => {
  vi.mocked(readProjectArchive).mockResolvedValue({ project: newProject("Old"), assets: [] } as never);
  vi.spyOn(storage, "createProjectWithAssets").mockResolvedValue();
  const safeToLeave = vi.fn(async () => Promise.reject(new Error("The disk is full.")));
  const [queue, enter] = [{ flush: vi.fn(), open: vi.fn(), safeToLeave }, vi.fn()];
  const { importProject } = makeCarryFile({ queue: queue as never, current: { current: project }, project: null, setNotice, enter });
  await expect(importProject(new File(["{}"], "project.json"))).rejects.toThrow("The disk is full.");
  expect(safeToLeave).toHaveBeenCalledWith(project.id);
  expect(enter).not.toHaveBeenCalled();
});
