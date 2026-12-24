import { expectTypeOf, it } from "vitest";
import type { useProjectMutation } from "./useProjectMutation";

// Checked by tsc, not by the run.
it("mutate returns the step's id, or null", () => {
  expectTypeOf<ReturnType<ReturnType<typeof useProjectMutation>["mutate"]>>().toEqualTypeOf<number | null>();
});
