import { expect } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";

const surfaces: LookSurface[] = [
  {
    name: "too-old",
    async open(page) {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "locks", { value: undefined, configurable: true });
      });
      await page.goto("/");
      await expect(page.locator("#root")).toContainText(
        "This browser is too old for Writing Software. Use the latest Chrome, Edge or Safari.",
      );
    },
    checks: [{ kind: "inside", items: ["#root"] }],
  },
];

export default surfaces;
