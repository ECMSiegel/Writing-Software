import { expect, test, type Locator, type Page } from "@playwright/test";
import { ink, openProjectWithEntry } from "./layout-helpers";

// K3: the top bar is icons only. Each icon is named by the shared tip and by its accessible name, a failed
// save turns the Saved icon red, and no tip stays over the Saved popover or the Export box.

const bar = (page: Page) => page.locator("header.topbar");
const tip = (page: Page) => page.locator(".overflow-tip[role='tooltip']");
const word = (page: Page) => page.getByText("Saved", { exact: true });
const saved = (page: Page) => page.locator(".topbar .save-status");
const controls = (page: Page) => ({
  toggle: bar(page).getByRole("button", { name: "Toggle sidebar", exact: true }),
  trash: bar(page).getByRole("button", { name: "Delete section", exact: true }),
  saved: saved(page),
  snapshot: bar(page).getByRole("button", { name: "Snapshot", exact: true }),
  setup: bar(page).getByRole("button", { name: "Document setup", exact: true }),
  export: bar(page).getByRole("button", { name: "Export", exact: true }),
});

/** A colour token as the browser computes it. */
const token = (page: Page, name: string) =>
  page.evaluate((name) => {
    const probe = document.body.appendChild(document.createElement("div"));
    probe.style.color = `var(${name})`;
    const color = getComputedStyle(probe).color;
    probe.remove();
    return color;
  }, name);

/** The tip says `text`. Saved's is drawn by CSS (the button already holds its words), so it is read from there. */
async function expectTip(page: Page, control: Locator, text: string) {
  if (await control.evaluate((el) => el.classList.contains("save-status"))) {
    await expect(tip(page)).toHaveAttribute("data-drawn", text);
    await expect(control).toHaveAccessibleDescription(text);
  } else await expect(tip(page)).toHaveText(text);
}

/** Puts the pointer and the focus on nothing in the top bar. */
async function rest(page: Page) {
  await page.mouse.move(5, page.viewportSize()!.height - 5);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(tip(page)).toHaveCount(0);
}

/** Keyboard focus on `target`, reached from the sidebar button by Tab, so it is a key focus. */
async function focusByKeys(page: Page, target: Locator) {
  await rest(page);
  // WebKit's plain Tab skips buttons with no tabindex; Option+Tab stops on every control, as on the Mac.
  const tab = page.context().browser()!.browserType().name() === "webkit" ? "Alt+Tab" : "Tab";
  await controls(page).toggle.focus();
  await page.keyboard.press(tab);
  await page.keyboard.press("Shift+" + tab);
  for (let i = 0; i < 8; i++) {
    if (await target.evaluate((el) => el === document.activeElement)) return;
    await page.keyboard.press(tab);
  }
  await expect(target).toBeFocused();
}

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openProjectWithEntry(page, "Icons");
});

test("each icon shows its own name in the shared tip on keyboard focus, and none has a title", async ({ page }) => {
  const c = controls(page);
  const names: [Locator, string, string][] = [
    [c.saved, "Saved", "Saved"],
    [c.toggle, "Toggle sidebar (⌘\\)", "Toggle sidebar"],
    [c.trash, "Delete section", "Delete section"],
    [c.snapshot, "Take snapshot (⌥⌘S)", "Snapshot"],
    [c.setup, "Document setup", "Document setup"],
    [c.export, "Export (⇧⌘E)", "Export"],
  ];
  for (const [control, text, name] of names) {
    await focusByKeys(page, control);
    await expectTip(page, control, text);
    await expect(control).toHaveAccessibleName(name);
    await expect(word(page), `one "Saved" with the ${name} tip open`).toHaveCount(1);
  }
  await expect(bar(page).locator("[title]")).toHaveCount(0);
});

test("the save, snapshot, setup and export icons have no visible word and are slots", async ({ page }) => {
  const c = controls(page);
  for (const control of [c.snapshot, c.setup, c.export]) await expect(control).toHaveText("");
  for (const control of [c.toggle, c.trash, c.saved, c.snapshot, c.setup, c.export]) {
    const box = (await control.boundingBox())!;
    expect([box.width, box.height], String(control)).toEqual([24, 24]);
  }
  await expect(c.saved).toHaveText("Saved");
  await expect(c.saved.locator("span.visually-hidden")).toHaveText("Saved");
  await expect(word(page)).toHaveCount(1);
});

test("each icon is muted at rest and takes the text colour on hover; the trash turns red", async ({ page }) => {
  const c = controls(page);
  const [muted, text, danger] = [await token(page, "--muted"), await token(page, "--text"), await token(page, "--danger")];
  for (const [control, over] of [[c.toggle, text], [c.trash, danger], [c.saved, text], [c.snapshot, text], [c.setup, text], [c.export, text]] as const) {
    await rest(page);
    await expect(control.locator("svg"), `${control} at rest`).toHaveCSS("color", muted);
    await control.hover();
    await expect(control.locator("svg"), `${control} on hover`).toHaveCSS("color", over);
    await expect(control).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  }
});

test("at 2560 px the Export icon's right ink stands on the format bar's last icon's", async ({ page }) => {
  await page.setViewportSize({ width: 2560, height: 1440 });
  const last = page.getByRole("toolbar", { name: "Formatting" }).locator("button:visible").last();
  await expect(last).toBeVisible();
  const exported = await ink(controls(page).export);
  expect(Math.abs(exported.right - (await ink(last)).right), "right ink edges").toBeLessThanOrEqual(1);
  const edge = await page.evaluate(() => {
    const probe = document.querySelector("header.topbar")!.appendChild(document.createElement("div"));
    probe.style.width = "var(--edge-main)";
    const width = probe.getBoundingClientRect().width;
    probe.remove();
    return width;
  });
  expect(2560 - exported.right, "well inside the window").toBeGreaterThan(edge + 1);
  // The four icons on the right are evenly spaced (the slot's icon, not the hidden word).
  const icons = [];
  for (const control of [controls(page).saved, controls(page).snapshot, controls(page).setup, controls(page).export])
    icons.push((await control.locator("svg, .save-dot").boundingBox())!);
  const gaps = icons.slice(1).map((icon, i) => icon.x - (icons[i].x + icons[i].width));
  expect(Math.max(...gaps) - Math.min(...gaps), `gaps ${gaps.join(", ")}`).toBeLessThanOrEqual(0.5);
});

test("unsaved and saved each say themselves", async ({ page }) => {
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 60_000));
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.type("more");
  await expect(saved(page)).toHaveAccessibleName("Unsaved edits");
  await expect(saved(page).locator(".save-dot")).toHaveCount(1);
  await focusByKeys(page, saved(page));
  await expectTip(page, saved(page), "Unsaved edits");
  await rest(page);
  await page.clock.runFor(3000);
  await expect(saved(page)).toHaveAccessibleName("Saved");
});

test("a save that fails turns the icon red, says so, and keeps the banner", async ({ page }) => {
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key: string, value: string) {
      if (key.startsWith("folio.preview.project.")) throw new Error("the disk is full");
      original.call(this, key, value);
    };
  });
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.type("x");
  await expect(saved(page)).toHaveClass(/\berror\b/);
  await expect(saved(page)).toHaveAccessibleName("Save failed");
  const icon = saved(page).locator("svg");
  await expect(icon).toHaveClass(/lucide-circle-alert/);
  const danger = await token(page, "--danger");
  await rest(page);
  await expect(saved(page)).toHaveCSS("color", danger);
  await expect(icon).toHaveCSS("color", danger);
  await expect(saved(page)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await saved(page).hover();
  await expect(saved(page)).toHaveCSS("color", danger);
  await expect(icon).toHaveCSS("color", danger);
  await expect(saved(page)).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await expect(tip(page)).toHaveAttribute("data-drawn", "Save failed");
  await focusByKeys(page, saved(page));
  await expect(saved(page)).toHaveCSS("color", danger);
  await expect(page.locator(".error-banner")).toContainText("the disk is full");
});

test("a click on Saved or Export leaves no tip over what it opened, and one Escape closes it", async ({ page }) => {
  for (const [control, opened] of [
    [controls(page).saved, page.getByRole("dialog", { name: "Storage health" })],
    [controls(page).export, page.getByRole("menu", { name: "Export" })],
  ] as const) {
    await rest(page);
    await control.click();
    await expect(opened).toBeVisible();
    await page.mouse.move(...(await control.boundingBox().then((b) => [b!.x + b!.width / 2 + 1, b!.y + b!.height / 2] as const)));
    await page.waitForTimeout(800);
    await expect(tip(page)).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(opened).toHaveCount(0);
  }
});

test("Saved opened by key drops its tip, so one Escape closes the popover", async ({ page }) => {
  const popover = page.getByRole("dialog", { name: "Storage health" });
  await focusByKeys(page, saved(page));
  await expect(tip(page)).toHaveCount(1);
  await page.keyboard.press("Enter");
  await expect(popover).toBeVisible();
  await expect(tip(page)).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(popover).toHaveCount(0);
});

test("the section trash draws its focus ring inside its box, where the breadcrumb cannot cut it", async ({ page }) => {
  await focusByKeys(page, controls(page).trash);
  await expect(controls(page).trash).toHaveCSS("outline-style", "solid");
  await expect(controls(page).trash).toHaveCSS("outline-width", "2px");
  await expect(controls(page).trash).toHaveCSS("outline-offset", "-2px");
});
