import { expect, test, type Page } from "@playwright/test";

// M1: a pointer may animate, a key never does, and the Mac menu bar counts as a key.
// The browser preview has no Mac menu: "personal-word:preview-menu-click" runs the same handler a menu click does.

declare global {
  interface Window {
    __ran: string[];
  }
}

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    window.__ran = [];
    document.addEventListener("transitionrun", (event) => {
      const target = event.target as Element;
      if (target.matches?.(".sidebar, .group-chevron, .format-bar, .library-search-field, .icon-grow > svg")) window.__ran.push(`${target.classList[0]} ${event.propertyName}`);
    }, true);
  });
});

const mode = (page: Page) => page.evaluate(() => document.documentElement.dataset.input);
const chevron = (page: Page) => page.locator(".sidebar .group-chevron").first();
const shell = (page: Page) => page.locator(".sidebar-shell");
const duration = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => getComputedStyle(el).transitionDuration);

/** The watched transitions started since the last call, after two frames have been drawn. */
async function ran(page: Page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
  return page.evaluate(() => window.__ran.splice(0));
}

async function quiet(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await ran(page);
}

const menu = (page: Page, id: string) =>
  page.evaluate((detail) => window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail })), id);

async function create(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill("Keys");
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByRole("textbox", { name: "Writing editor" })).toBeVisible();
  await quiet(page);
}

test("click, key, mouse, menu bar command and shortcut one after another", async ({ page }) => {
  await create(page);

  // A click: the chevron turns.
  await chevron(page).click();
  expect(await mode(page)).toBe("pointer");
  expect(await duration(page, ".sidebar .group-chevron")).toBe("0.12s");
  expect(await ran(page)).toContain("group-chevron transform");
  await quiet(page);

  // A key on the same chevron: it is simply turned.
  await chevron(page).focus();
  await page.keyboard.press("Enter");
  expect(await mode(page)).toBe("key");
  expect(await duration(page, ".sidebar .group-chevron")).toBe("0s");
  expect(await ran(page)).toEqual([]);

  // A real mouse move.
  await page.mouse.move(700, 400);
  await page.mouse.move(720, 420);
  expect(await mode(page)).toBe("pointer");
  expect(await duration(page, ".sidebar .group-chevron")).toBe("0.12s");

  // A click, then a menu bar command: no keydown reaches the page, and it is still instant.
  await chevron(page).click();
  await quiet(page);
  expect(await mode(page)).toBe("pointer");
  await menu(page, "toggleSidebar");
  await expect(shell(page)).toHaveClass(/is-overlay/);
  expect(await mode(page)).toBe("key");
  expect(await duration(page, ".sidebar-shell .sidebar")).toBe("0s");
  expect(await ran(page)).toEqual([]);

  // The mouse again: the hidden sidebar slides in from the edge and out again.
  await page.mouse.move(600, 400);
  await page.mouse.move(3, 400);
  await expect(shell(page)).toHaveClass(/is-revealed/);
  expect(await mode(page)).toBe("pointer");
  expect(await duration(page, ".sidebar-shell .sidebar")).toBe("0.18s");
  expect(await ran(page)).toContain("sidebar transform");
  await quiet(page);
  await page.mouse.move(700, 400);
  await expect(shell(page)).not.toHaveClass(/is-revealed/);
  expect(await ran(page)).toContain("sidebar transform");
  await quiet(page);

  // The shortcut, both ways.
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(shell(page)).not.toHaveClass(/is-overlay/);
  expect(await ran(page)).toEqual([]);
  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(shell(page)).toHaveClass(/is-overlay/);
  expect(await mode(page)).toBe("key");
  expect(await ran(page)).toEqual([]);

  // And the pointer's own way of hiding it still slides.
  await page.keyboard.press("ControlOrMeta+Backslash");
  await quiet(page);
  await page.getByRole("button", { name: /^Toggle sidebar/ }).click();
  await expect(shell(page)).toHaveClass(/is-overlay/);
  expect(await ran(page)).toContain("sidebar transform");
});

test("a menu bar command right after a click opens the palette with no fade", async ({ page }) => {
  await create(page);
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await menu(page, "commandPalette");
  await expect(page.locator(".command-palette")).toBeVisible();
  expect(await mode(page)).toBe("key");
  await expect(page.locator(".command-palette")).not.toHaveAttribute("data-animate");
});

// Every chevron and sidebar rule, in every state, without setting up floating mode or a research source.
const turns = (page: Page) =>
  page.evaluate(() => {
    const shell = document.querySelector<HTMLElement>(".sidebar-shell")!;
    const before = shell.className;
    const read = (el: Element) => getComputedStyle(el).transitionDuration.split(",")[0];
    const out: Record<string, string> = {};
    for (const state of ["is-overlay", "is-overlay is-revealed", "is-floating is-overlay", "is-floating is-overlay is-revealed"]) {
      shell.className = `sidebar-shell ${state}`;
      out[state] = read(shell.querySelector(".sidebar")!);
    }
    shell.className = before;
    for (const name of ["source-toggle", "research-collapse-toggle"]) {
      const button = document.body.appendChild(document.createElement("button"));
      button.className = name;
      button.innerHTML = "<svg></svg>";
      out[name] = read(button.firstElementChild!);
      button.remove();
    }
    return out;
  });

test("every sidebar state and research arrow is instant after a key and timed after a click", async ({ page }) => {
  await create(page);
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await quiet(page);
  expect(await turns(page)).toEqual({
    "is-overlay": "0.18s", "is-overlay is-revealed": "0.18s",
    "is-floating is-overlay": "0.18s", "is-floating is-overlay is-revealed": "0.18s",
    "source-toggle": "0.12s", "research-collapse-toggle": "0.12s",
  });
  await page.keyboard.press("Shift");
  expect(await turns(page)).toEqual({
    "is-overlay": "0s", "is-overlay is-revealed": "0s",
    "is-floating is-overlay": "0s", "is-floating is-overlay is-revealed": "0s",
    "source-toggle": "0s", "research-collapse-toggle": "0s",
  });
});

test("with Reduce Motion the mode still follows the writer and nothing moves", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await create(page);
  await chevron(page).click();
  expect(await mode(page)).toBe("pointer");
  expect(await ran(page)).toEqual([]);
  await chevron(page).focus();
  await page.keyboard.press("Enter");
  expect(await mode(page)).toBe("key");
  await menu(page, "toggleSidebar");
  await expect(shell(page)).toHaveClass(/is-overlay/);
  await page.mouse.move(600, 400);
  await page.mouse.move(3, 400);
  await expect(shell(page)).toHaveClass(/is-revealed/);
  expect(await mode(page)).toBe("pointer");
  expect(await ran(page)).toEqual([]);
});

// Ten seconds instead of a fraction of one, so "half way" is certain.
const slow = (page: Page) =>
  page.addStyleTag({ content: ":root { --duration-fast: 10s; --duration-base: 10s; --duration-morph: 10s; }" });

/** A key pressed while the mouse has `selector` moving: the movement carries on, it does not jump to its end. */
async function keyMidway(page: Page, selector: string) {
  const moving = () => page.locator(selector).first().evaluate((el) => el.getAnimations().filter((a) => a.playState === "running").length);
  await expect.poll(moving).toBeGreaterThan(0);
  await page.keyboard.press("Shift");
  expect(await mode(page)).toBe("key");
  expect.soft(await moving(), `${selector} carries on`).toBeGreaterThan(0);
}

const style = (page: Page, selector: string, property: "transform" | "clipPath") =>
  page.locator(selector).first().evaluate((el, name) => getComputedStyle(el)[name], property);

async function projects(page: Page) {
  await page.goto("/");
  await expect(page.locator(".library")).toBeVisible();
  await quiet(page);
}

test("a standalone icon grows at once on keyboard focus and in motion under the mouse", async ({ page }) => {
  await projects(page);
  const button = page.locator(".library-settings");
  const icon = ".library-settings > svg";
  // Moved as a mouse moves, in steps: Chromium styles a hover before it sends the move, so one
  // jump that is both the first movement after a key and the hover itself would not animate.
  const onto = async () => {
    const box = (await button.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 8 });
  };

  await page.keyboard.press("Shift");
  await button.focus();
  expect(await button.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
  expect(await style(page, icon, "transform")).toBe("matrix(1.25, 0, 0, 1.25, 0, 0)");
  expect(await ran(page)).toEqual([]);

  await button.blur();
  await page.mouse.move(600, 400);
  await onto();
  expect(await ran(page)).toContain("lucide transform");

  await page.mouse.move(600, 400);
  await quiet(page);
  await slow(page);
  await onto();
  await keyMidway(page, icon);
});

test("Focus mode by its key takes the bar away at once; the mouse slides it back", async ({ page }) => {
  await create(page);
  const bar = ".writer > .format-bar";
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await quiet(page);

  await page.keyboard.press("ControlOrMeta+Shift+F");
  await expect(page.locator(bar)).toHaveAttribute("data-focus-hidden", "");
  expect(await ran(page)).toEqual([]);
  expect(await duration(page, bar)).toBe("0s");

  const host = (await page.locator(".writer").boundingBox())!;
  const top = () => page.mouse.move(host.x + host.width / 2, host.y + 20);
  const away = () => page.mouse.move(host.x + host.width / 2, host.y + 300);
  await away();
  await top();
  await expect(page.locator(bar)).toHaveAttribute("data-toolbar-revealed", "");
  expect(await ran(page)).toContain("format-bar transform");
  await quiet(page);
  await away();
  await expect(page.locator(bar)).not.toHaveAttribute("data-toolbar-revealed");
  expect(await ran(page)).toContain("format-bar transform");
  await quiet(page);

  await slow(page);
  await top();
  await expect(page.locator(bar)).toHaveAttribute("data-toolbar-revealed", "");
  await keyMidway(page, bar);
});

test("the Projects search field is open at once by key and opens in motion on a click", async ({ page }) => {
  await projects(page);
  const button = page.getByRole("button", { name: "Search projects", exact: true });
  const field = ".library-search-field";

  await button.focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".library-search")).toHaveAttribute("data-open", "true");
  expect(await style(page, field, "clipPath")).toMatch(/^inset\(0(px)?\)$/);
  expect(await ran(page)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(page.locator(".library-search")).not.toHaveAttribute("data-open");
  expect(await ran(page)).toEqual([]);

  await page.mouse.move(600, 400);
  await button.click();
  expect(await ran(page)).toContain("library-search-field clip-path");

  await page.keyboard.press("Escape");
  await expect(page.locator(".library-search")).not.toHaveAttribute("data-open");
  await quiet(page);
  await slow(page);
  await page.mouse.move(600, 400);
  await button.click();
  await keyMidway(page, field);
});

test("a key pressed while a chevron turns or the sidebar slides does not cut the movement short", async ({ page }) => {
  await create(page);
  await slow(page);
  await chevron(page).click();
  await keyMidway(page, ".sidebar .group-chevron");

  await page.keyboard.press("ControlOrMeta+Backslash");
  await expect(shell(page)).toHaveClass(/is-overlay/);
  await page.mouse.move(600, 400);
  await page.mouse.move(3, 400);
  await expect(shell(page)).toHaveClass(/is-revealed/);
  await keyMidway(page, ".sidebar-shell .sidebar");
});

test("Tab out of the formatting bar and off a rail line runs nothing; the mouse onto and off the bar does", async ({ page }) => {
  await create(page);
  await page.evaluate(() => document.addEventListener("transitionrun", (event) => {
    const target = event.target as Element;
    if (target.matches(".format-bar .toolbar-icon > svg, .spy-line")) window.__ran.push(`${target.classList[0]}${event.pseudoElement} ${event.propertyName}`);
  }, true));
  const tabAway = async (marked: string) => {
    await expect(page.locator(marked)).toHaveCount(1);
    await quiet(page);
    await page.keyboard.press("Tab");
    await expect(page.locator(marked)).toHaveCount(0);
    expect(await mode(page)).toBe("key");
    expect.soft(await ran(page), `Tab off ${marked}`).toEqual([]);
    await quiet(page);
  };

  // The bar by its own shortcut: WebKit draws no keyboard focus ring for a scripted focus() here.
  await page.getByRole("textbox", { name: "Writing editor" }).click();
  await page.keyboard.press("Meta+Alt+t");
  const icon = page.locator(".writer .format-bar .toolbar-icon:not([data-popover-item]):focus");
  for (let i = 0; i < 10 && (await icon.count()) === 0; i++) await page.keyboard.press("ArrowRight");
  const at = (await icon.boundingBox())!;
  await tabAway(".format-bar[data-dock-key]");

  await page.keyboard.press("Shift");
  await page.locator('.sidebar-group[data-group="manuscript"] .spy-line[tabindex="0"]').focus();
  await tabAway("[data-spy-key]");

  await page.mouse.move(600, 400);
  await quiet(page);
  await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2, { steps: 8 });
  expect(await ran(page)).toContain("lucide transform");
  await quiet(page);
  await page.mouse.move(600, 400, { steps: 8 });
  expect(await ran(page)).toContain("lucide transform");
});
