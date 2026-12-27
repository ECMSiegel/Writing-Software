import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { save } from "@tauri-apps/plugin-dialog";
import { setDesktopForTesting } from "../storage";
import { saveFile } from "./saveFile";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => false, invoke: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ save: vi.fn() }));

const file = { name: "draft.txt", data: "draft", type: "text/plain" };
const path = "/example/draft.txt";

beforeEach(() => {
  setDesktopForTesting(true);
  vi.mocked(save).mockResolvedValue(path);
});
afterEach(() => {
  setDesktopForTesting(false);
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("cancels without writing if the dialog returns no path", async () => {
  vi.mocked(save).mockResolvedValue(null);
  expect(await saveFile(file)).toEqual({ outcome: "cancelled" });
  expect(invoke).not.toHaveBeenCalled();
});

it("passes filters and waits for the native text write before reporting saved", async () => {
  const filters = [{ name: "Text", extensions: ["txt"] }];
  let finish!: () => void;
  const write = new Promise<void>((resolve) => { finish = resolve; });
  vi.mocked(invoke).mockReturnValue(write);
  const settled = vi.fn();
  const result = saveFile({ ...file, filters });
  void result.then(settled);
  await vi.waitFor(() => expect(invoke).toHaveBeenCalledWith("export_file", { path, data: file.data }));
  expect(save).toHaveBeenCalledWith({ defaultPath: file.name, filters });
  expect(settled).not.toHaveBeenCalled();
  finish();
  expect(await result).toEqual({ outcome: "saved", path });
});

it("sends bytes as they are, with the path beside them", async () => {
  const data = Uint8Array.of(0, 255);
  expect(await saveFile({ ...file, data })).toEqual({ outcome: "saved", path });
  const headers = { path: Buffer.from(path).toString("base64") };
  expect(invoke).toHaveBeenCalledWith("export_bytes", data, { headers });
});

it("suggests the whole of a name that holds a slash, which the Mac's window would take for a folder", async () => {
  await saveFile({ ...file, name: "Notes and/or drafts.pwproject" });
  expect(save).toHaveBeenCalledWith({ defaultPath: "Notes and_or drafts.pwproject", filters: undefined });
});

it("reports native write errors", async () => {
  vi.mocked(invoke).mockRejectedValue(new Error("Disk full"));
  expect(await saveFile(file)).toEqual({ outcome: "failed", message: "Disk full" });
});

it("reports a rejected dialog without writing", async () => {
  vi.mocked(save).mockRejectedValue("No dialog");
  expect(await saveFile(file)).toEqual({ outcome: "failed", message: "No dialog" });
  expect(invoke).not.toHaveBeenCalled();
});

it("only reports a handoff after clicking the named browser link", async () => {
  setDesktopForTesting(false);
  vi.useFakeTimers();
  const link = { download: "", href: "", click: vi.fn() };
  vi.stubGlobal("document", { createElement: () => link });
  expect(await saveFile(file)).toEqual({ outcome: "handed" });
  expect(link.download).toBe(file.name);
  expect(link.href).toMatch(/^blob:/);
  expect(link.click).toHaveBeenCalledOnce();
  expect(save).not.toHaveBeenCalled();
  expect(invoke).not.toHaveBeenCalled();
  vi.runAllTimers();
});
