// For the reference pictures (tests/w07-*.spec.ts and both surface-pictures.spec.ts), which only run with W07_BASELINE=1.
// `chordOf` is for any spec.
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { appendFileSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { loadSurfaces, type LookSurface } from "../look-surfaces/types";
import { settle } from "./galleryStates";
import { addSources } from "./research";

/** The day and hour on which the 0.7.0 pictures were taken: the Projects page prints the day. */
const PICTURE_DAY = new Date(2026, 11, 22, 18, 36).getTime();

/** The page's clock starts on the picture day and runs on from there. Call it before the first page opens. */
export async function atPictureDay(context: BrowserContext) {
  await context.addInitScript((shift) => {
    globalThis.Date = new Proxy(Date, {
      construct: (Real, args) => (args.length ? Reflect.construct(Real, args) : new Real(Real.now() + shift)),
      apply: (Real) => new Real(Real.now() + shift).toString(),
      get: (Real, key) => (key === "now" ? () => Real.now() + shift : Reflect.get(Real, key)),
    });
  }, PICTURE_DAY - Date.now());
}

/** The stored settings of a scene in the look `id`, on top of the old Blank that playwright.config.ts seeds for the others. */
export const lookSettings = (id: string) => ({
  "folio.workspace.settings": JSON.stringify({
    ...(process.env.PW_NO_SEED === "1" ? {} : JSON.parse(readFileSync("tests/fixtures/old-blank.json", "utf8"))),
    "look.id": id,
  }),
});

const SHOTS = [
  { width: 2560, height: 1415, scheme: "light", palette: "plain" },
  { width: 2560, height: 1415, scheme: "dark", palette: "plain" },
  { width: 1440, height: 900, scheme: "light", palette: "color" },
  { width: 1440, height: 900, scheme: "dark", palette: "color" },
] as const;

async function still(page: Page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running" && !a.pending));
  await page.waitForTimeout(250);
}

/** Which file each surface comes from, for the manifest. */
async function filesOf(folder: string): Promise<Map<string, string>> {
  const from = new Map<string, string>();
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".ts") && name !== "types.ts"))
    for (const { name } of (await import(pathToFileURL(path.resolve(folder, file)).href)).default as LookSurface[]) from.set(name, file);
  return from;
}

/**
 * One test for each surface of the folder: four pictures and four lines of manifest.jsonl in its own output folder.
 * A surface that does not open fails its test.
 */
export async function surfacePictures(folder: string) {
  const surfaces = await loadSurfaces(folder);
  const files = await filesOf(folder);

  test.describe("surface pictures", () => {
    test.describe.configure({ mode: "parallel" });
    test.skip(!process.env.W07_BASELINE, "reference pictures: run with W07_BASELINE=1");
    for (const surface of surfaces)
      test(`pictures: ${surface.name}`, async ({ browser }, testInfo) => {
        test.setTimeout(6 * 60_000);
        for (const { width, height, scheme, palette } of SHOTS) {
          const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: "reduce" });
          await atPictureDay(context);
          await context.addInitScript((value) => localStorage.setItem("folio.workspace.appearance", value), JSON.stringify({ palette }));
          const page = await context.newPage();
          await surface.open(page);
          // Black & White leaves the attribute off.
          await expect.poll(() => page.evaluate(() => document.documentElement.dataset.palette ?? "plain")).toBe(palette);
          await still(page);
          const file = `${surface.name.replace(/[^A-Za-z0-9]+/g, "-")}-${width}x${height}-${scheme}.png`;
          await page.screenshot({ path: testInfo.outputPath(file) });
          const line = { surface: surface.name, surfaceFile: files.get(surface.name), size: `${width}x${height}`, scheme, palette, file };
          appendFileSync(testInfo.outputPath("manifest.jsonl"), JSON.stringify(line) + "\n");
          await context.close();
        }
      });
  });
}

/** The Color palette, stored. */
export const COLOR_PALETTE = {
  "folio.workspace.appearance": JSON.stringify({ theme: "system", palette: "color", sections: { manuscript: "blue", fragments: "green", research: "orange" } }),
};

/** An action's default chord, read from its definition (src/actions/defs/view.ts). */
export function chordOf(id: string): string {
  const defs = readFileSync("src/actions/defs/view.ts", "utf8");
  const m = new RegExp(`id: "${id}",[\\s\\S]*?defaultChord: \\{ ([^}]*)\\}`).exec(defs)!;
  const key = /key: "([^"]+)"/.exec(m[1])![1];
  const mods = [/meta: true/.test(m[1]) && "ControlOrMeta", /alt: true/.test(m[1]) && "Alt", /shift: true/.test(m[1]) && "Shift"].filter(Boolean);
  return [...mods, key.length === 1 ? key.toUpperCase() : key].join("+");
}

/** Adds `count` numbered books (Research open) and waits for the import's notice to go. */
export async function importSources(page: Page, count: number) {
  await addSources(page, count);
  await expect(page.getByText("Selected sources added.")).toHaveCount(0, { timeout: 20_000 });
}

/** Puts a sidebar revealed over a narrow window away; says whether one was out. The pointer stays at the right middle. */
export async function putSidebarAway(page: Page) {
  const overlay = page.locator(".sidebar-shell.is-overlay.is-revealed");
  if ((await overlay.count()) === 0) return false;
  const size = page.viewportSize()!;
  await page.mouse.move(size.width - 8, size.height / 2);
  await expect
    .poll(async () => {
      if ((await overlay.count()) > 0) await page.keyboard.press("Escape");
      return overlay.count();
    })
    .toBe(0);
  return true;
}

/** Fonts, images, any PDF page and the layout (the boxes `boxes` selects) have all stopped changing. */
export async function ready(page: Page, boxes: string) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => Array.from(document.images).every((img) => img.complete));
  if (await page.locator(".pdf-page").count()) {
    await page.waitForFunction(() => {
      const draws = document.querySelectorAll(".pdf-page-draw canvas");
      return draws.length > 0 && Array.from(draws).every((c) => (c as HTMLCanvasElement).width > 0);
    });
  }
  await settle(page);
  // The layout is stable when two frames in a row see the same boxes.
  await page.waitForFunction(
    (boxes) =>
      new Promise<boolean>((resolve) => {
        const key = () =>
          Array.from(document.querySelectorAll(boxes))
            .map((el) => {
              const r = el.getBoundingClientRect();
              return [r.x, r.y, r.width, r.height].map(Math.round).join(",");
            })
            .join("|");
        const a = key();
        requestAnimationFrame(() => requestAnimationFrame(() => resolve(a === key())));
      }),
    boxes,
    { timeout: 10_000 },
  );
}

/** The part of a picture's setup that is read from the page: the look and the saved widths and shares. */
export const readSetup = (page: Page) =>
  page.evaluate(() => {
    const html = document.documentElement;
    const parse = (key: string): unknown => {
      try {
        return JSON.parse(localStorage.getItem(key) ?? "null");
      } catch {
        return null;
      }
    };
    // Only the saved widths and shares, by name and without ids, so two runs of the same tree store the same setup.
    const sidebar = parse("folio.workspace.sidebar") as { width?: unknown; pinned?: unknown; floating?: unknown } | null;
    const splits: { kinds: unknown[]; focused: unknown; ratios: unknown }[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)!;
      if (!key.startsWith("personal-word.split.")) continue;
      const split = parse(key) as { panes?: { kind?: unknown }[]; focused?: unknown; ratios?: unknown } | null;
      if (split) splits.push({ kinds: (split.panes ?? []).map((pane) => pane.kind), focused: split.focused, ratios: split.ratios });
    }
    splits.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return {
      appearance: { dataset: { ...html.dataset }, className: html.className, colorScheme: matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light" },
      interfaceFont: getComputedStyle(document.body).getPropertyValue("--ui-font").trim() || getComputedStyle(document.body).fontFamily,
      savedWidthsAndShares: {
        sidebar: sidebar ? { width: sidebar.width, pinned: sidebar.pinned, floating: sidebar.floating } : null,
        researchPanelWidth: parse("personal-word.asidePanelWidth"),
        splits,
      },
    };
  });

/**
 * What a picture measured: the focused element, where the `selectors` boxes stand and what scrolls. With `ownText`, a
 * focused element with no label, name or id is told by its own words.
 */
export const observationsOf = (page: Page, selectors: string[], ownText = false) =>
  page.evaluate(
    ({ selectors, ownText }) => {
      const describe = (el: Element | null) => {
        if (!el) return null;
        const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
        const label = el.getAttribute("aria-label");
        return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${label ? `[${label}]` : ""}`;
      };
      // The focused element also says which field it is: its label text, else its name, else its id.
      const describeFocus = (el: Element | null) => {
        const base = describe(el);
        if (!el || !base || el.getAttribute("aria-label")) return base;
        const labels = (el as HTMLInputElement).labels;
        const labelledBy = (el.getAttribute("aria-labelledby") ?? "")
          .split(/\s+/)
          .map((id) => (id ? document.getElementById(id)?.textContent?.trim() : ""))
          .filter(Boolean)
          .join(" ");
        const text = labels?.[0]?.textContent?.trim() || labelledBy;
        if (text) return `${base}{label: ${text.slice(0, 40)}}`;
        const name = el.getAttribute("name");
        if (name) return `${base}{name: ${name}}`;
        if (el.id) return `${base}{id: ${el.id}}`;
        const own = ownText ? (el.textContent ?? "").replace(/\s+/g, " ").trim() : "";
        return own ? `${base}{text: ${own.slice(0, 40)}}` : base;
      };
      const rect = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) };
      };
      const bounds: Record<string, unknown[]> = {};
      const clipped: string[] = [];
      for (const sel of selectors) {
        const list = Array.from(document.querySelectorAll(sel)).map((el) => {
          const r = rect(el);
          if (r.width > 0 && (r.x < 0 || r.y < 0 || r.x + r.width > innerWidth + 1 || r.y + r.height > innerHeight + 1)) clipped.push(sel);
          return r;
        });
        if (list.length) bounds[sel] = list;
      }
      const scrollers = Array.from(document.querySelectorAll<HTMLElement>("*"))
        .filter((el) => el.scrollHeight > el.clientHeight + 1 && /(auto|scroll)/.test(getComputedStyle(el).overflowY))
        .slice(0, 40)
        .map((el) => ({ el: describe(el), scrollTop: el.scrollTop, scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
      const panes = Array.from(document.querySelectorAll(".split-pane")).map((el) => el.getBoundingClientRect().width);
      const paneTotal = panes.reduce((a, b) => a + b, 0);
      const paper = document.querySelector(".editor-paper");
      return {
        activeElement: describeFocus(document.activeElement),
        bounds,
        clippedOutsideWindow: Array.from(new Set(clipped)),
        documentScrolls: { x: document.documentElement.scrollWidth > innerWidth + 1, y: document.documentElement.scrollHeight > innerHeight + 1 },
        paperZoom: paper ? getComputedStyle(paper).zoom : null,
        dividerShares: paneTotal ? panes.map((w) => Math.round((w / paneTotal) * 1000) / 1000) : [],
        scrollers,
      };
    },
    { selectors, ownText },
  );
