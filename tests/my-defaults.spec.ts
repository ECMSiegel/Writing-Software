import { expect, test, type Page } from "@playwright/test";
import { create } from "./pages-helpers";

// MY01 guard (Make it yours): what a person who never opens Settings sees today.
// Every later task keeps this spec green. It reads a fresh profile only; it states what is
// there now and does not forbid additions: toolbar groups this spec does not know are ignored.
// A change on purpose edits the expectation in the same task and says why in that task's notes.

test.use({ viewport: { width: 1600, height: 900 } });

/** The toolbar's existing groups, left to right, each named by one control inside it. */
const TOOLBAR_ANCHORS: [string, string][] = [
  ["history", "Undo"],
  ["zoom", "Editor zoom"],
  ["paragraph", "Paragraph style"],
  ["font", "Font family"],
  ["size", "Decrease font size"],
  ["marks", "Bold"],
  ["link", "Add link"],
  ["insert", "Insert image"],
  ["lists", "Bullet list"],
  ["indent", "Decrease indent"],
  ["spacing", "Line and paragraph spacing"],
  ["view", "Page view"],
  ["aids", "Focus mode"],
  ["setup", "Page setup"],
  ["right", "Comment on selection"],
];
/** Sidebar rows, top to bottom, as `data-group` values; the last four are the bottom rows. */
const SIDEBAR_TOP = ["manuscript", "fragments", "research"];
const SIDEBAR_BOTTOM = ["read", "comments", "history", "settings"];
const TOKENS_COLOUR = ["--paper", "--surface", "--text", "--muted", "--accent"] as const;
const COLOURS = {
  light: {
    "--paper": "rgb(255, 255, 255)",
    "--surface": "rgb(245, 245, 247)",
    "--text": "rgb(36, 36, 40)",
    "--muted": "rgb(108, 108, 116)",
    "--accent": "rgb(0, 105, 217)",
  },
  dark: {
    "--paper": "rgb(32, 32, 35)",
    "--surface": "rgb(40, 40, 44)",
    "--text": "rgb(237, 237, 240)",
    "--muted": "rgb(165, 165, 175)",
    "--accent": "rgb(100, 168, 255)",
  },
};

async function newProject(page: Page) {
  await create(page, "Defaults check");
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
}

async function tokens(page: Page) {
  return page.evaluate((names) => {
    const probe = document.createElement("span");
    document.body.append(probe);
    const out: Record<string, string> = {};
    for (const name of names) {
      probe.style.color = `var(${name})`;
      out[name] = getComputedStyle(probe).color;
    }
    probe.style.display = "block";
    probe.style.height = "var(--row-height)";
    out["--row-height"] = getComputedStyle(probe).height;
    probe.style.fontSize = "var(--type-body)";
    out["--type-body"] = getComputedStyle(probe).fontSize;
    probe.remove();
    return out;
  }, TOKENS_COLOUR as unknown as string[]);
}

test("launch lands on Projects, not in a project", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  await expect(page.getByRole("button", { name: "Start new project" })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test(`colour and size tokens, ${scheme}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto("/");
    await expect(page.locator(".library")).toBeVisible();
    expect(await tokens(page)).toEqual({
      ...COLOURS[scheme],
      "--row-height": "32px",
      "--type-body": "13px",
    });
  });
}

test.describe("toolbar and sidebar order", () => {
// Wide enough that every group, including ones later tasks add, stays on the bar (none in More).
test.use({ viewport: { width: 2560, height: 900 } });

test("toolbar groups keep their order, sidebar rows keep theirs", async ({ page }) => {
  await newProject(page);
  const names = await page.evaluate(() =>
    [...document.querySelectorAll(".format-bar .toolbar-group:not(.in-more)")].map((group) =>
      [...group.querySelectorAll("[aria-label]")].map((el) => el.getAttribute("aria-label") ?? ""),
    ),
  );
  expect(await page.locator(".format-bar .toolbar-group.in-more").count(), "nothing in More").toBe(0);
  // Index of the group holding each known control; unknown groups are skipped.
  const found = TOOLBAR_ANCHORS.map(([id, anchor]) => ({
    id,
    index: names.findIndex((labels) =>
      labels.some((label) => label === anchor || label.startsWith(anchor + " ")),
    ),
  }));
  expect(found.filter((f) => f.index < 0).map((f) => f.id), "toolbar groups missing").toEqual([]);
  expect(found.map((f) => f.id)).toEqual(
    [...found].sort((a, b) => a.index - b.index).map((f) => f.id),
  );

  const rows = await page.evaluate(() => ({
    top: [...document.querySelectorAll(".sidebar-groups > [data-group]")].map((el) => el.getAttribute("data-group")),
    bottom: [...document.querySelectorAll(".sidebar-bottom-groups > [data-group]")].map((el) =>
      el.getAttribute("data-group"),
    ),
  }));
  expect(rows.top.slice(0, SIDEBAR_TOP.length)).toEqual(SIDEBAR_TOP);
  expect(rows.bottom).toEqual(SIDEBAR_BOTTOM);
});
});

test("editor font and a fresh project's page", async ({ page }) => {
  await newProject(page);
  const editor = page.getByRole("textbox", { name: "Writing editor" });
  const type = await editor.evaluate((el) => {
    const cs = getComputedStyle(el.querySelector("p") ?? el);
    return { family: cs.fontFamily, size: cs.fontSize };
  });
  const paper = await page.evaluate(() => {
    const sheet = document.querySelector(".page-sheet") as HTMLElement | null;
    const body = document.querySelector(".editor-paper") as HTMLElement | null;
    return {
      sheetWidth: sheet ? Math.round(sheet.getBoundingClientRect().width) : null,
      marginLeft: body ? getComputedStyle(body).paddingLeft : null,
      marginTop: body ? getComputedStyle(body).paddingTop : null,
    };
  });
  expect({ type, paper }).toEqual({
    type: { family: '-apple-system, "system-ui", sans-serif', size: "16px" },
    paper: { sheetWidth: 816, marginLeft: "96px", marginTop: "96px" },
  });
});

// FP24: the interface font defaults to the system font; the logo keeps Futura; a chosen font survives a reload.
test("the interface defaults to the System font, the logo keeps Futura, and a chosen Futura stays", async ({ page }) => {
  await create(page, "System font check");
  const family = (selector: string) => page.locator(selector).first().evaluate((el) => getComputedStyle(el).fontFamily);
  expect(await family(".sidebar-groups .entry-row"), "a sidebar row").toMatch(/^-apple-system/);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  await page.getByRole("tab", { name: "Appearance", exact: true }).click();
  await page.getByLabel("Interface font", { exact: true }).click();
  await page.getByRole("option", { name: "Futura", exact: true }).click();
  await page.reload();
  expect(await family(".library"), "Projects page after choosing Futura and reloading").toMatch(/^Futura/);
  await page.evaluate(() => localStorage.setItem("folio.workspace.interfaceFont", '"Georgia", serif'));
  await page.reload();
  expect(await family(".brand"), "the logo while the interface is Georgia").toMatch(/^Futura/);
});
