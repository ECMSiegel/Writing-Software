import type { Page } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";
import { openDoor } from "../door";

/** One name of 80 wide letters without a space, which has to wrap beside its button. */
const LONG = "W".repeat(80);
// What the other tab really sends when its browser is full: the app's own sentence (src/storeHomes/web/idb.ts).
const REASON =
  "Your writing in “Tides” could not be saved: This browser has no room left to save. " +
  "Free some space on this computer, then try again. Until then, export an open project's manuscript as Word or PDF, and copy its unsaved fragments, research notes and comments somewhere safe.";

/** The gate over two projects. The page itself plays the other tab: it holds the lock, and refuses or says nothing. */
async function gate(page: Page, refusal?: string) {
  await openDoor(page);
  await page.evaluate(async (titles) => {
    const { webHome, newProject } = window.door;
    for (const title of titles) await webHome.createProject(newProject(title), []);
  }, ["Tides", LONG]);
  await page.addInitScript((reason) => {
    void navigator.locks.request("folio.writer", () => new Promise(() => {}));
    const channel = new BroadcastChannel("folio.handoff");
    channel.onmessage = ({ data }) => {
      if (reason && data.type === "ask") channel.postMessage({ type: "refused", id: data.id, reason });
    };
  }, refusal ?? "");
  await page.goto("/");
  await page.locator(".choice-text").nth(1).waitFor();
}

const COLUMN = [".library .brand", "h1.panel-title", ".dialog-body", ".choice-text"];
const surfaces: LookSurface[] = [
  {
    name: "gate",
    open: (page) => gate(page),
    checks: [
      { kind: "edge", side: "left", of: "box", items: [...COLUMN, ".library .primary"] },
      { kind: "edge", side: "right", of: "box", items: [".choice-actions button"] },
      { kind: "rows", items: [".choice-row:has-text('Tides')"], height: "row" },
      { kind: "apart", items: [".library .brand", "h1.panel-title", ".dialog-body", ".choice-text", ".choice-actions", ".library .primary"] },
      { kind: "inside", items: ["h1.panel-title", ".dialog-body", ".choice-text", ".choice-actions button", ".library .primary"] },
    ],
  },
  {
    name: "gate-refused",
    async open(page) {
      await gate(page, REASON);
      await page.getByRole("button", { name: "Use it here" }).click();
      await page.getByRole("button", { name: "Try again" }).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [...COLUMN, ".library [role=status]", ".library .primary"] },
      { kind: "centre", items: [".library .primary", ".library .cluster .settings-text-action"] },
      { kind: "apart", items: [".choice-list", ".library [role=status]", ".library .primary", ".library .cluster .settings-text-action"] },
      { kind: "inside", items: [".library [role=status]", ".library .primary", ".library .cluster .settings-text-action"] },
    ],
  },
];

export default surfaces;
