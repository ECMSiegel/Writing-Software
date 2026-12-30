import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { setDesktopForTesting } from "../storage";
import { addUserFont, userFontBytes } from "../fonts/store";
import { openInPreview, printPdf } from "./shell";

vi.mock("@tauri-apps/api/core", () => ({ isTauri: () => "__TAURI_INTERNALS__" in ((globalThis as { window?: object }).window ?? {}), invoke: vi.fn() }));
vi.mock("../fonts/fontInfo", () => ({ readFontInfo: async () => ({ family: "Écriture 書", style: "bold" }) }));

const MB = 1024 * 1024;
const noise = (size: number) => {
  const bytes = new Uint8Array(size);
  for (let i = 0, a = 7; i < size; i++) bytes[i] = (a = (a * 1103515245 + 12345) & 0x7fffffff) >> 16;
  return bytes;
};
/** The last call as the Mac side gets it: its bytes, and its headers as the text they stand for. */
const sent = () => {
  const [command, body, options] = vi.mocked(invoke).mock.lastCall!;
  const headers = Object.entries((options as { headers: Record<string, string> }).headers);
  for (const [, value] of headers) expect(value).toMatch(/^[A-Za-z0-9+/=]*$/);
  return { command, body, texts: Object.fromEntries(headers.map(([key, value]) => [key, Buffer.from(value, "base64").toString("utf8")])) };
};

beforeEach(() => setDesktopForTesting(true));
afterEach(() => {
  setDesktopForTesting(false);
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

it.each([["print_pdf", printPdf], ["open_in_preview", openInPreview]] as const)("%s gets the very bytes, never a list of numbers", async (command, send) => {
  for (const size of [0, 1, 5 * MB, 25 * MB]) {
    const bytes = noise(size);
    await send(bytes, "Tides.pdf");
    expect(sent().command).toBe(command);
    expect(sent().body).toBe(bytes); // the same array: nothing was made of it on the way
  }
});

it("a name with any letters in it arrives as it was", async () => {
  vi.mocked(invoke).mockResolvedValue("cancelled");
  const names = ["My Essay.pdf", " lead and trail .pdf", `"Quoted" 'title'.pdf`, "Ünïcode 書道 العربية.pdf", "🌊👩‍👩‍👧 tides.pdf", "a/b\\c.pdf", "../up.pdf", "line\r\nbreak\0.pdf", "", `${"long ".repeat(20_000)}.pdf`];
  for (const name of names) {
    expect(await printPdf(Uint8Array.of(1), name)).toBe("cancelled");
    expect(sent().texts).toEqual({ name });
    await openInPreview(Uint8Array.of(1), name);
    expect(sent().texts).toEqual({ name });
  }
});

it("a refusal keeps its own sentence", async () => {
  vi.mocked(invoke).mockRejectedValue("Only PDF files can be printed.");
  await expect(printPdf(Uint8Array.of(1), "a.pdf")).rejects.toBe("Only PDF files can be printed.");
});

it("an added font goes over and comes back as bytes too", async () => {
  vi.stubGlobal("window", { __TAURI_INTERNALS__: {} });
  const bytes = noise(MB);
  vi.mocked(invoke).mockResolvedValue([]);
  await addUserFont(new File([bytes], "É 書 'bold'.ttf"));
  expect(sent()).toEqual({ command: "font_add", body: bytes, texts: { fileName: "É 書 'bold'.ttf", family: "Écriture 書", style: "bold" } });
  vi.mocked(invoke).mockResolvedValue(bytes.buffer);
  expect(await userFontBytes("x")).toEqual(bytes);
});
