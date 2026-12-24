import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AppContext } from "./context";
import { getAction } from "./registry";

// The link is never opened for real: the shell helper is stubbed.
const { openExternal } = vi.hoisted(() => ({ openExternal: vi.fn<(url: string) => Promise<void>>() }));
vi.mock("../native/shell", () => ({ openExternal }));

const URL_OF_GUIDE = "https://github.com/ECMSiegel/Writing-Software/blob/main/docs/user-guide.md";
const SENTENCE = "The User guide needs the internet and could not be opened.";

describe("help.userGuide", () => {
  const action = getAction("help.userGuide")!;

  beforeEach(() => {
    openExternal.mockReset();
    openExternal.mockResolvedValue(undefined);
  });

  it("is in the Help group, is named User guide, has no key and is always enabled", () => {
    expect(action).toBeDefined();
    expect(action.label).toBe("User guide");
    expect(action.group).toBe("Help");
    expect(action.defaultChord).toBeUndefined();
    expect(action.enabled).toBeUndefined();
  });

  it("finds the palette by its everyday words", () => {
    expect(action.words).toEqual(expect.arrayContaining(["help", "manual"]));
  });

  it("sends the user guide address to the browser", async () => {
    const notify = vi.fn();
    await action.run({ notify } as unknown as AppContext);
    expect(openExternal).toHaveBeenCalledWith(URL_OF_GUIDE);
    expect(notify).not.toHaveBeenCalled();
  });

  it("says why, when the link could not be opened", async () => {
    openExternal.mockRejectedValueOnce(new Error("offline"));
    const notify = vi.fn();
    await action.run({ notify } as unknown as AppContext);
    expect(notify).toHaveBeenCalledWith(SENTENCE);
  });
});
