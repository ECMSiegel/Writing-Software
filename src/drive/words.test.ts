import { describe, expect, it } from "vitest";
import { storageNote } from "../web/warnings";
import type { DriveState } from "./driveStore";
import { driveFile, MARK_PREFIX, ACCOUNT_KEY } from "./marks";
import type { ProjectState } from "./sync";
import { MemStorage } from "./testWorld";
import {
  allInDrive, CONFLICT, DAMAGED, folderNews, NEWER_OPEN, NEWER_WAITS, noFolder, savedRow, signOutQuestion, sizeWords, statusLine,
  TRASHED,
} from "./words";

const account = { email: "writer@example.com" };
const state = (projects: Record<string, ProjectState> = {}, over: Partial<DriveState> = {}): DriveState =>
  ({ account, phase: "on", looked: true, projects, elsewhere: [], ...over });
const sent: ProjectState = { state: "sent", at: "2026-12-20T10:00:00.000Z" };
const waiting: ProjectState = { state: "waiting" };
const newer: ProjectState = { state: "waiting", message: NEWER_WAITS };
const trashed: ProjectState = { state: "not-in-drive", message: TRASHED };
const failed: ProjectState = { state: "failed", message: "Drive is full." };
const titles = new Map([["a", "Tides"], ["b", "Shore"]]);
const LOCAL = "Stored in this browser only -- save a copy now and then.";

describe("the foot of the Projects page", () => {
  it.each<[string, DriveState | null, string]>([
    ["before the store has come", null, LOCAL],
    ["off", state({}, { account: null, phase: "off" }), LOCAL],
    ["signing in for the first time", state({}, { account: null, phase: "signing-in" }), LOCAL],
    ["all sent", state({ a: sent, b: { state: "conflict", message: CONFLICT } }), "Kept in this browser and in your Google Drive."],
    ["a newer copy only waits to come in", state({ a: newer }), "Kept in this browser and in your Google Drive."],
    ["waiting", state({ a: sent, b: waiting }), "Kept in this browser -- some changes are not in Google Drive yet."],
    ["failed", state({ a: failed }), "Kept in this browser -- some changes are not in Google Drive yet."],
    ["not looked yet", state({}, { looked: undefined }), "Kept in this browser -- looking at Google Drive…"],
    ["signed in, not yet connected", state({}, { phase: "off", looked: undefined }), "Kept in this browser -- looking at Google Drive…"],
    ["one is in Drive's trash", state({ a: sent, b: trashed }), "Kept in this browser -- not every project is in Google Drive."],
    ["reconnect", state({ a: sent }, { phase: "reconnect" }), "Kept in this browser -- reconnect Google Drive to send your changes."],
    ["unavailable", state({}, { phase: "unavailable" }), "Kept in this browser -- Google Drive cannot be reached just now."],
  ])("%s", (_, drive, words) => expect(storageNote(drive)).toBe(words));
});

describe("the line in Settings", () => {
  it.each<[string, DriveState, string]>([
    ["all sent", state({ a: sent }), "All projects are in Google Drive"],
    ["one waits", state({ a: waiting }), "1 project waiting"],
    ["three wait", state({ a: waiting, b: { state: "sending" }, c: waiting }), "3 projects waiting"],
    ["not looked", state({}, { looked: undefined }), "Looking at Google Drive…"],
    ["the first trouble, a failure before a file in the trash", state({ a: trashed, b: failed }), "“Shore”: Drive is full."],
    ["a file in the trash", state({ a: trashed, c: waiting }), `“Tides”: ${TRASHED}`],
    // The button is under the project's Saved mark.
    ["a file that cannot be read", state({ a: { state: "not-in-drive", message: DAMAGED } }),
      "“Tides”: The file in Google Drive can no longer be read. Open the project and press its Saved mark."],
  ])("%s", (_, drive, words) => expect(statusLine(drive, titles)).toBe(words));
});

describe("before a sign-out", () => {
  const STAY = "Your projects stay in this browser.";
  it.each<[string, DriveState, string | null]>([
    ["all in Drive", state({ a: sent, b: newer }), null],
    ["a trashed file waits for nothing", state({ a: trashed }), null],
    ["one waits", state({ a: waiting }), `1 project has changes that are not in Google Drive yet. ${STAY}`],
    ["waiting and failed", state({ a: waiting, b: failed }), `2 projects have changes that are not in Google Drive yet. ${STAY}`],
    ["not looked", state({}, { looked: undefined }), `It cannot be checked just now whether every change is in Google Drive. ${STAY}`],
    ["login ended", state({ a: sent }, { phase: "reconnect" }), `It cannot be checked just now whether every change is in Google Drive. ${STAY}`],
  ])("%s", (_, drive, words) => expect(signOutQuestion(drive)).toBe(words));
});

describe("the row under the Saved mark", () => {
  const row = (p: ProjectState, open = true) => savedRow(state({ a: p }), "a", open);
  it("says when it was sent, what it waits for, and what can be done", () => {
    expect(row(sent)!.value).toMatch(/^Sent Dec 20, 2026, /);
    expect(row(waiting)).toEqual({ value: "Waiting" });
    expect(row({ state: "sending" })).toEqual({ value: "Sending" });
    expect(row(failed)).toEqual({ value: "Not sent", note: "Drive is full." });
    expect(row(trashed)).toEqual({ value: "Not there", note: TRASHED, action: "putBack" });
    expect(row({ state: "conflict", message: CONFLICT })).toMatchObject({ value: "Sent", note: CONFLICT });
    expect(row({ state: "conflict", message: NEWER_OPEN }))
      .toEqual({ value: "Newer copy there", note: "A newer copy is in Google Drive.", action: "newer" });
    expect(row(newer)).toMatchObject({ action: "newer" });
    expect(row(newer, false)).toEqual({ value: "Newer copy there", note: NEWER_WAITS });
  });
  it("is not there for a project that is not sent, and tells of the login first", () => {
    expect(savedRow(state(), "a", true)).toBeNull();
    expect(savedRow(state({ a: sent }, { phase: "reconnect" }), "a", true)!.value).toBe("Not connected");
    expect(savedRow(state({}, { phase: "unavailable" }), "a", true)!.value).toBe("Cannot be reached");
  });
});

it("gives sizes a writer can read", () => {
  expect([sizeWords(0), sizeWords(52_400), sizeWords(25_400_000)]).toEqual(["1 KB", "52 KB", "25.4 MB"]);
});

it("knows of a file in Drive only for the signed-in account, and not once it is in the trash", () => {
  const kv = new MemStorage();
  const mark = (value: object) => kv.setItem(MARK_PREFIX + "p", JSON.stringify({ [account.email]: value }));
  mark({ fileId: "f", head: "1" });
  expect(driveFile("p", kv)).toBeNull();
  kv.setItem(ACCOUNT_KEY, account.email);
  expect(driveFile("p", kv)).toMatchObject({ head: "1" });
  mark({ fileId: "f", head: "1", gone: true });
  expect(driveFile("p", kv)).toBeNull();
  mark({ fileId: "f" });
  expect(driveFile("p", kv)).toBeNull();
});

describe("Storage location", () => {
  it.each<[string, DriveState, boolean]>([
    ["all sent", state({ a: sent }), true],
    ["nothing was ever sent", state({}), false],
    ["one waits", state({ a: sent, b: waiting }), false],
    ["one is not in Drive", state({ a: sent, b: trashed }), false],
    ["not yet gone through", state({ a: sent }, { looked: undefined }), false],
    ["the sign-in has lapsed", state({ a: sent }, { phase: "reconnect" }), false],
  ])("speaks of Drive only when it is true: %s", (_name, drive, says) => expect(allInDrive(drive)).toBe(says));
});

describe("the folder row", () => {
  it("says where to sign in when there is no folder to show", () => {
    expect(noFolder(state({}, { account: null, phase: "off" }))).toBe("Sign in under General to see the folder your projects are saved in.");
    expect(noFolder(state({}, { phase: "reconnect" }))).toBe(
      "Reconnect Google Drive under General to see the folder your projects are saved in.");
    expect(noFolder(state({}, { phase: "unavailable" }))).toBe("Google Drive cannot be reached just now.");
    expect(noFolder(state())).toBeNull();
  });
  it("counts what is left of a move", () => {
    expect(folderNews({ moving: 3 })).toBe("Moving the projects: 3 are left.");
    expect(folderNews({ moving: 1 })).toBe("Moving the projects: 1 is left.");
    expect(folderNews({ choosing: true, failed: "x" })).toBe("Choose the folder in the window that opened.");
    expect(folderNews({ failed: "x" })).toBe("x");
    expect(folderNews({})).toBe("");
  });
});
