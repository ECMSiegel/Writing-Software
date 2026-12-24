import { test, expect, type Page } from "@playwright/test";

// M7: folding a sidebar list closes the gap in 120 ms. A click slides the groups below the fold,
// one `transform` animation each; a key and Reduce Motion move nothing. The slides are held at
// their first frame (the init script) so a case can read them, and resumed before the list is
// expected to settle. The chevron's own turn is a CSS transition and is not counted.

const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";
const MS = '.sidebar-groups section.sidebar-group[data-group="manuscript"]';
const FR = '.sidebar-groups section.sidebar-group[data-group="fragments"]';
const BELOW = ["fragments", "research"] as const;
const RS = '.sidebar-groups section.sidebar-group[data-group="research"]';

test.use({ viewport: { width: 1280, height: 800 } });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const orig = Element.prototype.animate;
    Element.prototype.animate = function (this: Element, ...args: Parameters<typeof orig>) {
      const a = orig.apply(this, args);
      if (this instanceof Element && this.matches(".sidebar-groups > *")) a.pause();
      return a;
    };
  });
});

async function create(page: Page, title: string) {
  await page.goto("/");
  await page.getByRole("button", { name: "Start new project" }).click();
  await page.getByRole("button", { name: "Blank", exact: true }).click();
  await page.getByLabel("Project title").fill(title);
  await page.getByRole("button", { name: /^(Save|Create)$/ }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Hide Manuscript" })).toBeVisible();
}

async function addSection(page: Page, title: string) {
  await page.locator(`${MS} .group-heading`).hover();
  await page.getByRole("button", { name: "New section", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function addFragment(page: Page, title: string) {
  await page.locator(`${FR} .group-heading`).hover();
  await page.getByRole("button", { name: "New fragment", exact: true }).click();
  await page.getByLabel("Title", { exact: true }).fill(title);
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Three sections and three fragments, so both groups that fold have rows to hide. */
async function seed(page: Page, title: string) {
  await create(page, title);
  for (const t of ["Alpha", "Beta", "Gamma"]) await addSection(page, t);
  for (const t of ["One", "Two", "Three"]) await addFragment(page, t);
}

type Anim = {
  group: string;
  duration: number | null;
  easing: string | null;
  props: string[];
  first: Record<string, string> | null;
  last: Record<string, string> | null;
};

/** The WAAPI animations on the group sections (the chevron's CSS turn is not one). */
const anims = (page: Page) =>
  page.evaluate(() => {
    const skip = ["offset", "easing", "composite", "computedOffset"];
    const out: unknown[] = [];
    for (const el of document.querySelectorAll(".sidebar-groups section.sidebar-group[data-group]")) {
      for (const a of el.getAnimations({ subtree: false })) {
        if (a.constructor.name !== "Animation") continue;
        const effect = a.effect as KeyframeEffect | null;
        const frames = (effect?.getKeyframes() ?? []) as Keyframe[];
        out.push({
          group: (el as HTMLElement).dataset.group,
          duration: effect ? effect.getTiming().duration : null,
          easing: effect ? effect.getTiming().easing : null,
          props: [...new Set(frames.flatMap((f) => Object.keys(f).filter((k) => !skip.includes(k))))],
          first: frames[0] ?? null,
          last: frames[frames.length - 1] ?? null,
        });
      }
    }
    return out;
  }) as Promise<Anim[]>;

/** Where each group stands, in viewport pixels. */
const rects = (page: Page) =>
  page.evaluate(() => {
    const out: Record<string, { top: number; bottom: number }> = {};
    for (const el of document.querySelectorAll(".sidebar-groups section.sidebar-group[data-group]")) {
      const r = el.getBoundingClientRect();
      out[(el as HTMLElement).dataset.group!] = { top: r.top, bottom: r.bottom };
    }
    return out;
  });

const resume = (page: Page) =>
  page.evaluate(() => {
    for (const el of document.querySelectorAll(".sidebar-groups > *"))
      for (const a of el.getAnimations({ subtree: false })) (a as Animation).play();
  });

/** Until nothing at all is left running on a group section (the settle of a dropped header included). */
const settled = (page: Page) =>
  page.waitForFunction(() =>
    [...document.querySelectorAll(".sidebar-groups > *")].every(
      (el) => el.getAnimations({ subtree: false }).length === 0,
    ),
  );

/** Hold every group animation at `ms` from its start. */
const seek = (page: Page, ms: number) =>
  page.evaluate((ms) => {
    for (const el of document.querySelectorAll(".sidebar-groups > *"))
      for (const a of el.getAnimations({ subtree: false }))
        if (a.constructor.name === "Animation") a.currentTime = ms;
  }, ms);

/** The vertical distance a slide starts from (its first frame is `translate(dx, dy)`; an engine
 *  that reports computed matrices there reads the same distance from the matrix). */
const dy = (a: Anim) => {
  const t = String(a.first?.transform);
  const m = /translate\(([-\d.]+)px,\s*([-\d.]+)px\)/.exec(t);
  if (m) return Number(m[2]);
  const mx = /matrix\(1,\s*0,\s*0,\s*1,\s*([-\d.]+),\s*([-\d.]+)\)/.exec(t);
  return mx ? Number(mx[2]) : NaN;
};

const chevronDuration = (page: Page) =>
  page.evaluate(() =>
    getComputedStyle(
      document.querySelector('.sidebar-groups section.sidebar-group[data-group="manuscript"] .group-chevron')!,
    ).transitionDuration,
  );

/** One slide each, 120 ms `out`, `transform` only, from the old place to the new. */
const expectSlide = (found: Anim[], groups: readonly string[]) => {
  expect(found.map((a) => a.group).sort()).toEqual([...groups].sort());
  for (const a of found) {
    expect(a.duration, `${a.group}: 120 ms`).toBe(120);
    expect(a.easing, `${a.group}: ease out`).toBe(EASE_OUT);
    expect(a.props, `${a.group}: transform only`).toEqual(["transform"]);
    expect(a.last?.transform, `${a.group}: ends at rest`).toBe("none");
  }
};

test("a click folds and unfolds with one 120 ms slide for each group below, none above", async ({ page }) => {
  await seed(page, "Fold by click");
  const pre = await rects(page);
  const addTop = async () => (await page.locator(".add-top-section").boundingBox())!.y;
  const addPre = await addTop();

  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  const fold = await anims(page);
  expectSlide(fold, BELOW);
  expect(await addTop(), "Add header slides with the groups above it").toBeCloseTo(addPre, 0);
  const held = await rects(page);
  for (const g of BELOW) expect(held[g].top, `${g}: starts where it stood`).toBeCloseTo(pre[g].top, 0);
  await resume(page);
  await settled(page);
  const post = await rects(page);
  for (const g of BELOW) expect(post[g].top, `${g}: the gap closed`).toBeLessThan(pre[g].top);

  await page.getByRole("button", { name: "Show Manuscript" }).click();
  const unfold = await anims(page);
  expectSlide(unfold, BELOW);
  for (const a of unfold) expect(dy(a), `${a.group}: comes from above`).toBeLessThan(0);
  await resume(page);
  await settled(page);
  const back = await rects(page);
  for (const g of BELOW) expect(back[g].top, `${g}: ends where the layout put it`).toBeCloseTo(pre[g].top, 0);

  await page.getByRole("button", { name: "Hide Fragments" }).click();
  expectSlide(await anims(page), ["research"]);
});

test("Enter on the chevron, and the menu's fold row chosen by key, move nothing", async ({ page }) => {
  await seed(page, "Fold by key");

  await page.getByRole("button", { name: "Hide Manuscript" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(MS)).toHaveClass(/is-collapsed/);
  expect(await anims(page), "Enter folds with no animation").toEqual([]);
  expect(await chevronDuration(page), "the chevron turns at once by key").toBe("0s");

  await page.locator(`${MS} .group-title`).focus();
  await page.keyboard.press("Shift+F10");
  const menu = page.getByRole("menu");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Home");
  await page.keyboard.press("Enter");
  await expect(menu).toHaveCount(0);
  await expect(page.locator(MS)).not.toHaveClass(/is-collapsed/);
  expect(await anims(page), "the menu row chosen by key runs none").toEqual([]);
});

test("with Reduce Motion a click folds with nothing moving", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await seed(page, "Fold reduce");
  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  await expect(page.locator(MS)).toHaveClass(/is-collapsed/);
  expect(await anims(page)).toEqual([]);
});

test("a second fold during a slide goes on from the screen and ends where the layout puts it", async ({ page }) => {
  await seed(page, "Fold twice");
  const pre = await rects(page);

  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  await seek(page, 40);
  const mid = await rects(page);
  await page.getByRole("button", { name: "Show Manuscript" }).click();
  const held = await rects(page);
  for (const g of BELOW) expect(Math.abs(held[g].top - mid[g].top), `${g}: no jump`).toBeLessThanOrEqual(1);
  await resume(page);
  await settled(page);
  const back = await rects(page);
  for (const g of BELOW) expect(back[g].top, `${g}: ends at rest`).toBeCloseTo(pre[g].top, 0);

  // Another group's chevron, pressed while that group is still sliding.
  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  await page.getByRole("button", { name: "Hide Fragments" }).click();
  await expect(page.locator(FR)).toHaveClass(/is-collapsed/);
  await resume(page);
  await settled(page);
  expect((await rects(page)).research.top).toBeLessThan(pre.research.top);
});

test("a group that stays below the window does not slide", async ({ page }) => {
  await seed(page, "Fold off screen");
  const pre = await rects(page);
  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  await resume(page);
  await settled(page);
  const post = await rects(page);
  await page.getByRole("button", { name: "Show Manuscript" }).click();
  await resume(page);
  await settled(page);

  // A window that ends just above where Research lands: Fragments is on screen, Research never is.
  expect(pre.fragments.top).toBeLessThan(post.research.top);
  await page.setViewportSize({ width: 1280, height: Math.floor(post.research.top) - 1 });
  await page.getByRole("button", { name: "Hide Manuscript" }).click();
  expectSlide(await anims(page), ["fragments"]);
});

test("a header drag begun during the slide lands where the header is drawn", async ({ page }) => {
  await seed(page, "Fold then drag");
  const pre = await rects(page);
  await page.getByRole("button", { name: "Hide Fragments" }).click();
  // Press Research where the held slide still draws it, let the slide run out, then drag it
  // up by as far as its resting place is from Manuscript's top.
  const box = (await page.locator(`${RS} .group-title`).boundingBox())!;
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await resume(page);
  await settled(page);
  const rest = (await rects(page)).research.top;
  await page.mouse.move(x, y - (rest - pre.manuscript.top), { steps: 5 });
  await page.mouse.up();
  await expect(page.locator(".sidebar-groups > section.sidebar-group").first()).toHaveAttribute("data-group", "research");
  await resume(page); // the dropped header's own settle
  await settled(page);
  expect(await anims(page)).toEqual([]);
});
