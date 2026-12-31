import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import type { LookSurface } from "../../tests/look-surfaces/types";
import { openDoor } from "../door";
import { fakeDrive, tokenFor } from "../fakeDrive";

// Google Drive in the browser version, each state: a stand-in for the login service and for Drive.

const VERSION = (JSON.parse(readFileSync("package.json", "utf8")) as { version: string }).version;
const EMAIL = "writer@example.com";
const LONG = "A project with a long name that has to be cut off somewhere in its row, whatever the width";

/** `chooser`: the login service says a folder can be chosen. */
export async function google(page: Page, { signedOut = false, chooser = true } = {}) {
  const drive = fakeDrive();
  // No service worker: its requests would pass the stand-ins by.
  await page.addInitScript(() => void (navigator.serviceWorker.register = () => new Promise(() => {})));
  await page.context().route("**/auth/**", (route) => signedOut
    ? route.fulfill({ status: 401, json: { error: "signed-out" } })
    : route.fulfill({ json: { accessToken: tokenFor(EMAIL), expiresAt: Date.now() + 3_600_000, email: EMAIL, folder: chooser } }));
  await page.context().route("https://www.googleapis.com/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "location" };
    if (request.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: { ...cors, "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH" },
      });
    const answer = drive.handle({ method: request.method(), url: request.url(), headers: request.headers(), body: request.postDataBuffer() });
    await route.fulfill({
      status: answer.status,
      headers: { ...answer.headers, ...cors },
      body: typeof answer.body === "string" ? answer.body : Buffer.from(answer.body),
    }).catch(() => {});
  });
  return drive;
}

/** Projects kept here, and signed in where `account` says so. */
export async function seed(page: Page, titles: string[], account: boolean) {
  await openDoor(page);
  await page.evaluate(async ({ v, titles, email }) => {
    localStorage.setItem("personal-word.lastSeenVersion", v);
    localStorage.setItem("folio.web.welcomed", "");
    const { webHome, newProject } = window.door;
    for (const title of titles) await webHome.createProject(newProject(title), []);
    if (email) localStorage.setItem("folio.drive.account", email);
  }, { v: VERSION, titles, email: account ? EMAIL : "" });
}

export const app = async (page: Page) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).waitFor();
};

/** Signed in, `here` in this browser and in Drive, `there` in Drive only. */
export async function signedIn(page: Page, here: string[], there: string[] = [], { chooser = true } = {}) {
  const drive = await google(page, { chooser });
  await seed(page, [...there, ...here], true);
  await app(page);
  await expect.poll(() => drive.projects(EMAIL).length, { timeout: 30_000 }).toBe(here.length + there.length);
  await expect(page.locator(".storage-note")).toContainText("Kept in this browser and in your Google Drive.");
  if (there.length) {
    await openDoor(page);
    await page.evaluate(async (gone) => {
      localStorage.setItem("folio.web.welcomed", "");
      for (const { id, title } of (await window.door.webHome.list()).projects)
        if (gone.includes(title)) await window.door.webHome.delete(id);
    }, there);
    await app(page);
    await page.getByRole("region", { name: "In Google Drive" }).waitFor();
  }
  return drive;
}

export async function settings(page: Page, tab: "General" | "Storage" = "General") {
  await page.getByRole("button", { name: "Settings", exact: true }).first().click();
  await page.getByRole("tab", { name: tab }).click();
}

const DRIVE_ROW = "[data-setting='general.drive']";
const LINK = ".library-toolbar .settings-text-action";
const settingsChecks = (items: string[]): LookSurface["checks"] => [
  { kind: "edge", side: "left", of: "box", items },
  { kind: "apart", items },
  { kind: "inside", items: [...items, `${DRIVE_ROW} .settings-label`] },
];
const GROUP = "[aria-label='In Google Drive']";

/** The question before a deleted project is gone; `behind`: Drive's copy lacks the latest changes. */
function deleting(name: string, behind: boolean): LookSurface {
  return {
    name,
    async open(page) {
      await signedIn(page, ["Tides", "Shore"]);
      await page.locator(".outline-row", { hasText: "Tides" }).click({ button: "right" });
      await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
      await page.getByRole("button", { name: "Recently deleted (1)" }).click();
      if (behind)
        await page.evaluate(() => {
          for (const key of Object.keys(localStorage).filter((k) => k.startsWith("folio.drive.mark."))) {
            const marks = JSON.parse(localStorage.getItem(key)!) as Record<string, { revision: number }>;
            for (const mark of Object.values(marks)) mark.revision -= 1;
            localStorage.setItem(key, JSON.stringify(marks));
          }
        });
      await page.getByRole("button", { name: "Delete now" }).click();
      await page.getByText("Its copy in Google Drive stays.").waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: ["[role=dialog] [role=listitem] .trash-name", "[role=dialog] [role=listitem] .quiet-note"] },
      { kind: "apart", items: ["[role=dialog] [role=listitem] .trash-name", "[role=dialog] [role=listitem] .quiet-note"] },
      { kind: "inside", items: ["[role=dialog] [role=listitem] .quiet-note"] },
    ],
  };
}

const surfaces: LookSurface[] = [
  {
    name: "show-link-off",
    async open(page) {
      await google(page, { signedOut: true });
      await seed(page, ["Tides"], false);
      await app(page);
      await page.locator(LINK).waitFor();
    },
    checks: [
      { kind: "centre", items: [".library-toolbar .primary", LINK, ".library-toolbar .library-settings"] },
      { kind: "apart", items: [".library-toolbar .primary", LINK, ".library-toolbar .library-display", ".storage-note > span"] },
      { kind: "inside", items: [".library-toolbar", LINK, ".storage-note > span", ".storage-note > em"] },
    ],
  },
  {
    name: "show-settings-off",
    async open(page) {
      await google(page, { signedOut: true });
      await seed(page, ["Tides"], false);
      await app(page);
      await settings(page);
      await page.locator(`${DRIVE_ROW} button`).scrollIntoViewIfNeeded();
    },
    checks: settingsChecks([`${DRIVE_ROW} .quiet-note`, `${DRIVE_ROW} .settings-text-action`]),
  },
  {
    name: "show-settings-on",
    async open(page) {
      await signedIn(page, ["Tides"]);
      await settings(page);
      await page.getByText("All projects are in Google Drive").scrollIntoViewIfNeeded();
    },
    checks: settingsChecks([`${DRIVE_ROW} .quiet-note`, `${DRIVE_ROW} .settings-text-action`]),
  },
  {
    name: "show-sign-out",
    async open(page) {
      const drive = await signedIn(page, ["Tides"]);
      drive.full.add(EMAIL);
      await openDoor(page);
      await page.evaluate(async () => {
        localStorage.setItem("folio.web.welcomed", "");
        await window.door.webHome.createProject(window.door.newProject("Shore"), []);
      });
      await app(page);
      await settings(page);
      await page.getByText(/^“Shore”: /).waitFor();
      await page.getByRole("button", { name: "Sign out", exact: true }).click();
      await page.getByRole("dialog", { name: "Sign out" }).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: ["[role=dialog] .dialog-body"] },
      { kind: "centre", items: ["[role=dialog] .dialog-actions button"] },
      { kind: "apart", items: ["[role=dialog] .dialog-body", "[role=dialog] .dialog-actions button"] },
      { kind: "inside", items: ["[role=dialog] .dialog-body", "[role=dialog] .dialog-actions button"] },
    ],
  },
  {
    name: "show-projects-drive",
    async open(page) {
      await signedIn(page, ["Tides"], ["Shore", LONG]);
    },
    checks: [
      // The names, dates and figures of the group stand under those of the outline.
      { kind: "edge", side: "left", of: "box", items: [".outline .outline-title"] },
      { kind: "edge", side: "left", of: "box", items: [".outline-row .col-edited"] },
      { kind: "edge", side: "right", of: "box", items: [".outline-row .col-words"] },
      { kind: "edge", side: "right", of: "box", items: [`${GROUP} button`] },
      { kind: "apart", items: [`${GROUP} .outline-title`, `${GROUP} .col-edited`, `${GROUP} .col-words`, `${GROUP} button`] },
      { kind: "inside", items: [`${GROUP} h2`, `${GROUP} .outline-row`, `${GROUP} button`], shortened: ".outline-title" },
    ],
  },
  {
    name: "show-saved",
    async open(page) {
      const drive = await signedIn(page, ["Tides"]);
      drive.trash(drive.projects(EMAIL)[0].id);
      await page.reload();
      await page.locator(".outline-row", { hasText: "Tides" }).locator(".outline-title").click();
      await page.locator(".save-status").click();
      await page.getByRole("button", { name: "Put back in Google Drive" }).waitFor();
    },
    checks: [
      { kind: "edge", side: "left", of: "box", items: [".health-popover .row-label", ".health-popover .quiet-note"] },
      { kind: "edge", side: "right", of: "box", items: [".health-popover .row-value"] },
      { kind: "apart", items: [".health-popover .row-label", ".health-popover .row-value", ".health-popover .quiet-note", ".health-popover .settings-text-action"] },
      { kind: "inside", items: [".health-popover .row-value", ".health-popover .quiet-note", ".health-popover .settings-text-action"] },
    ],
  },
  {
    name: "show-reconnect",
    async open(page) {
      await google(page, { signedOut: true });
      await seed(page, ["Tides"], true);
      await app(page);
      await page.locator(".notice", { hasText: "Reconnect Google Drive" }).waitFor();
    },
    checks: [
      { kind: "centre", items: [".notice > span", ".notice button[aria-label='Dismiss notification']"] },
      { kind: "apart", items: [".notice > span", ".notice button", ".storage-note > span"] },
      { kind: "inside", items: [".notice", ".notice > span", ".storage-note > span", LINK] },
    ],
  },
  deleting("show-delete", false),
  deleting("show-delete-behind", true),
];

export default surfaces;
