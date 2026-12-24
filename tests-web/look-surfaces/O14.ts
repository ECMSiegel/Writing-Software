import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";
import { openDoor } from "../door";

const VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
const LONG = "W".repeat(80);
const DIALOG = "[role=dialog]:has(> h2:has-text('Save a copy'))";

async function seed(page: Page, titles: string[]) {
  await openDoor(page);
  await page.evaluate(async ({ v, titles }) => {
    localStorage.setItem("personal-word.lastSeenVersion", v);
    const { webHome, newProject } = window.door;
    for (const title of titles) await webHome.createProject(newProject(title), []);
  }, { v: VERSION, titles });
}

const surfaces: LookSurface[] = [
  {
    name: "warnings-private",
    async open(page) {
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "userAgent", {
          configurable: true,
          get: () => "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15",
        });
        Object.defineProperty(navigator, "storage", {
          configurable: true,
          value: {
            estimate: async () => ({ usage: 1, quota: 1048576000 }),
            persisted: async () => false,
            persist: async () => false,
            getDirectory: async () => {
              throw new DOMException("As Safari does in a private window", "UnknownError");
            },
          },
        });
      });
      await page.goto("/");
      await page.getByRole("heading", { name: "This is a private window" }).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [".library .brand", "h1.panel-title", ".dialog-body", ".library .primary"] },
      { kind: "apart", items: [".library .brand", "h1.panel-title", ".dialog-body", ".library .primary"] },
      { kind: "inside", items: ["h1.panel-title", ".dialog-body", ".library .primary"] },
    ],
  },
  {
    name: "warnings-blocked",
    async open(page) {
      // Throw on locks so lookTests' Color-mode check can still write its palette choice to localStorage.
      await page.addInitScript(() => {
        Object.defineProperty(navigator, "locks", {
          configurable: true,
          value: {
            request() {
              throw new DOMException("Site data blocked", "SecurityError");
            },
          },
        });
      });
      await page.goto("/");
      await page.getByRole("heading", { name: "Writing Software cannot use this browser's storage" }).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [".library .brand", "h1.panel-title", ".dialog-body", ".library .primary"] },
      { kind: "apart", items: [".library .brand", "h1.panel-title", ".dialog-body", ".library .primary"] },
      { kind: "inside", items: ["h1.panel-title", ".dialog-body", ".library .primary"] },
    ],
  },
  {
    name: "warnings-copy-dialog",
    async open(page) {
      await seed(page, ["Tides", LONG]);
      await page.goto("/");
      await page.locator(".notice").getByRole("button", { name: "Save a copy" }).click();
      await page.locator(`${DIALOG} .choice-row`).nth(1).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [`${DIALOG} > h2`, `${DIALOG} .choice-text`] },
      { kind: "edge", side: "right", of: "box", items: [`${DIALOG} .choice-actions button`] },
      { kind: "apart", items: [`${DIALOG} .choice-text`, `${DIALOG} .choice-actions`] },
      { kind: "inside", items: [`${DIALOG} > h2`, `${DIALOG} .choice-text`, `${DIALOG} .choice-actions button`] },
    ],
  },
  {
    name: "warnings-notice",
    async open(page) {
      await seed(page, [LONG]);
      await page.goto("/");
      await page.locator(".notice", { hasText: "This browser holds the only copy" }).waitFor();
    },
    checks: [
      { kind: "centre", items: [".notice > span", ".notice button:has-text('Save a copy')", ".notice button[aria-label='Dismiss notification']"] },
      { kind: "apart", items: [".notice > span", ".notice button"] },
      { kind: "inside", items: [".notice", ".notice > span", ".notice button"] },
    ],
  },
  {
    name: "warnings-footer",
    async open(page) {
      await page.goto("/");
      await page.locator(".storage-note").waitFor();
    },
    checks: [
      { kind: "apart", items: [".storage-note > span", ".storage-note > em"] },
      { kind: "inside", items: [".storage-note > span", ".storage-note > em"] },
    ],
  },
];

export default surfaces;
