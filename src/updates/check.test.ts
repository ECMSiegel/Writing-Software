import { describe, expect, it, vi } from "vitest";
import { checkForUpdate, RELEASE_API } from "./check";
import { changelogSection } from "./changelog";
import { FetchFailure } from "../research/lookup";

const response = (tag_name: string, extra: object = {}) => JSON.stringify({
  tag_name,
  html_url: `https://github.com/ECMSiegel/Writing-Software/releases/tag/${tag_name}`,
  body: "A plain release note.",
  ...extra,
});

describe("check for updates", () => {
  it("extracts one bundled version section and stops before the next release", () => {
    expect(changelogSection("1.2.3", "# Changelog\n\n## 1.2.3\n\nFirst entry\n\n## 1.2.2\n\nOlder entry")).toBe("First entry");
    expect(changelogSection("0.3.0")).toContain("2026-11-11 owner fixes");
    expect(changelogSection("9.9.9")).toBeNull();
  });
  it("reads the latest stable release only when called and reports a newer version", async () => {
    const fetchText = vi.fn(async () => response("v0.4.0"));
    expect(fetchText).not.toHaveBeenCalled();
    await expect(checkForUpdate("0.3.0", fetchText)).resolves.toEqual({
      state: "newer", version: "0.4.0", notes: "A plain release note.",
      url: "https://github.com/ECMSiegel/Writing-Software/releases/tag/v0.4.0",
    });
    expect(fetchText).toHaveBeenCalledExactlyOnceWith(RELEASE_API);
  });

  it("treats equal and older versions as current and orders prereleases before final releases", async () => {
    const fetchText = vi.fn().mockResolvedValueOnce(response("v0.3.0")).mockResolvedValueOnce(response("v0.2.9")).mockResolvedValueOnce(response("v0.3.0"));
    await expect(checkForUpdate("0.3.0", fetchText)).resolves.toEqual({ state: "current" });
    await expect(checkForUpdate("0.3.0", fetchText)).resolves.toEqual({ state: "current" });
    await expect(checkForUpdate("0.3.0-rc.2", fetchText)).resolves.toEqual({ state: "newer", version: "0.3.0", notes: "A plain release note.", url: "https://github.com/ECMSiegel/Writing-Software/releases/tag/v0.3.0" });
  });

  it("returns readable errors for network, response, version and unsafe URL failures", async () => {
    await expect(checkForUpdate("not-semver", async () => response("v0.4.0"))).resolves.toMatchObject({ state: "error" });
    await expect(checkForUpdate("0.3.0-rc.02", async () => response("v0.4.0"))).resolves.toMatchObject({ state: "error" });
    await expect(checkForUpdate("0.3.0", async () => "not JSON")).resolves.toMatchObject({ state: "error" });
    await expect(checkForUpdate("0.3.0", async () => response("v0.4.0", { html_url: "javascript:alert(1)" }))).resolves.toMatchObject({ state: "error" });
  });

  it("words an unreachable GitHub for updates, not for a typed web address", async () => {
    const offline = async (): Promise<string> => { throw new FetchFailure("Couldn't reach that address. Check the web address and your connection."); };
    await expect(checkForUpdate("0.3.0", offline)).resolves.toEqual({ state: "error", text: "Couldn't reach GitHub -- check the connection and try again" });
  });
  it("words an HTTP answer from GitHub with its status", async () => {
    const refused = async (): Promise<string> => { throw new FetchFailure("The site answered with HTTP 503", 503); };
    await expect(checkForUpdate("0.3.0", refused)).resolves.toEqual({ state: "error", text: "GitHub answered with HTTP 503 -- try again later" });
  });
  it("keeps the browser preview's own message", async () => {
    const blocked = async (): Promise<string> => { throw new FetchFailure("This site can't be read from the browser preview"); };
    await expect(checkForUpdate("0.3.0", blocked)).resolves.toEqual({ state: "error", text: "This site can't be read from the browser preview" });
  });
  it("shows changelog notes as plain text without markdown markers", () => {
    const md = "## 1.0.0\n\n- **Bold** and `code` text; see [the plan](docs/PLAN.md).\n- Plain line";
    expect(changelogSection("1.0.0", md)).toBe("- Bold and code text; see the plan.\n- Plain line");
  });
});
