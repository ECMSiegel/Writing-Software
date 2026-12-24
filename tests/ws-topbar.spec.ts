import { expect, test, type Page } from "@playwright/test";
import { showTuckedSidebar } from "./helpers/settings";
import { tabKey } from "./helpers/tab";

// WS-7: at the smallest windows the top bar keeps the section name (cut with "…", whole in a tip) and keeps
// Snapshot and Export inside the window. They are icons only at every width (K3), with their names in a tip.

const LONG = "The harbour lamps were lit an hour before dusk. Everyone in the town came down to the quay to watch them.";

/** A new project whose first section is named `title`, opened in the editor. */
async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Top bar");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.evaluate((title) => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("folio.preview.project."))!;
    const p = JSON.parse(localStorage.getItem(key)!);
    p.entries.find((e: { kind: string }) => e.kind === "section").title = title;
    localStorage.setItem(key, JSON.stringify(p));
    localStorage.setItem("folio.lastProject", p.id);
    localStorage.setItem("personal-word.restoreTabs", "true");
  }, title);
  await page.reload();
  await expect(page.locator(".topbar .breadcrumb-title")).toHaveText(title);
}

async function openResearch(page: Page) {
  await showTuckedSidebar(page);
  await page.locator(".group-title").filter({ hasText: /^Research$/ }).click();
  await expect(page.getByRole("button", { name: "Close research", exact: true })).toBeVisible();
  // The sidebar may have been shown over the page to reach Research: put it away.
  const overlay = page.locator(".sidebar-shell.is-overlay.is-revealed");
  const size = page.viewportSize()!;
  await page.mouse.move(size.width / 2, size.height - 4);
  await expect
    .poll(async () => {
      if ((await overlay.count()) > 0) await page.keyboard.press("Escape");
      return overlay.count();
    })
    .toBe(0);
}

/** MAC-1: the top bar has settled after the sidebar came back: its controls are where they were two frames ago. */
async function barSettled(page: Page) {
  await expect
    .poll(() =>
      page.evaluate(
        () =>
          new Promise<boolean>((done) => {
            const shape = () =>
              JSON.stringify([...document.querySelectorAll("header.topbar *")].map((el) => {
                const r = el.getBoundingClientRect();
                return [r.left, r.width];
              }));
            const before = shape();
            requestAnimationFrame(() => requestAnimationFrame(() => done(shape() === before)));
          }),
      ),
    )
    .toBe(true);
}

/** The shared tip (WS-4); Research keeps its own hidden lookup tips in the page. */
const tip = (page: Page) => page.locator(".overflow-tip[role='tooltip']");
const bar = (page: Page) => page.locator("header.topbar");
const snapshot = (page: Page) => bar(page).getByRole("button", { name: "Snapshot", exact: true });
const exportButton = (page: Page) => bar(page).getByRole("button", { name: "Export", exact: true });
const setup = (page: Page) => bar(page).getByRole("button", { name: "Document setup", exact: true });

/** Keyboard focus on the control after the top bar's Toggle sidebar button, `steps` Tabs on. */
async function tabTo(page: Page, steps: number) {
  await bar(page).getByRole("button", { name: "Toggle sidebar" }).focus();
  for (let i = 0; i < steps; i++) await page.keyboard.press(tabKey(page));
}

/** The section name: visible width, whether cut, and its overflow style. */
const nameState = (page: Page) =>
  page.locator(".topbar .breadcrumb-title").evaluate((el) => {
    const s = getComputedStyle(el);
    const inner = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    return { inner, cut: el.scrollWidth > el.clientWidth + 1, ellipsis: s.textOverflow === "ellipsis", title: el.getAttribute("title") };
  });

async function insideWindow(page: Page) {
  const width = page.viewportSize()!.width;
  for (const button of [snapshot(page), setup(page), exportButton(page)]) {
    const b = (await button.boundingBox())!;
    expect(b.x, "starts inside the window").toBeGreaterThanOrEqual(0);
    expect(b.x + b.width, "ends inside the window").toBeLessThanOrEqual(width);
  }
}

for (const handBack of [false, true]) {
  test(`(a) 850 x 600 with Research${handBack ? ", sidebar brought back by hand" : ""}: the section name shows and Snapshot and Export stay in the window and on the Tab path`, async ({ page }) => {
    await page.setViewportSize({ width: 850, height: 600 });
    await create(page, LONG);
    await openResearch(page);
    if (handBack) {
      await bar(page).getByRole("button", { name: "Toggle sidebar" }).click();
      await expect(page.locator(".sidebar-shell.is-revealed .sidebar")).toBeVisible();
      await barSettled(page);
    }
    const name = await nameState(page);
    test.info().annotations.push({ type: "name", description: JSON.stringify(name) });
    expect(name.inner, "at least one character of the name shows").toBeGreaterThanOrEqual(8);
    if (name.cut) expect(name.ellipsis, "a cut name ends in …").toBe(true);
    await insideWindow(page);
    await tabTo(page, 4);
    await expect(snapshot(page)).toBeFocused();
    await page.keyboard.press(tabKey(page));
    await expect(setup(page)).toBeFocused();
    await page.keyboard.press(tabKey(page));
    await expect(exportButton(page)).toBeFocused();
  });
}

test("(b) at 1240 x 840 Snapshot and Export are icons with their names, each shown in a tip on keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 1240, height: 840 });
  await create(page, "Opening");
  for (const [button, steps, word] of [[snapshot(page), 4, "Snapshot"], [setup(page), 5, "Document setup"], [exportButton(page), 6, "Export"]] as const) {
    expect((await button.boundingBox())!.width, `${word} shows its icon only`).toBeLessThanOrEqual(32);
    await expect(button).toHaveText("");
    await tabTo(page, steps);
    await expect(button).toBeFocused();
    await expect(tip(page)).toContainText(new RegExp(word, "i")); // the tip says the action's label and its key
    await expect(button).toHaveAccessibleName(word);
  }
});

test("(c) a cut two-sentence section name shows whole in a tip on keyboard focus", async ({ page }) => {
  await page.setViewportSize({ width: 850, height: 600 });
  await create(page, LONG);
  await openResearch(page);
  const name = await nameState(page);
  expect(name.cut, "the name is cut here").toBe(true);
  expect(name.title, "no native title beside the tip").toBeNull();
  await tabTo(page, 1);
  await expect(page.locator(".topbar .breadcrumb-title")).toBeFocused();
  await expect(tip(page)).toHaveText(LONG);
  await expect(page.locator(".topbar .breadcrumb-title")).toHaveAccessibleName("Rename section");
});

// SHOTS (Decision 8; question: "Does the top bar show the section name (cut with …) and keep Snapshot and Export
// inside the window, with their names in a tip?"). Research open, at rest and with keyboard focus on Snapshot and on
// Export.
for (const size of [
  { width: 2560, height: 1415 },
  { width: 1240, height: 840 },
  { width: 862, height: 682 },
  { width: 850, height: 600 },
]) {
  for (const scheme of ["light", "dark"] as const) {
    test(`WS-7 shots ${size.width} x ${size.height} ${scheme}`, async ({ page }, testInfo) => {
      await page.setViewportSize(size);
      await page.emulateMedia({ colorScheme: scheme });
      await create(page, LONG);
      await openResearch(page);
      const shot = async (name: string) => {
        await page.evaluate(() => Promise.all(document.getAnimations().map((a) => a.finished.catch(() => undefined))));
        await page.screenshot({ path: testInfo.outputPath(`ws7-${size.width}x${size.height}-${scheme}-${name}.png`) });
      };
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await shot("research-rest");
      await tabTo(page, 4);
      await expect(snapshot(page)).toBeFocused();
      await shot("focus-snapshot");
      await page.keyboard.press(tabKey(page));
      await expect(setup(page)).toBeFocused();
      await page.keyboard.press(tabKey(page));
      await expect(exportButton(page)).toBeFocused();
      await shot("focus-export");
      if (size.width > 862) return;
      // The narrowest bar: the sidebar brought back beside Research.
      await bar(page).getByRole("button", { name: "Toggle sidebar" }).click();
      await expect(page.locator(".sidebar-shell.is-revealed .sidebar")).toBeVisible();
      await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
      await shot("hand-back-rest");
      await tabTo(page, 4);
      await expect(snapshot(page)).toBeFocused();
      await shot("hand-back-focus-snapshot");
      await page.keyboard.press(tabKey(page));
      await expect(setup(page)).toBeFocused();
      await page.keyboard.press(tabKey(page));
      await expect(exportButton(page)).toBeFocused();
      await shot("hand-back-focus-export");
      await tabTo(page, 1);
      await shot("hand-back-focus-name");
    });
  }
}
