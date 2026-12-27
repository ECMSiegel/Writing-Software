import { describe, expect, it, vi } from "vitest";
import { makeLink, onOpenLink, parseLink } from "./links";

const native = vi.hoisted(() => ({
  listen: vi.fn<(event: string, drain: () => void) => Promise<() => void>>(),
  invoke: vi.fn<(command: string) => Promise<string[]>>(),
}));

vi.mock("../storage", () => ({ desktop: true }));
vi.mock("@tauri-apps/api/event", () => ({ listen: native.listen }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: native.invoke }));

const PROJECT = "3f2b8c1e-9a4d-4e6f-8b7a-1c2d3e4f5a6b";
const SECTION = "a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d";

it("recovers a startup URL and drains subsequent native events", async () => {
  const stop = vi.fn();
  const startup = makeLink(PROJECT);
  const later = makeLink(PROJECT, SECTION);
  native.listen.mockResolvedValueOnce(stop);
  native.invoke.mockResolvedValueOnce([startup]).mockResolvedValueOnce([later]);
  const handler = vi.fn();

  const unlisten = await onOpenLink(handler);
  expect(native.listen).toHaveBeenCalledWith(
    "folio:open-link",
    expect.any(Function),
  );
  expect(native.invoke).toHaveBeenCalledWith("take_open_links");
  await vi.waitFor(() => expect(handler).toHaveBeenNthCalledWith(1, [startup]));
  native.listen.mock.calls[0][1]();
  await vi.waitFor(() => expect(handler).toHaveBeenNthCalledWith(2, [later]));
  unlisten();
  expect(stop).toHaveBeenCalledOnce();
});

describe("parseLink", () => {
  it("parses links to a project and section", () => {
    expect(
      parseLink(`personalword://open?project=${PROJECT}&section=${SECTION}`),
    ).toEqual({
      projectId: PROJECT,
      sectionId: SECTION,
    });
  });

  it("parses project-only links", () => {
    expect(parseLink(`personalword://open?project=${PROJECT}`)).toEqual({
      projectId: PROJECT,
      sectionId: null,
    });
  });

  it.each([
    `https://example.com/?project=${PROJECT}`,
    `personalword://other?project=${PROJECT}`,
    "personalword://open",
    "personalword://open?section=s",
    "personalword://open?project=",
    `personalword://open?project=${PROJECT}&project=${PROJECT}`,
    `personalword://open?project=${PROJECT}&section=${SECTION}&section=${SECTION}`,
    `personalword://open?project=${PROJECT}&unexpected=x`,
    "not a URL",
    "personalword://open?project=../x",
    "personalword://open?project=not-a-uuid",
    `personalword://open?project=${PROJECT}&section=abc`,
  ])("rejects invalid link %s", (value) => {
    expect(parseLink(value)).toBeNull();
  });
});

describe("makeLink", () => {
  it("creates project and section links that parse back to the same IDs", () => {
    expect(parseLink(makeLink(PROJECT, SECTION))).toEqual({
      projectId: PROJECT,
      sectionId: SECTION,
    });
    expect(parseLink(makeLink(PROJECT))).toEqual({
      projectId: PROJECT,
      sectionId: null,
    });
  });

  it("rejects empty IDs", () => {
    expect(() => makeLink(" ")).toThrow(/non-empty IDs/);
    expect(() => makeLink(PROJECT, " ")).toThrow(/non-empty IDs/);
  });
});
