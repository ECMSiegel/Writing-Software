import { spawn, type ChildProcess } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import { type Browser, expect, type Page, test } from "@playwright/test";
import { inside } from "../tests/look-surfaces/types";
import { create, createFromProjects } from "../tests/pages-helpers";
import { editor, projects, saved, type } from "./carry-pages";
import { openDoor } from "./door";
import { fakeDrive, tokenFor } from "./fakeDrive";
import { startFakeGoogle } from "./fakeGoogle";

// What the writer sees of Google Drive: the built app, its login service against a stand-in Google on another site,
// and a stand-in Drive. Real presses. Set PW_BROWSER=webkit for the same cases in WebKit.

const EMAIL = "writer@example.com";
const bypassCSP = !readFileSync("web/public/_headers", "utf8").includes("https://www.googleapis.com");
// A server of its own for each worker: the login service needs the stand-in's settings.
const PORT = Number(process.env.PLAYWRIGHT_WEB_PORT || 1430) + 300 + 10 * Number(process.env.TEST_PARALLEL_INDEX || 0);
const SITE = `http://127.0.0.1:${PORT}`;
// As the config does for its own address: every computer here has been welcomed already, but one.
test.use({ storageState: { cookies: [], origins: [{ origin: SITE, localStorage: [{ name: "folio.web.welcomed", value: "" }] }] } });

let google: Awaited<ReturnType<typeof startFakeGoogle>>;
let server: ChildProcess;
/** The writer's Drive, new for each case; `down`: no request reaches it. */
let drive: ReturnType<typeof fakeDrive>;
let down = false;

test.beforeAll(async () => {
  google = await startFakeGoogle();
  server = spawn(process.execPath, ["web/build/serve.mjs"], {
    env: { ...process.env, ...google.env, WEB_OUTDIR: path.resolve(process.env.WEB_OUTDIR || "dist-web"),
      PLAYWRIGHT_WEB_PORT: String(PORT) },
    stdio: "ignore",
  });
  await expect.poll(() => fetch(`${SITE}/`).then((r) => r.status, () => 0)).toBe(200);
});
test.afterAll(async () => {
  server?.kill();
  await google?.close();
});
test.beforeEach(() => {
  google.broken = false;
  drive = fakeDrive();
  down = false;
});
/** A page left open goes on sending, into the next case's Drive too. */
test.afterEach(async ({ browser }) => {
  for (const context of browser.contexts()) await context.close();
});

/** A browser of its own, on the Projects page. */
async function computer(browser: Browser, { viewport = { width: 1280, height: 800 }, first = false } = {}): Promise<Page> {
  const context = await browser.newContext({
    baseURL: SITE, bypassCSP, serviceWorkers: "block", viewport, ...(first && { storageState: { cookies: [], origins: [] } }),
  });
  await context.route("https://www.googleapis.com/**", async (route) => {
    const request = route.request();
    const cors = { "access-control-allow-origin": "*", "access-control-expose-headers": "location" };
    if (down) return route.abort("failed");
    if (request.method() === "OPTIONS")
      return route.fulfill({
        status: 204,
        headers: { ...cors, "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PUT,PATCH" },
      });
    const headers = request.headers();
    // The stand-in Drive knows an account by its own kind of token: the stand-in Google says whose this one is.
    const account = google.access.get(headers.authorization?.slice("Bearer ".length) ?? "");
    if (account) headers.authorization = `Bearer ${tokenFor(account)}`;
    const answer = drive.handle({ method: request.method(), url: request.url(), headers, body: request.postDataBuffer() });
    await route.fulfill({
      status: answer.status,
      headers: { ...answer.headers, ...cors },
      body: typeof answer.body === "string" ? answer.body : Buffer.from(answer.body),
    }).catch(() => {});
  });
  const page = await context.newPage();
  await page.goto("/");
  // A first visitor lands in the Welcome project; anybody else on the Projects page.
  await expect(first ? editor(page) : page.getByRole("button", { name: "Start new project" })).toBeVisible({ timeout: 30_000 });
  return page;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
/** The foot of the Projects page, without the maker's credit; its first child is the note itself. */
const foot = (page: Page) => page.locator("main.library .storage-note > span");
const notice = (page: Page) => page.locator(".notice > span");
const group = (page: Page) => page.getByRole("region", { name: "In Google Drive" });
const row = (page: Page, title: string) => page.locator(".outline-row[data-key]", { hasText: title }).first();
const rows = (page: Page) => page.locator(".outline-row[data-key]");

/** The button on the Projects page and in Settings; on the page, signed out, it also says what for. */
const googleButton = (page: Page) => page.getByRole("button", { name: /^(Save( copies)? to|Reconnect) Google Drive$/ });
const FOOT_BUTTON = "Save copies to Google Drive";
/** Presses the button that signs in and answers in Google's window. */
async function press(page: Page, answer: "Continue" | "Cancel", untick = false) {
  const opened = page.waitForEvent("popup");
  await googleButton(page).click();
  const popup = await opened;
  if (untick) await popup.getByRole("checkbox").uncheck();
  const closed = popup.waitForEvent("close");
  await popup.getByRole("button", { name: answer }).click();
  await closed;
}
const ON = "Kept in this browser and in your Google Drive.";
async function signIn(page: Page) {
  await press(page, "Continue");
  await expect(foot(page)).toContainText(ON);
}

async function settings(page: Page) {
  await button(page, "Settings").first().click();
  await page.getByRole("tab", { name: "Storage" }).click();
}
const saveMark = (page: Page) => page.locator(".save-status").click();
const health = (page: Page) => page.getByRole("dialog", { name: "Storage health" });
const driveValue = (page: Page) =>
  health(page).locator(".row", { has: page.locator(".row-label", { hasText: "Google Drive" }) }).locator(".row-value");

/** What a page does when it goes out of sight: the app saves, and what waits for Drive goes at once. */
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
    document.dispatchEvent(new Event("visibilitychange"));
    Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
  });
/** The connection is back: the app looks at Drive again. */
const online = (page: Page) => page.evaluate(() => void window.dispatchEvent(new Event("online")));

const files = () => drive.projects(EMAIL);
/** The writing of each project file in Drive. */
async function inDrive(page: Page): Promise<string[]> {
  const reader = await page.context().newPage();
  await openDoor(reader);
  const texts = await reader.evaluate(
    async (all) => Promise.all(all.map(async (data) =>
      (await window.door.unpackCarryFile(new Uint8Array(data))).project.entries[0].text)),
    files().map((f) => Array.from(drive.head(f).data)),
  );
  await reader.close();
  return texts.sort();
}
const sent = (page: Page, texts: string[]) => expect.poll(() => inDrive(page), { timeout: 30_000 }).toEqual(texts);

/** A computer signed in, with "Tides" open, holding "Start." here and in Drive. */
async function withTides(browser: Browser): Promise<Page> {
  const page = await computer(browser);
  await signIn(page);
  await create(page, "Tides");
  await type(page, "Start.");
  await hide(page);
  await sent(page, ["Start."]);
  return page;
}
/** A second computer signed in, with "Tides" brought in from Drive and open. */
async function second(browser: Browser): Promise<Page> {
  const page = await computer(browser);
  await signIn(page);
  await button(page, "Open Tides from Google Drive").click();
  await expect(editor(page)).toHaveText("Start.");
  return page;
}

test("the foot: Cancel, Drive left unticked and a blocked window are told, and then signing in", async ({ browser }) => {
  const page = await computer(browser);
  await createFromProjects(page, "Tides");
  await expect(foot(page)).toHaveText("Stored in this browser only -- save a copy now and then. " + FOOT_BUTTON);

  await press(page, "Cancel");
  await expect(foot(page)).toContainText("Stored in this browser only");
  await press(page, "Continue", true);
  await expect(foot(page)).toContainText(
    "Google Drive was not allowed. Try again and leave the Google Drive box ticked.");
  await page.evaluate(() => {
    const real = window.open;
    window.open = () => ((window.open = real), null);
  });
  await googleButton(page).click();
  await expect(foot(page)).toContainText("The browser blocked the sign-in window. Allow pop-ups for this page, then try again.");
  expect(files()).toEqual([]);

  await signIn(page);
  await expect(googleButton(page)).toHaveCount(0);
  await expect(foot(page).locator("> span").first()).toBeFocused();
  await expect(group(page)).toHaveCount(0);
  await expect.poll(() => files().map((f) => f.name), { timeout: 30_000 }).toEqual(["Tides.pwproject"]);
});

test("Settings: signing in, how it stands, and Sign out, which asks while something waits", async ({ browser }) => {
  const page = await computer(browser);
  await create(page, "Tides");
  await type(page, "Start.");
  await settings(page);
  const off = page.getByText("Your projects stay in this browser; sign in and a copy of each is also kept");
  await expect(off).toBeVisible();

  const opened = page.waitForEvent("popup");
  await googleButton(page).click();
  const popup = await opened;
  await expect(page.getByText("Waiting for Google's window. If it has closed, press the button again.")).toBeVisible();
  await popup.getByRole("button", { name: "Continue" }).click();
  const said = page.getByRole("status").filter({ hasText: `Signed in as ${EMAIL}` });
  await expect(said).toBeVisible();
  await expect(page.getByText("All projects are in Google Drive")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Sign out is for this browser only. Your projects stay here.")).toBeVisible();
  await sent(page, ["Start."]);

  // Nothing waits: no question.
  down = true;
  await page.keyboard.press("Escape");
  await type(page, " More.");
  await hide(page);
  await settings(page);
  await expect(page.getByText(/^“Tides”: /)).toBeVisible({ timeout: 30_000 });
  await button(page, "Sign out").focus();
  await page.keyboard.press("Enter");
  const asked = page.getByRole("dialog", { name: "Sign out" });
  await expect(asked).toContainText("1 project has changes that are not in Google Drive yet. Your projects stay in this browser.");
  await asked.getByRole("button", { name: "Cancel" }).click();
  await expect(asked).toHaveCount(0);
  await expect(button(page, "Sign out")).toBeFocused();
  await expect(said).toBeVisible();

  await page.keyboard.press("Enter");
  await asked.getByRole("button", { name: "Sign out" }).click();
  await expect(off).toBeVisible();
  await expect(googleButton(page)).toBeFocused();
  await expect(button(page, "Sign out")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(editor(page)).toHaveText("Start. More.");
});

test("Sign out with everything in Drive asks nothing, and Send now sends", async ({ browser }) => {
  const page = await withTides(browser);
  await type(page, " More.");
  await settings(page);
  await button(page, "Send now").click();
  await sent(page, ["Start. More."]);
  await expect(page.getByText("All projects are in Google Drive")).toBeVisible();
  await button(page, "Sign out").click();
  await expect(googleButton(page)).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Sign out" })).toHaveCount(0);
});

test("a second computer lists what is only in Drive, and Open brings it in", async ({ browser }) => {
  const a = await withTides(browser);
  const long = "W".repeat(90);
  await projects(a);
  await createFromProjects(a, long);
  await hide(a);
  await expect.poll(() => files().length, { timeout: 30_000 }).toBe(2);

  // A second computer that was never here: the Welcome project first, and it is not sent.
  const b = await computer(browser, { first: true });
  await projects(b);
  await expect(group(b)).toHaveCount(0);
  await signIn(b);
  await expect(group(b).getByRole("listitem")).toHaveCount(2);
  await expect(group(b).getByRole("heading", { name: "In Google Drive" })).toBeVisible();
  expect(await inside(b, ["[aria-label='In Google Drive'] .outline-row", "[aria-label='In Google Drive'] .settings-text-action"],
    { shortened: ".outline-title" })).toEqual([]);

  // What goes wrong is said there.
  down = true;
  await button(b, "Open Tides from Google Drive").click();
  await expect(group(b).getByRole("status")).toContainText("“Tides” could not be opened.");
  down = false;
  await button(b, "Open Tides from Google Drive").focus();
  await b.keyboard.press("Enter");
  await expect(editor(b)).toHaveText("Start.");
  await projects(b);
  await expect(rows(b)).toHaveCount(2); // with the Welcome project
  await expect(row(b, "Tides")).toBeVisible();
  await expect(group(b).getByRole("listitem")).toHaveCount(1);
  await settings(b);
  await expect(b.getByText("All projects are in Google Drive")).toBeVisible();
  expect(files()).toHaveLength(2);
});

test("taken out of Drive: the Saved mark says so and puts it back", async ({ browser }) => {
  const page = await withTides(browser);
  await saveMark(page);
  await expect(driveValue(page)).toHaveText(/^Sent /);
  await page.keyboard.press("Escape");
  drive.trash(files()[0].id);
  await editor(page).click();
  await type(page, " More.");
  await hide(page);
  await saveMark(page);
  await expect(driveValue(page)).toHaveText("Not there", { timeout: 30_000 });
  await expect(health(page)).toContainText("This project is no longer in Google Drive.");
  await button(page, "Put back in Google Drive").click();
  await expect(driveValue(page)).toHaveText(/^Sent /, { timeout: 30_000 });
  await expect(health(page)).toBeFocused();
  expect(files().map((f) => f.trashed)).toEqual([false]);
  await sent(page, ["Start. More."]);
});

test("written on two computers: one notice names both, and both are listed", async ({ browser }) => {
  const a = await withTides(browser);
  const b = await second(browser);
  await type(a, " Mine.");
  await hide(a);
  await sent(a, ["Start. Mine."]);
  await type(b, " Theirs.");
  // On the Projects page when it happens: the list is read again by itself.
  await projects(b);
  await expect(rows(b)).toHaveCount(1);
  await hide(b);
  await expect(notice(b)).toHaveText(
    "“Tides” was changed here and on another computer. Both are kept: “Tides” and “Tides copy”.", { timeout: 30_000 });
  await expect(rows(b)).toHaveCount(2);
  await sent(a, ["Start. Mine.", "Start. Theirs."]);
  await expect(row(b, "Tides copy")).toBeVisible();
  await expect(group(b)).toHaveCount(0);
  await row(b, "Tides").filter({ hasNotText: "copy" }).click();
  await expect(editor(b)).toHaveText("Start. Theirs.");
});

test("written on two computers while its page is open: the page stays as it is, where it is", async ({ browser }) => {
  const a = await withTides(browser);
  const b = await second(browser);
  await type(a, " Mine.");
  await hide(a);
  await sent(a, ["Start. Mine."]);
  // Enough to scroll, saved, and left part of the way down.
  for (let i = 0; i < 60; i++) await b.keyboard.press("Enter");
  await b.keyboard.type("End.");
  await saved(b);
  await b.locator(".writer-scroll").evaluate((el) => void (el.scrollTop = 300));
  await b.evaluate(() => {
    const page = document.querySelector(".ProseMirror")!;
    const seen = { page, changes: 0 };
    new MutationObserver((all) => void (seen.changes += all.length))
      .observe(page, { subtree: true, childList: true, characterData: true });
    Object.assign(window, { seen });
  });
  const now = () => b.evaluate(() => {
    const { seen } = window as unknown as { seen: { page: Element; changes: number } };
    return {
      top: document.querySelector(".writer-scroll")!.scrollTop, same: seen.page === document.querySelector(".ProseMirror"),
      changes: seen.changes,
    };
  });
  await hide(b);
  await expect(notice(b)).toContainText("Both are kept: “Tides” and “Tides copy”.", { timeout: 30_000 });
  await b.waitForTimeout(800);
  expect(await now()).toEqual({ top: 300, same: true, changes: 0 });
});

test("a newer copy behind an open tab: Get the newer copy brings it, and nothing typed is lost", async ({ browser }) => {
  const a = await withTides(browser);
  const b = await second(browser);
  await type(a, " Mine.");
  await hide(a);
  await sent(a, ["Start. Mine."]);
  await online(b);
  await expect(notice(b)).toHaveText("A newer copy of “Tides” is in Google Drive.", { timeout: 30_000 });
  await expect(editor(b)).toHaveText("Start.");
  await saveMark(b);
  await expect(driveValue(b)).toHaveText("Newer copy there");
  await health(b).getByRole("button", { name: "Get the newer copy" }).click();
  await expect(editor(b)).toHaveText("Start. Mine.");
  await button(b, "Snapshots & history").click();
  await expect(b.locator(".versions")).toContainText("Before replacing with a carried copy");
  await b.keyboard.press("Escape");

  // Once more, and written on here before the press: both are kept.
  await editor(a).click();
  await type(a, " Again.");
  await hide(a);
  await sent(a, ["Start. Mine. Again."]);
  await online(b);
  await expect(notice(b)).toHaveText("A newer copy of “Tides” is in Google Drive.", { timeout: 30_000 });
  await editor(b).click();
  await type(b, " Theirs.");
  await b.locator(".notice").getByRole("button", { name: "Get the newer copy" }).click();
  await expect(editor(b)).toHaveText("Start. Mine. Theirs.");
  await hide(b);
  await sent(a, ["Start. Mine. Again.", "Start. Mine. Theirs."]);
  await expect(editor(b)).toHaveText("Start. Mine. Theirs.");
  await projects(b);
  await expect(rows(b)).toHaveCount(2);
});

test("a tab open again at launch is told of the newer copy, and gets it", async ({ browser }) => {
  const a = await withTides(browser);
  const b = await second(browser);
  await b.evaluate(() => localStorage.setItem("personal-word.restoreTabs", "true"));
  await type(a, " Mine.");
  await hide(a);
  await sent(a, ["Start. Mine."]);
  await b.reload();
  await expect(editor(b)).toHaveText("Start.");
  await expect(notice(b)).toHaveText("A newer copy of “Tides” is in Google Drive.", { timeout: 30_000 });
  await b.locator(".notice").getByRole("button", { name: "Get the newer copy" }).click();
  await expect(editor(b)).toHaveText("Start. Mine.");
});

test("Delete now says what Drive holds of it, and that its copy stays there", async ({ browser }) => {
  const page = await withTides(browser);
  await projects(page);
  await create(page, "Shore");
  await type(page, "One.");
  await hide(page);
  await sent(page, ["One.", "Start."]);
  // Written on after Drive was last reached; and a project Drive never had.
  down = true;
  await type(page, " Two.");
  await projects(page);
  await createFromProjects(page, "Local");
  for (const title of ["Tides", "Shore", "Local"]) {
    await row(page, title).click({ button: "right" });
    await page.getByRole("menuitem", { name: "Move to Recently deleted", exact: true }).click();
    await expect(row(page, title)).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Recently deleted (3)" }).click();
  const dialog = page.getByRole("dialog", { name: "Recently deleted" });
  const item = (title: string) => dialog.getByRole("listitem").filter({ hasText: title });
  const STAYS = "Its copy in Google Drive stays. You can delete it there.";
  const BEHIND = "Its copy in Google Drive does not have your latest changes.";
  const NONE = "No copy has been saved.";
  const ask = async (title: string) => {
    await item(title).getByRole("button", { name: "Delete now" }).click();
    await expect(item(title).getByRole("button", { name: "Delete", exact: true })).toBeVisible();
  };
  const save = (title: string) => item(title).getByRole("button", { name: "Save a copy" });
  /** How far a row's last line stands from the rule under it. */
  const below = (title: string, last: string) => item(title).evaluate((el, of) =>
    el.getBoundingClientRect().bottom - [...el.querySelectorAll(of)].at(-1)!.getBoundingClientRect().bottom, last);
  // The Drive line is given what a row that asks nothing has under its words.
  const usual = await below("Local", ".trash-item-title");

  await ask("Local");
  await expect(item("Local").getByText(NONE)).toBeVisible();
  await expect(item("Local").getByText(STAYS)).toHaveCount(0);
  await item("Local").getByRole("button", { name: "Cancel" }).click();

  await ask("Shore");
  await expect(item("Shore").getByText(BEHIND)).toBeVisible();
  await expect(save("Shore")).toBeVisible();
  await expect(item("Shore").getByText(STAYS)).toBeVisible();
  await expect(item("Shore").getByText(NONE)).toHaveCount(0);
  expect(Math.abs((await below("Shore", ".quiet-note")) - usual)).toBeLessThan(1);
  await item("Shore").getByRole("button", { name: "Cancel" }).click();

  // What Drive holds as it is here is a copy of it.
  await ask("Tides");
  await expect(item("Tides").getByText(STAYS)).toBeVisible();
  await expect(item("Tides").getByText(NONE)).toHaveCount(0);
  await expect(save("Tides")).toHaveCount(0);
  expect(Math.abs((await below("Tides", ".quiet-note")) - usual)).toBeLessThan(1);
  await item("Tides").getByRole("button", { name: "Delete", exact: true }).click();
  await expect(item("Tides")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  expect(files()).toHaveLength(2);
  down = false;
  await online(page);
  await expect(group(page).getByRole("listitem")).toContainText("Tides");
});

test("a new sign-in wanted, and Drive out of reach, are told; the writing stays", async ({ browser }) => {
  const page = await withTides(browser);
  await projects(page);
  google.forget();
  await page.reload();
  await expect(foot(page)).toContainText("Kept in this browser -- reconnect Google Drive to send your changes.");
  await expect(notice(page)).toHaveText(
    "Reconnect Google Drive, in Settings > Storage, to keep sending. What waits stays in this browser.");
  await settings(page);
  await expect(page.getByText("Google Drive is no longer connected.").first()).toBeVisible();
  // Its name is read whole, though its first word may break in a narrow window.
  await expect(page.locator(".settings-page").getByRole("button", { name: "Reconnect Google Drive", exact: true })).toBeVisible();
  await page.keyboard.press("Escape");
  // Once a session.
  await page.reload();
  await expect(foot(page)).toContainText("reconnect Google Drive");
  await page.waitForTimeout(800);
  await expect(notice(page).filter({ hasText: "Reconnect Google Drive" })).toHaveCount(0);
  await signIn(page);

  google.broken = true;
  await page.reload();
  await expect(foot(page)).toContainText("Kept in this browser -- Google Drive cannot be reached just now.");
  await expect(googleButton(page)).toHaveCount(0);
  await settings(page);
  await expect(page.getByText("Google Drive cannot be reached just now; it is tried again by itself.")).toBeVisible();
  await expect(button(page, "Sign out")).toBeVisible();
  google.broken = false;
  await online(page);
  await expect(page.getByRole("status").filter({ hasText: `Signed in as ${EMAIL}` })).toBeVisible();
  await page.keyboard.press("Escape");
  await row(page, "Tides").click();
  await expect(editor(page)).toHaveText("Start.");
});

test("in a window as narrow as a phone, none of it is cut off", async ({ browser }) => {
  const narrow = { width: 390, height: 844 };
  const uncut = async (page: Page, items: string[]) => {
    // A popover finds its place a frame after what it holds has arrived.
    await expect(async () => expect(await inside(page, items, { shortened: ".outline-title" })).toEqual([])).toPass({ timeout: 5_000 });
    expect(await page.evaluate(() => document.scrollingElement!.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  };
  const a = await computer(browser);
  await signIn(a);
  await createFromProjects(a, "Tides");
  await createFromProjects(a, "W".repeat(90));
  await hide(a);
  await expect.poll(() => files().length, { timeout: 30_000 }).toBe(2);

  const b = await computer(browser, { viewport: narrow });
  await uncut(b, ["main.library .storage-note .settings-text-action"]);
  await settings(b);
  await uncut(b, ["button:has-text('Save to Google Drive')"]);
  await b.keyboard.press("Escape");
  await signIn(b);
  await expect(group(b).getByRole("listitem")).toHaveCount(2);
  await uncut(b, ["[aria-label='In Google Drive'] h2", "[aria-label='In Google Drive'] .settings-text-action",
    "main.library .storage-note > span"]);
  await button(b, "Open Tides from Google Drive").click();
  await expect(editor(b)).toBeVisible();

  await saveMark(b);
  await expect(driveValue(b)).toHaveText(/^Sent /);
  await uncut(b, [".health-popover .row-label", ".health-popover .row-value"]);
  drive.trash(files().find((f) => f.name === "Tides.pwproject")!.id);
  await b.keyboard.press("Escape");
  await editor(b).click();
  await type(b, "More.");
  await hide(b);
  await saveMark(b);
  await expect(driveValue(b)).toHaveText("Not there", { timeout: 30_000 });
  await uncut(b, [".health-popover .quiet-note", ".health-popover .settings-text-action"]);
  await b.keyboard.press("Escape");

  // In a window this narrow the sidebar is put away: Settings is reached from the Projects page.
  await projects(b);
  await settings(b);
  await expect(b.getByRole("status").filter({ hasText: `Signed in as ${EMAIL}` })).toBeVisible();
  await uncut(b, [".settings-page p:has-text('Signed in as')", "button:has-text('Send now')",
    "button:has-text('Sign out')"]);
  down = true;
  await b.keyboard.press("Escape");
  await createFromProjects(b, "Waits");
  await settings(b);
  await button(b, "Sign out").click();
  await uncut(b, ["[role=dialog]:has(> h2:has-text('Sign out')) .dialog-body",
    "[role=dialog]:has(> h2:has-text('Sign out')) button"]);

  // A sign-in that has lapsed: its button has the longest word.
  google.forget();
  await b.reload();
  await expect(foot(b)).toContainText("reconnect Google Drive");
  await uncut(b, ["main.library .storage-note .settings-text-action"]);
  await settings(b);
  await uncut(b, ["button:has-text('nect Google Drive')", "button:has-text('Sign out')"]);
});

test("a first project on its way to Drive is not called the only copy; one that cannot go is", async ({ browser }) => {
  const page = await computer(browser);
  await signIn(page);
  // Every notice that was ever there: one goes by itself.
  await page.addInitScript(() => {
    const seen = ((window as unknown as { seen: string[] }).seen = []) as string[];
    new MutationObserver(() => {
      for (const n of document.querySelectorAll(".notice > span")) if (!seen.includes(n.textContent!)) seen.push(n.textContent!);
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
  await create(page, "Tides");
  await type(page, "Start.");
  // What the notice waits for in a new session: the browser's answer, ten seconds at most.
  await page.waitForTimeout(12_000);
  await hide(page);
  await sent(page, ["Start."]);
  await page.waitForTimeout(1_000);
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen.join(" "));
  expect(seen).not.toMatch(/only copy|with no copy/);

  drive = fakeDrive();
  drive.full.add(EMAIL);
  const other = await computer(browser);
  await signIn(other);
  await create(other, "Shore");
  await type(other, "Words.");
  await hide(other);
  await expect(notice(other)).toContainText("This browser holds the only copy of your writing.", { timeout: 30_000 });
});

test("a project opens although the code for Drive never arrives", async ({ browser }) => {
  const page = await withTides(browser);
  await page.context().route("**/assets/driveStore-*.js", () => {});
  await page.reload();
  await row(page, "Tides").click();
  await expect(editor(page)).toHaveText("Start.", { timeout: 10_000 });
});
