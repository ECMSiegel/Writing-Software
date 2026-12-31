import { useLayoutEffect, useRef, useState, type RefObject } from "react";

// The one motion engine (docs/design-system.md, Motion). Web Animations only;
// values mirror the `--duration-*` and `--ease-*` tokens in src/styles.css.
// No top-level window access: this module must import in Node.

export const MOTION_MS = { press: 80, fast: 120, base: 180, morph: 220 } as const;
export type MotionSpeed = keyof typeof MOTION_MS;

export const EASING = {
  out: "cubic-bezier(0.2, 0, 0, 1)",
  in: "cubic-bezier(0.4, 0, 1, 1)",
  spring: "cubic-bezier(0.34, 1.4, 0.64, 1)",
} as const;
export type MotionEasing = keyof typeof EASING;

export const ANIMATABLE = ["transform", "opacity", "clipPath"] as const;

const FRAME_KEYS = new Set<string>([...ANIMATABLE, "offset", "easing", "composite"]);

export function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

export function checkKeyframes(frames: Keyframe[]): void {
  for (const frame of frames) {
    for (const key of Object.keys(frame)) {
      if (!FRAME_KEYS.has(key)) throw new Error(`Not animatable: ${key}`);
    }
  }
}

export function play(
  el: Element,
  frames: Keyframe[],
  opts: { speed: MotionSpeed; easing: MotionEasing; delay?: number; fill?: FillMode; composite?: CompositeOperation },
): Animation | null {
  checkKeyframes(frames);
  if (prefersReducedMotion()) return null;
  return el.animate(frames, {
    duration: MOTION_MS[opts.speed],
    easing: EASING[opts.easing],
    delay: opts.delay ?? 0,
    fill: opts.fill ?? "none",
    composite: opts.composite ?? "replace",
  });
}

// --space-1 to --space-6 in px, for when there is no document to read them from.
const SPACE_PX = [4, 8, 12, 16, 24, 32] as const;

// The one way a distance in motion is read: `--space-n` on `el`, or the root, in px.
export function spacePx(n: 1 | 2 | 3 | 4 | 5 | 6, el?: Element): number {
  if (typeof document !== "undefined") {
    const value = parseFloat(getComputedStyle(el ?? document.documentElement).getPropertyValue(`--space-${n}`));
    if (Number.isFinite(value)) return value;
  }
  return SPACE_PX[n - 1];
}

// The corners of a moving clip-path: those of a menu in the Rounded style (src/looks/style.css), nothing in Square.
export function clipCorners(): string {
  if (typeof document === "undefined") return "";
  const radius = getComputedStyle(document.documentElement).getPropertyValue("--radius-surface").trim();
  return parseFloat(radius) > 0 ? ` round ${radius}` : "";
}

// A clip-path that shows only the box at `x`, `y`, `w` by `h` inside its own element.
export function insetFromBox(b: { x: number; y: number; w: number; h: number }): string {
  return `inset(${b.y}px calc(100% - ${b.x + b.w}px) calc(100% - ${b.y + b.h}px) ${b.x}px${clipCorners()})`;
}

const slides = new WeakMap<Element, Animation>();

// Slides an element from where it was (`before`) to where it now is.
export function slideFrom(el: Element, before: DOMRect, opts?: { speed?: MotionSpeed }): Animation | null {
  // An earlier slide goes first, so the box read below is the settled one.
  slides.get(el)?.cancel();
  slides.delete(el);
  const now = el.getBoundingClientRect();
  const dx = before.left - now.left;
  const dy = before.top - now.top;
  if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return null;
  const anim = play(el, [{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
    speed: opts?.speed ?? "fast",
    easing: "out",
    composite: "add",
  });
  if (anim) slides.set(el, anim);
  return anim;
}

export type Presence = { show(): void; hide(): Promise<boolean>; cancel(): void };

const REST: Record<string, string | number> = { transform: "none", opacity: 1, clipPath: "inset(0)" };

function restFor(hidden: Keyframe): Keyframe {
  const rest: Keyframe = {};
  for (const key of Object.keys(hidden)) if (key in REST) rest[key] = REST[key];
  return rest;
}

export function presence(
  el: HTMLElement,
  hidden: Keyframe,
  opts?: { showSpeed?: MotionSpeed; hideSpeed?: MotionSpeed; showEasing?: MotionEasing; hideEasing?: MotionEasing },
): Presence {
  const rest = restFor(hidden);
  let anim: Animation | null = null;
  let direction: "show" | "hide" | null = null;
  let generation = 0;
  let pending: Promise<boolean> | null = null;
  let settle: ((done: boolean) => void) | null = null;

  const resolveHide = (done: boolean) => {
    const s = settle;
    settle = null;
    pending = null;
    s?.(done);
  };

  // Each start or reversal is a new generation; a finish only counts for the
  // generation that is current when it arrives.
  const watch = (a: Animation) => {
    const gen = ++generation;
    a.finished.then(
      () => {
        if (gen !== generation || anim !== a) return;
        if (direction === "hide") resolveHide(true);
        else {
          a.cancel();
          anim = null;
          direction = null;
        }
      },
      () => {},
    );
  };

  const reverseTo = (to: "show" | "hide") => {
    const a = anim!;
    // A reversed show runs back to offset 0 (hidden): hold it there until unmount.
    if (to === "hide") a.effect?.updateTiming({ fill: "both" });
    a.reverse();
    direction = to;
    watch(a);
  };

  return {
    show() {
      if (anim && direction === "hide") {
        resolveHide(false);
        const live = anim.playState === "running" || anim.pending;
        if (live && !prefersReducedMotion()) {
          // Continue from the current frame.
          reverseTo("show");
          return;
        }
        // A finished hide only holds its last frame: drop it and enter afresh.
        anim.cancel();
        anim = null;
        direction = null;
      }
      if (anim) return; // already showing
      const a = play(el, [hidden, rest], {
        speed: opts?.showSpeed ?? "base",
        easing: opts?.showEasing ?? "out",
      });
      if (!a) return;
      anim = a;
      direction = "show";
      watch(a);
    },
    hide() {
      if (direction === "hide" && anim) {
        return pending ?? Promise.resolve(true);
      }
      if (prefersReducedMotion()) {
        anim?.cancel();
        anim = null;
        direction = null;
        return Promise.resolve(true);
      }
      pending = new Promise<boolean>((resolve) => (settle = resolve));
      const result = pending;
      if (anim && direction === "show") {
        reverseTo("hide");
        return result;
      }
      const a = play(el, [rest, hidden], {
        speed: opts?.hideSpeed ?? "fast",
        easing: opts?.hideEasing ?? "in",
        fill: "forwards",
      });
      if (!a) {
        resolveHide(true);
        return result;
      }
      anim = a;
      direction = "hide";
      watch(a);
      return result;
    },
    cancel() {
      generation++;
      anim?.cancel();
      anim = null;
      direction = null;
      resolveHide(false);
    },
  };
}

export function usePresence(
  open: boolean,
  ref: RefObject<HTMLElement | null>,
  hidden: Keyframe | (() => Keyframe),
  opts?: Parameters<typeof presence>[2] & { animate?: () => boolean },
): { mounted: boolean; closing: boolean } {
  const reduced = prefersReducedMotion();
  const [exiting, setExiting] = useState(false);
  const [prevOpen, setPrevOpen] = useState(open);
  // Asked once for each opening or closing (`animate` says whether this one moves), then held.
  const [animates, setAnimates] = useState(() => opts?.animate?.() ?? true);
  // Derived during render so the closing render still mounts the element.
  if (open !== prevOpen) {
    const next = opts?.animate?.() ?? true;
    setPrevOpen(open);
    setAnimates(next);
    setExiting(!open && !reduced && next);
  }
  // A change that does not move is handled exactly as under Reduce Motion.
  const still = reduced || !animates;
  const ctl = useRef<{ el: HTMLElement; p: Presence; hiding: boolean } | null>(null);
  const latest = useRef({ hidden, opts });
  latest.current = { hidden, opts };

  useLayoutEffect(() => {
    if (still) {
      ctl.current?.p.cancel();
      ctl.current = null;
      return;
    }
    const el = ref.current;
    if (open) {
      if (!el) return;
      // A fresh controller per opening (so a function `hidden` is re-read),
      // except while a hide is in flight: that one must be reversed.
      if (!ctl.current || ctl.current.el !== el || !ctl.current.hiding) {
        ctl.current?.p.cancel();
        const h = latest.current.hidden;
        ctl.current = { el, p: presence(el, typeof h === "function" ? h() : h, latest.current.opts), hiding: false };
      }
      ctl.current.hiding = false;
      ctl.current.p.show();
      return;
    }
    if (!exiting) return;
    // An opening that did not move left no controller: a closing that does needs one.
    if (!ctl.current && el && latest.current.opts?.animate) {
      const h = latest.current.hidden;
      ctl.current = { el, p: presence(el, typeof h === "function" ? h() : h, latest.current.opts), hiding: false };
    }
    const c = ctl.current;
    if (!c || !el || c.el !== el) {
      setExiting(false);
      return;
    }
    let live = true;
    c.hiding = true;
    c.p.hide().then((done) => {
      if (!live || !done) return;
      c.hiding = false;
      setExiting(false);
    });
    return () => {
      live = false;
    };
  }, [open, exiting, still, ref]);

  useLayoutEffect(
    () => () => {
      ctl.current?.p.cancel();
      ctl.current = null;
    },
    [],
  );

  if (still) return { mounted: open, closing: false };
  return { mounted: open || exiting, closing: !open && exiting };
}

export function staggerIn(items: HTMLElement[]): void {
  const rise = spacePx(1);
  items.forEach((item, i) => {
    // fill "backwards" holds the first frame during the delay (no jump); never opacity.
    play(item, [{ transform: `translateY(${-rise}px)` }, { transform: "none" }], {
      speed: "fast",
      easing: "out",
      delay: Math.min(i, 6) * 15,
      fill: "backwards",
    });
  });
}
