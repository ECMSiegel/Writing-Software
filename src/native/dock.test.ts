import { beforeEach, describe, expect, it } from "vitest";
import { setDesktopForTesting } from "../storage";
import { previewDockRecent, setDockRecent } from "./dock";

beforeEach(() => setDesktopForTesting(false));

describe("Dock recent list in the browser preview", () => {
  it("keeps the last list sent, as a copy", async () => {
    const list = [{ id: "a", title: "One" }];
    await setDockRecent(list);
    list[0].title = "Changed";
    expect(previewDockRecent.list).toEqual([{ id: "a", title: "One" }]);
    await setDockRecent([]);
    expect(previewDockRecent.list).toEqual([]);
  });
});
