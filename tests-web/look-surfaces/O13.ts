import type { LookSurface } from "../../tests/look-surfaces/types";

const surfaces: LookSurface[] = [
  {
    name: "update-notice",
    async open(page) {
      // A browser that already holds a new version when the page is loaded.
      await page.addInitScript(() => {
        ServiceWorkerContainer.prototype.register = async () =>
          Object.assign(new EventTarget(), { waiting: {}, installing: null }) as unknown as ServiceWorkerRegistration;
      });
      await page.goto("/");
      await page.locator(".notice", { hasText: "A new version is ready." }).waitFor();
    },
    checks: [
      { kind: "centre", items: [".notice > span", ".notice button:has-text('Update now')", ".notice button[aria-label='Dismiss notification']"] },
      { kind: "apart", items: [".notice > span", ".notice button"] },
      { kind: "inside", items: [".notice", ".notice > span", ".notice button"] },
    ],
  },
];

export default surfaces;
