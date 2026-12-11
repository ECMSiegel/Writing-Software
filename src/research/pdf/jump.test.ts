import { describe, expect, it, vi } from "vitest";
import { requestPdfJump, subscribePdfJump, takePdfJump } from "./jump";

describe("PDF jump store", () => {
  it("hands a request over once and then nothing", () => {
    requestPdfJump({ holderId: "a", page: 4 });
    expect(takePdfJump("a")).toEqual({ holderId: "a", page: 4 });
    expect(takePdfJump("a")).toBeNull();
  });

  it("keeps requests for different holders apart and the newest one for a holder", () => {
    requestPdfJump({ holderId: "b", page: 1 });
    requestPdfJump({ holderId: "c", page: 2 });
    requestPdfJump({ holderId: "b", page: 7 });
    expect(takePdfJump("c")?.page).toBe(2);
    expect(takePdfJump("b")?.page).toBe(7);
    expect(takePdfJump("nobody")).toBeNull();
  });

  it("tells a subscriber about requests for its holder only, until it unsubscribes", () => {
    const listener = vi.fn();
    const stop = subscribePdfJump("d", listener);
    requestPdfJump({ holderId: "other", page: 0 });
    expect(listener).not.toHaveBeenCalled();
    requestPdfJump({ holderId: "d", page: 3, mark: { variant: "joined", start: 1, end: 5 } });
    expect(listener).toHaveBeenCalledTimes(1);
    stop();
    requestPdfJump({ holderId: "d", page: 4 });
    expect(listener).toHaveBeenCalledTimes(1);
    takePdfJump("d");
    takePdfJump("other");
  });
});
