import { test, expect, type Page } from "@playwright/test";

// M8: the command palette arrives in 180 ms `out` and leaves in 120 ms `in`, `opacity` and
// `transform` only, 8 px up; a key and Reduce Motion make either side instant. The centring is
// `translate: -50% 0`, so the animations' `transform` never meets it and the box stays centred
// mid-movement. While it leaves it is `inert`: it takes no click and no key, and the focus is
// already back where it was.
//
// Today no pointer opens the palette: the chord and the menu bar both count as keys. The
// pointer cases below make the writer's latest input a pointer through the app's own window
// listeners (the menu stand-in opens the palette, and a pointer event lands before the page
// draws it), so the palette's own `animatesNow()` answer decides, as it would for a future
// pointer button.
//
// The palette's animations are held at their first frame by the init script below, so a case
// can read them no matter how long a round trip takes; it seeks where it needs a mid-movement
// look and resumes before the palette is expected to settle.

type Anim = {
  kind: string;
  duration: number | null;
  easing: string | null;
  props: string[];
  first: Record<string, string> | null;
  last: Record<string, string> | null;
};

const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const EASE_IN = "cubic-bezier(0.4, 0, 1, 1)";

const palette = (page: Page) => page.getByRole("dialog", { name: "Command palette" });
const box = (page: Page) => page.locator(".command-palette");
const editor = (page: Page) => page.getByRole("textbox", { name: "Writing editor" });
const options = (page: Page) => palette(page).getByRole("option");

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<typeof orig>) {
      const a = orig.apply(this, args);
      if (this.classList.contains("command-palette")) a.pause();
      return a;
    };
  });
});

// The mappings stay inside each evaluate: a function cannot cross the page boundary.
/** The WAAPI animations on the palette's root, or none (CSS transitions do not count). */
const paletteAnims = (page: Page) =>
  page.evaluate(() => {
    const skip = ["offset", "easing", "composite", "computedOffset"];
    const el = document.querySelector(".command-palette");
    if (!el) return [];
    // This engine's Animation exposes no `target`: read them on the element itself.
    return el
      .getAnimations({ subtree: false })
      .filter((a) => a.constructor.name === "Animation")
      .map((a) => {
        const frames = (a.effect?.getKeyframes() ?? []) as Keyframe[];
        return {
          kind: a.constructor.name,
          duration: a.effect ? a.effect.getTiming().duration : null,
          easing: a.effect ? a.effect.getTiming().easing : null,
          props: [...new Set(frames.flatMap((f) => Object.keys(f).filter((k) => !skip.includes(k))))],
          first: frames[0] ?? null,
          last: frames[frames.length - 1] ?? null,
        };
      });
  }) as Promise<Anim[]>;

/** Wait for the arrival animation, seek it half-way, report frames and the box there. Leaves it paused. */
const catchArrival = (page: Page) =>
  page.evaluate(async () => {
    const find = () => {
      const el = document.querySelector(".command-palette");
      return el ? el.getAnimations({ subtree: false }).filter((a) => a.constructor.name === "Animation") : [];
    };
    const t0 = performance.now();
    while (performance.now() - t0 < 3000) {
      const live = find();
      if (live.length) {
        const a = live[0];
        const effect = a.effect as KeyframeEffect;
        const duration = effect.getTiming().duration ?? 0;
        a.pause();
        a.currentTime = Math.round(duration / 2);
        const el = a.effect.target as HTMLElement;
        const rect = el.getBoundingClientRect();
        const skip = ["offset", "easing", "composite", "computedOffset"];
        return {
          count: live.length,
          duration,
          easing: effect.getTiming().easing,
          props: [...new Set(effect.getKeyframes().flatMap((f) => Object.keys(f).filter((k) => !skip.includes(k))))],
          first: effect.getKeyframes()[0] as Record<string, string>,
          midX: rect.left + rect.width / 2,
          center: window.innerWidth / 2,
          midOpacity: getComputedStyle(el).opacity,
          midTransform: getComputedStyle(el).transform,
        };
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    return null;
  });

/**
 * Wait for the leave animation, hold it half-way, and report the root's state there. Leaves it
 * paused; the caller resumes it when the palette is expected to settle.
 */
const catchLeave = (page: Page) =>
  page.evaluate(async () => {
    const find = () => {
      const el = document.querySelector(".command-palette");
      return el ? el.getAnimations({ subtree: false }).filter((a) => a.constructor.name === "Animation") : [];
    };
    const t0 = performance.now();
    while (performance.now() - t0 < 3000) {
      const live = find();
      if (live.length) {
        const a = live[0];
        const effect = a.effect as KeyframeEffect;
        const duration = effect.getTiming().duration ?? 0;
        a.pause();
        a.currentTime = Math.round(duration / 2);
        const el = a.effect.target as HTMLElement;
        const skip = ["offset", "easing", "composite", "computedOffset"];
        return {
          count: live.length,
          duration,
          easing: effect.getTiming().easing,
          props: [...new Set(effect.getKeyframes().flatMap((f) => Object.keys(f).filter((k) => !skip.includes(k))))],
          last: effect.getKeyframes().at(-1) as Record<string, string>,
          inert: el.inert,
          ariaHidden: el.getAttribute("aria-hidden"),
          opacity: getComputedStyle(el).opacity,
        };
      }
      await new Promise((r) => setTimeout(r, 10));
    }
    return null;
  });

/** 8 px up: the keyframes report it parsed, so allow the matrix form too. */
const isEightPxUp = (value: string | null | undefined) =>
  !!value && (/translateY\(-8px\)/.test(value) || /matrix\(1,\s*0,\s*0,\s*1,\s*0,\s*-8\)/.test(value));

async function createProject(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
}

/** Open the palette while the writer's latest input is a pointer (see the note above). */
async function openByPointer(page: Page) {
  await page.evaluate(() => {
    window.dispatchEvent(new CustomEvent("personal-word:preview-menu-click", { detail: "commandPalette" }));
    const opts = { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, clientX: 2, clientY: 2 };
    window.dispatchEvent(new PointerEvent("pointerdown", opts));
    window.dispatchEvent(new PointerEvent("pointerup", opts));
  });
}

/**
 * A press outside the palette, the way the app's own window capture listener sees it: the
 * events go through the writing surface (a real node outside the palette), and no default
 * click action follows, so the focus the palette hands back stays where it was put.
 */
async function outsidePointerPress(page: Page) {
  await page.evaluate(() => {
    const el = document.querySelector<HTMLElement>(".writing-surface");
    if (!el) throw new Error("no writing surface");
    const opts = { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse", isPrimary: true, clientX: 1100, clientY: 600 };
    el.dispatchEvent(new PointerEvent("pointerdown", opts));
    el.dispatchEvent(new PointerEvent("pointerup", opts));
  });
}

const resumePalette = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector(".command-palette");
    if (!el) return;
    for (const a of el.getAnimations({ subtree: false })) (a as Animation).play();
  });

test("a pointer-opened palette arrives in one 180 ms animation, centred at 850 and 2560", async ({ page }) => {
  await createProject(page, "Palette arrival");
  for (const size of [
    { width: 850, height: 600 },
    { width: 2560, height: 1440 },
  ]) {
    await page.setViewportSize(size);
    await openByPointer(page);
    await expect(palette(page)).toBeVisible();
    await expect(page.getByRole("combobox", { name: "Search commands" })).toBeFocused();
    const arrival = await catchArrival(page);
    expect(arrival, `at ${size.width}: the pointer-opened palette runs an arrival animation`).not.toBeNull();
    expect(arrival!.count, `at ${size.width}: one animation`).toBe(1);
    expect(arrival!.duration, `at ${size.width}: 180 ms`).toBe(180);
    expect(arrival!.easing, `at ${size.width}: ease out`).toBe(EASE_OUT);
    expect(arrival!.props.slice().sort(), `at ${size.width}: opacity and transform only`).toEqual(["opacity", "transform"]);
    expect(arrival!.first.opacity, `at ${size.width}: from opacity 0`).toBe("0");
    expect(isEightPxUp(arrival!.first.transform), `at ${size.width}: from 8 px up`).toBe(true);
    // Half-way through, the box is still in the middle of the window.
    expect(Math.abs(arrival!.midX - arrival!.center), `at ${size.width}: centred mid-arrival`).toBeLessThanOrEqual(1);
    const opacity = Number(arrival!.midOpacity);
    expect(opacity, `at ${size.width}: mid-fade`).toBeGreaterThan(0);
    expect(opacity, `at ${size.width}: mid-fade`).toBeLessThan(1);
    expect(arrival!.midTransform, `at ${size.width}: still 8 px up, on its way down`).not.toBe("none");
    // ...and at the end of the animation it rests centred.
    await resumePalette(page);
    await page.waitForFunction(() => {
      const el = document.querySelector(".command-palette");
      return !el || el.getAnimations({ subtree: false }).length === 0;
    });
    const atRest = await box(page).evaluate((el) => {
      const r = el.getBoundingClientRect();
      return { mid: r.left + r.width / 2, center: window.innerWidth / 2 };
    });
    expect(Math.abs(atRest.mid - atRest.center), `at ${size.width}: centred at rest`).toBeLessThanOrEqual(1);
    // A key close leaves it at once, for the next size.
    await page.keyboard.press("Escape");
    await expect(box(page)).toHaveCount(0);
  }
});

test("a pointer close leaves in one 120 ms animation, inert, and the focus is already back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Palette leave");
  await editor(page).click();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  expect(await paletteAnims(page), "a key open runs no animation").toEqual([]);

  // An outside press is a pointer: the leave fades.
  await outsidePointerPress(page);
  const leave = await catchLeave(page);
  expect(leave, "the pointer close runs a leave animation").not.toBeNull();
  expect(leave!.count, "one animation").toBe(1);
  expect(leave!.duration, "120 ms").toBe(120);
  expect(leave!.easing, "ease in").toBe(EASE_IN);
  expect(leave!.props.slice().sort(), "opacity and transform only").toEqual(["opacity", "transform"]);
  expect(leave!.last.opacity, "to opacity 0").toBe("0");
  expect(isEightPxUp(leave!.last.transform), "to 8 px up").toBe(true);
  expect(Number(leave!.opacity), "mid-leave").toBeLessThan(1);
  expect(leave!.inert, "inert while it fades").toBe(true);
  expect(leave!.ariaHidden, "out of the accessibility tree while it fades").toBe("true");
  await expect(editor(page)).toBeFocused();

  // While it fades it takes no click: the row under the pointer does not run. The root is
  // aria-hidden by then, so the row is reached by its tag, not its role.
  const row = box(page).locator('[role="option"]', { hasText: "Take snapshot" });
  const spot = (await row.boundingBox())!;
  await page.mouse.click(spot.x + 10, spot.y + spot.height / 2);
  expect(await page.getByRole("dialog", { name: "Take snapshot" }).count(), "the row did not run").toBe(0);
  // ...and no key: even a scripted focus cannot get in.
  const focus = await page.evaluate(() => {
    const input = document.querySelector<HTMLInputElement>(".command-palette-input");
    input?.focus();
    const active = document.activeElement;
    return active === input ? "input" : active instanceof HTMLElement && active.matches('[role="textbox"]') ? "editor" : "other";
  });
  expect(focus, "the field cannot take focus back").toBe("editor");

  await resumePalette(page);
  await expect(box(page)).toHaveCount(0);
});

test("a key opens and closes it at once, with no animation, and focus comes back", async ({ page }) => {
  await createProject(page, "Palette keys");
  await editor(page).click();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  expect(await paletteAnims(page), "the key open ran no animation").toEqual([]);
  await expect(page.getByRole("combobox", { name: "Search commands" })).toBeFocused();

  // Escape: gone in the same frame, nothing left running.
  await page.keyboard.press("Escape");
  expect(await page.evaluate(() => document.querySelector(".command-palette") === null), "the key close is instant").toBe(true);
  expect(await paletteAnims(page)).toEqual([]);
  await expect(editor(page)).toBeFocused();

  // Enter on a row: the command runs and the palette is already gone.
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  await page.keyboard.type("zoom");
  await expect(options(page).first()).toContainText("Zoom in");
  await page.keyboard.press("Enter");
  expect(await page.evaluate(() => document.querySelector(".command-palette") === null), "the key close is instant").toBe(true);
  await expect(editor(page)).toBeFocused();
});

test("with Reduce Motion the palette opens and closes at once, by pointer or key", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 1280, height: 800 });
  await createProject(page, "Palette reduce");
  await editor(page).click();
  await page.keyboard.press("Meta+Shift+p");
  await expect(palette(page)).toBeVisible();
  expect(await paletteAnims(page)).toEqual([]);
  await outsidePointerPress(page);
  expect(await page.evaluate(() => document.querySelector(".command-palette") === null), "the pointer close is instant").toBe(true);
  expect(await paletteAnims(page)).toEqual([]);
  await expect(editor(page)).toBeFocused();
});
