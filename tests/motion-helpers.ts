import { type Page } from "@playwright/test";

// Properties an animation in this app may touch (docs/design-system.md, Motion).
export const ALLOWED = ["transform", "opacity", "clipPath", "clip-path", "visibility"];

declare global {
  interface Window {
    __animatedProperties: () => string[];
    __motionSamples: { props: string[]; count: number }[];
    __motionStopAt: number;
    __motionDone: boolean;
    __ran: string[];
  }
}

// Installed in every page: what each running animation animates.
export async function installProbe(page: Page) {
  await page.addInitScript(() => {
    window.__animatedProperties = () =>
      document.getAnimations().flatMap((a) => {
        if (a instanceof CSSTransition) return [a.transitionProperty];
        const effect = a.effect as KeyframeEffect | null;
        return (effect?.getKeyframes() ?? []).flatMap((frame) =>
          Object.keys(frame).filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k)),
        );
      });
  });
}

export async function animatedProperties(page: Page): Promise<string[]> {
  return page.evaluate(() => window.__animatedProperties());
}

/** The watched transitions started since the last call, after two frames have been drawn. */
export async function ran(page: Page) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(r, 0)))));
  return page.evaluate(() => window.__ran.splice(0));
}

export async function quiet(page: Page) {
  await page.waitForFunction(() => document.getAnimations().length === 0);
  await ran(page);
}

// Samples every animation frame from now until 300 ms after `act` has run.
export async function sampleDuring(page: Page, act: () => Promise<void>) {
  await page.evaluate(() => {
    window.__motionSamples = [];
    window.__motionStopAt = Infinity;
    window.__motionDone = false;
    const tick = () => {
      window.__motionSamples.push({
        props: window.__animatedProperties(),
        count: document.getAnimations().length,
      });
      if (performance.now() < window.__motionStopAt) requestAnimationFrame(tick);
      else window.__motionDone = true;
    };
    requestAnimationFrame(tick);
  });
  await act();
  await page.evaluate(() => (window.__motionStopAt = performance.now() + 300));
  await page.waitForFunction(() => window.__motionDone);
  return page.evaluate(() => window.__motionSamples);
}

export type Anim = { target: string; props: string[]; duration: number; delay: number; first: Keyframe; all: string[] };

// Records every script animation (once) until 600 ms after `act`, its target named by the first of `names`
// ([selector, label]) that it matches.
export async function watch(page: Page, names: [string, string][], act: () => Promise<void>): Promise<Anim[]> {
  await page.evaluate((names) => {
    const w = window as unknown as Record<string, any>;
    const seen = new Map<Animation, any>();
    const name = (t: Element | null) => {
      if (!t) return "none";
      const known = names.find(([selector]) => t.matches(selector));
      return known ? known[1] : "other:" + t.tagName.toLowerCase() + "." + String((t as HTMLElement).className).slice(0, 40);
    };
    w.__watch = { seen, stop: performance.now() + 1e9 };
    const tick = () => {
      for (const a of document.getAnimations()) {
        const effect = a.effect as KeyframeEffect | null;
        // CSS transitions (hover, press) are the app's own; only script animations count.
        if (!effect || seen.has(a) || a instanceof CSSTransition || a instanceof CSSAnimation) continue;
        const frames = effect.getKeyframes();
        seen.set(a, {
          target: name(effect.target as Element | null),
          props: frames.flatMap((f) => Object.keys(f).filter((k) => !["offset", "easing", "composite", "computedOffset"].includes(k))),
          duration: Number(effect.getTiming().duration),
          delay: Number(effect.getTiming().delay),
          first: frames[0],
          all: frames.map((f) => String(f.transform)),
        });
      }
      if (performance.now() < w.__watch.stop) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, names);
  await act();
  await page.waitForTimeout(600);
  return page.evaluate(() => {
    const w = window as unknown as Record<string, any>;
    w.__watch.stop = 0;
    return [...w.__watch.seen.values()];
  });
}
