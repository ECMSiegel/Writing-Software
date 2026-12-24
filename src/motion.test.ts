import { afterEach, describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { ANIMATABLE, EASING as MOTION_EASING, MOTION_MS, checkKeyframes, insetFromBox, play, presence, slideFrom, spacePx, staggerIn } from "./motion";

type Decl = { selector: string; prop: string; value: string };

// Every file under `dir`, however deep. A folder that does not exist yet has none.
function filesUnder(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { recursive: true, encoding: "utf8" }).map((f) => path.join(dir, f)).sort();
}

function stylesheets(): string[] {
  const files = ["src/styles.css", "src/editor/editor.css", "src/research/research.css", "src/research/citation-card.css"];
  for (const name of ["components", "organization", "app", "library", "comments", "setup", "settings", "export"]) {
    files.push(...filesUnder(`src/${name}`).filter((f) => f.endsWith(".css")));
  }
  return files;
}

// Walks the stylesheet and returns declarations whose property matches `propRe`,
// skipping every `@media (prefers-reduced-motion: reduce)` block.
function declarations(file: string, propRe: RegExp): Decl[] {
  const css = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const out: Decl[] = [];
  const stack: { header: string; skip: boolean }[] = [];
  let buf = "";
  for (const ch of css) {
    if (ch === "{") {
      const header = buf.trim();
      const skip = (stack[stack.length - 1]?.skip ?? false) || /prefers-reduced-motion\s*:\s*reduce/.test(header);
      stack.push({ header, skip });
      buf = "";
    } else if (ch === "}" || ch === ";") {
      const top = stack[stack.length - 1];
      const m = /^\s*([a-z-]+)\s*:([\s\S]*)$/i.exec(buf);
      if (top && !top.skip && m && propRe.test(m[1])) {
        out.push({ selector: top.header, prop: m[1], value: m[2].replace(/\s+/g, " ").trim() });
      }
      buf = "";
      if (ch === "}") stack.pop();
    } else buf += ch;
  }
  return out;
}

export function transitionDeclarations(file: string): Decl[] {
  return declarations(file, /^(transition(-property|-duration|-timing-function)?|animation(-[a-z-]+)?)$/);
}

const ALLOWED_PROPS = new Set(["transform", "opacity", "clip-path", "visibility"]);
// --emph-duration is the text-control emphasis rule's own alias: --duration-fast at rest, --duration-press while :active (styles.css)
const DURATION = /^var\(--(duration-(press|fast|base|morph)|emph-duration)\)$/;
const EASING = /^var\(--ease-(out|in|spring)\)$/;

// Splits a value on top-level commas (var(...) contains none, but keep it safe).
function splitList(value: string): string[] {
  return value.split(",").map((s) => s.trim());
}

describe("stylesheet motion", () => {
  const all = stylesheets().flatMap((f) => transitionDeclarations(f).map((d) => ({ ...d, file: f })));

  it("finds transitions to check", () => {
    expect(all.length).toBeGreaterThan(5);
  });

  it("(a) animates only transform, opacity, clip-path and visibility", () => {
    const bad: string[] = [];
    for (const d of all) {
      if (d.prop === "transition") {
        for (const item of splitList(d.value)) {
          const prop = item.split(" ")[0];
          if (prop !== "none" && !ALLOWED_PROPS.has(prop)) bad.push(`${d.file} ${d.selector}: ${prop}`);
        }
      } else if (d.prop === "transition-property") {
        for (const prop of splitList(d.value)) if (!ALLOWED_PROPS.has(prop)) bad.push(`${d.file} ${d.selector}: ${prop}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("(b) uses duration tokens, never literal times", () => {
    const bad: string[] = [];
    for (const d of all) {
      const parts: string[] = [];
      if (d.prop === "transition") {
        for (const item of splitList(d.value)) parts.push(...(item.match(/var\([^)]*\)|\S+/g) ?? []).slice(1, 2));
      } else if (d.prop === "transition-duration") parts.push(...splitList(d.value));
      for (const p of parts) {
        if (p === "0s" || p === "none") continue;
        if (!DURATION.test(p)) bad.push(`${d.file} ${d.selector}: ${p}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("(c) uses easing tokens (visibility may omit one)", () => {
    const bad: string[] = [];
    for (const d of all) {
      if (d.prop === "transition") {
        for (const item of splitList(d.value)) {
          const toks = item.match(/var\([^)]*\)|\S+/g) ?? [];
          if (toks[0] === "visibility" || toks[0] === "none") continue;
          if (!EASING.test(toks[2] ?? "")) bad.push(`${d.file} ${d.selector}: ${item}`);
        }
      } else if (d.prop === "transition-timing-function") {
        for (const p of splitList(d.value)) if (!EASING.test(p)) bad.push(`${d.file} ${d.selector}: ${p}`);
      }
    }
    expect(bad).toEqual([]);
  });

  it("(d) has no @keyframes or animation declarations", () => {
    for (const f of stylesheets()) expect(fs.readFileSync(f, "utf8")).not.toMatch(/@keyframes/);
    expect(all.filter((d) => d.prop.startsWith("animation"))).toEqual([]);
  });

  it("(e) :root defines the motion tokens", () => {
    const css = fs.readFileSync("src/styles.css", "utf8");
    const tokens: Record<string, string> = {
      "--duration-press": "80ms",
      "--duration-fast": "120ms",
      "--duration-base": "180ms",
      "--duration-morph": "220ms",
      "--ease-out": "cubic-bezier(0.2, 0, 0, 1)",
      "--ease-in": "cubic-bezier(0.4, 0, 1, 1)",
      "--ease-spring": "cubic-bezier(0.34, 1.4, 0.64, 1)",
    };
    for (const [name, value] of Object.entries(tokens)) {
      const m = new RegExp(`${name}:\\s*([^;]+);`).exec(css);
      expect(m?.[1].trim(), name).toBe(value);
    }
  });

  it("(f) keeps the global reduced-motion block", () => {
    const css = fs.readFileSync("src/styles.css", "utf8");
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{[^@]*transition: none !important/);
  });
});

type Stub = {
  frames: Keyframe[];
  opts: KeyframeAnimationOptions;
  playState: AnimationPlayState;
  finished: Promise<Stub>;
  finish: () => void;
  reverse: ReturnType<typeof vi.fn>;
  cancel: ReturnType<typeof vi.fn>;
};

// A fake element whose animate() records calls and returns a controllable stub.
function fakeElement() {
  const made: Stub[] = [];
  const animate = vi.fn((frames: Keyframe[], opts: KeyframeAnimationOptions) => {
    let done: (a: Stub) => void = () => {};
    const stub: Stub = {
      frames,
      opts,
      playState: "running",
      finished: new Promise<Stub>((r) => (done = r)),
      finish: () => {
        stub.playState = "finished";
        done(stub);
      },
      reverse: vi.fn(),
      cancel: vi.fn(),
    };
    made.push(stub);
    return stub;
  });
  return { el: { animate } as unknown as HTMLElement, animate, made };
}

function tokenMs(name: string): number {
  const css = fs.readFileSync("src/styles.css", "utf8");
  return Number(new RegExp(`${name}:\\s*(\\d+)ms;`).exec(css)?.[1]);
}

function tokenValue(name: string): string | undefined {
  const css = fs.readFileSync("src/styles.css", "utf8");
  return new RegExp(`${name}:\\s*([^;]+);`).exec(css)?.[1].trim();
}

describe("motion module", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("MOTION_MS matches the duration tokens and nothing exceeds 220 ms", () => {
    for (const speed of ["press", "fast", "base", "morph"] as const) {
      expect(MOTION_MS[speed], speed).toBe(tokenMs(`--duration-${speed}`));
      expect(MOTION_MS[speed]).toBeLessThanOrEqual(220);
    }
  });

  it("EASING matches the easing tokens", () => {
    expect(MOTION_EASING.out).toBe(tokenValue("--ease-out"));
    expect(MOTION_EASING.in).toBe(tokenValue("--ease-in"));
    expect(MOTION_EASING.spring).toBe(tokenValue("--ease-spring"));
  });

  it("checkKeyframes refuses layout properties and accepts the animatable ones", () => {
    for (const prop of ["width", "height", "top", "margin", "padding"]) {
      expect(() => checkKeyframes([{ [prop]: "1px" }]), prop).toThrow(`Not animatable: ${prop}`);
    }
    expect(ANIMATABLE).toEqual(["transform", "opacity", "clipPath"]);
    expect(() =>
      checkKeyframes([
        { transform: "none", opacity: 1, clipPath: "inset(0)", offset: 0, easing: "linear", composite: "replace" },
      ]),
    ).not.toThrow();
  });

  it("play creates no animation under reduced motion", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const { el, animate } = fakeElement();
    expect(play(el, [{ opacity: 0 }, { opacity: 1 }], { speed: "fast", easing: "out" })).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it("play uses token duration and easing and no forwards fill unless asked", () => {
    const { el, made } = fakeElement();
    play(el, [{ opacity: 0 }, { opacity: 1 }], { speed: "base", easing: "out" });
    expect(made[0].opts).toMatchObject({ duration: 180, easing: MOTION_EASING.out });
    expect(made[0].opts.fill).not.toBe("forwards");
  });

  it("presence.hide() during a running show reverses that same animation", async () => {
    const { el, animate, made } = fakeElement();
    const p = presence(el, { opacity: 0, transform: "scale(0.98)" });
    p.show();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(made[0].frames).toEqual([
      { opacity: 0, transform: "scale(0.98)" },
      { opacity: 1, transform: "none" },
    ]);
    const hidden = p.hide();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(made[0].reverse).toHaveBeenCalledTimes(1);
    made[0].finish();
    await expect(hidden).resolves.toBe(true);
  });

  it("presence.show() during a running hide reverses it and the hide resolves false", async () => {
    const { el, animate, made } = fakeElement();
    const p = presence(el, { clipPath: "inset(0 0 100% 0)" });
    const hidden = p.hide();
    expect(made[0].frames).toEqual([{ clipPath: "inset(0)" }, { clipPath: "inset(0 0 100% 0)" }]);
    expect(made[0].opts.fill).toBe("forwards");
    p.show();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(made[0].reverse).toHaveBeenCalledTimes(1);
    await expect(hidden).resolves.toBe(false);
  });

  it("presence.hide() resolves true at once under reduced motion", async () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const { el, animate } = fakeElement();
    await expect(presence(el, { opacity: 0 }).hide()).resolves.toBe(true);
    expect(animate).not.toHaveBeenCalled();
  });

  it("staggerIn delays items by 15 ms capped at six steps and moves only transform", () => {
    const { el, made } = fakeElement();
    staggerIn(Array.from({ length: 8 }, () => el));
    expect(made.map((a) => a.opts.delay)).toEqual([0, 15, 30, 45, 60, 75, 90, 90]);
    for (const a of made) {
      expect(a.opts).toMatchObject({ duration: 120, easing: MOTION_EASING.out });
      for (const frame of a.frames) expect(Object.keys(frame)).toEqual(["transform"]);
    }
  });

  it("usePresence asks `animate` once per opening or closing, and a change that does not move is instant", async () => {
    // The hook is run by hand, as React runs it: a state set during render renders again, and a layout
    // effect runs again (after its cleanup) only when its dependencies changed.
    let cells: any[] = [];
    let at = 0;
    let again = false;
    let effects: { i: number; run: () => unknown; deps: unknown[] }[] = [];
    vi.resetModules();
    vi.doMock("react", () => ({
      useState: (first: any) => {
        const i = at++;
        if (!(i in cells)) cells[i] = typeof first === "function" ? first() : first;
        return [cells[i], (next: unknown) => {
          cells[i] = next;
          again = true;
        }];
      },
      useRef: (first: unknown) => (cells[at++] ??= { current: first }),
      useLayoutEffect: (run: () => unknown, deps: unknown[]) => void effects.push({ i: at++, run, deps }),
    }));
    const { usePresence } = await import("./motion");
    vi.doUnmock("react");

    let asked = 0;
    const yes = () => (asked++, true);
    const no = () => (asked++, false);
    const mount = () => {
      cells = [];
      const fake = fakeElement();
      const ref = { current: fake.el };
      const render = (open: boolean, animate?: () => boolean): { mounted: boolean; closing: boolean } => {
        let out: { mounted: boolean; closing: boolean };
        do {
          again = false;
          at = 0;
          effects = [];
          out = usePresence(open, ref, { opacity: 0 }, animate && { animate });
        } while (again);
        for (const { i, run, deps } of effects) {
          const old = cells[i];
          if (old && deps.every((d, n) => Object.is(d, old.deps[n]))) continue;
          old?.cleanup?.();
          cells[i] = { deps, cleanup: run() };
        }
        return again ? render(open, animate) : out;
      };
      return { ...fake, render };
    };
    const shown = { mounted: true, closing: false };
    const gone = { mounted: false, closing: false };

    // Opened and closed without movement: there at once, gone at once.
    const instant = mount();
    expect(instant.render(false, no)).toEqual(gone);
    expect(instant.render(true, no)).toEqual(shown);
    expect(instant.render(false, no)).toEqual(gone);
    expect(instant.animate).not.toHaveBeenCalled();

    // Opened by a pointer, closed by a key: the running arrival is dropped.
    const thenKey = mount();
    thenKey.render(false, yes);
    expect(thenKey.render(true, yes)).toEqual(shown);
    expect(thenKey.render(false, no)).toEqual(gone);
    expect(thenKey.animate).toHaveBeenCalledTimes(1);
    expect(thenKey.made[0].cancel).toHaveBeenCalled();

    // Opened by a key, closed by a pointer: it still fades out, and a render in between does not ask again.
    const thenPointer = mount();
    thenPointer.render(false, no);
    expect(thenPointer.render(true, no)).toEqual(shown);
    asked = 0;
    expect(thenPointer.render(false, yes)).toEqual({ mounted: true, closing: true });
    expect(thenPointer.render(false, no)).toEqual({ mounted: true, closing: true });
    expect(asked).toBe(1);
    expect(thenPointer.animate).toHaveBeenCalledTimes(1);
    expect(thenPointer.made[0].frames).toEqual([{ opacity: 1 }, { opacity: 0 }]);
    thenPointer.made[0].finish();
    await thenPointer.made[0].finished;
    await Promise.resolve();
    expect(thenPointer.render(false, no)).toEqual(gone);

    // Without `animate` everything moves, as before.
    const plain = mount();
    plain.render(false);
    plain.render(true);
    expect(plain.render(false)).toEqual({ mounted: true, closing: true });
    expect(plain.made[0].reverse).toHaveBeenCalledTimes(1);
  });

  // A fake element that has already moved: its settled box is at `left`, `top`.
  function movedElement(left: number, top: number, onRead: () => void = () => {}) {
    const fake = fakeElement();
    Object.assign(fake.el, {
      getBoundingClientRect: () => {
        onRead();
        return { left, top };
      },
    });
    return fake;
  }
  const at = (left: number, top: number) => ({ left, top }) as DOMRect;

  it("slideFrom moves from the old place to none, adding to the element's own transform", () => {
    const { el, made } = movedElement(10, 20);
    expect(slideFrom(el, at(30, 5))).toBe(made[0]);
    expect(made[0].frames).toEqual([{ transform: "translate(20px, -15px)" }, { transform: "none" }]);
    expect(made[0].opts).toMatchObject({ duration: 120, easing: MOTION_EASING.out, composite: "add" });
    slideFrom(el, at(10, 60), { speed: "base" });
    expect(made[1].opts).toMatchObject({ duration: 180 });
  });

  it("slideFrom skips a move under 1 px", () => {
    const { el, animate } = movedElement(10, 20);
    expect(slideFrom(el, at(10.9, 19.1))).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    expect(slideFrom(el, at(11, 20))).not.toBeNull();
  });

  it("slideFrom does nothing under reduced motion", () => {
    vi.stubGlobal("window", { matchMedia: () => ({ matches: true }) });
    const { el, animate } = movedElement(10, 20);
    expect(slideFrom(el, at(30, 50))).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it("slideFrom cancels the element's earlier slide before reading where it now is", () => {
    const cancelledAtRead: number[] = [];
    const { el, made } = movedElement(10, 20, () => {
      if (made[0]) cancelledAtRead.push(made[0].cancel.mock.calls.length);
    });
    slideFrom(el, at(30, 50));
    slideFrom(el, at(40, 60));
    expect(cancelledAtRead).toEqual([1]);
    expect(made[1].cancel).not.toHaveBeenCalled();
    // A move too small to slide still ends the slide that was running.
    slideFrom(el, at(10, 20));
    expect(made[1].cancel).toHaveBeenCalledTimes(1);
  });

  it("spacePx without a document matches the six --space tokens", () => {
    for (const n of [1, 2, 3, 4, 5, 6] as const) {
      expect(`${spacePx(n)}px`, `--space-${n}`).toBe(tokenValue(`--space-${n}`));
    }
  });

  it("spacePx reads the token on the element or the root, and falls back when it is empty", () => {
    const root = {} as Element;
    const scoped = {} as Element;
    vi.stubGlobal("document", { documentElement: root });
    vi.stubGlobal("getComputedStyle", (el: Element) => ({
      getPropertyValue: (name: string) => (name !== "--space-3" ? "" : el === scoped ? " 20px" : " 10px"),
    }));
    expect(spacePx(3)).toBe(10);
    expect(spacePx(3, scoped)).toBe(20);
    expect(spacePx(4)).toBe(16);
  });

  it("insetFromBox equals the old string", () => {
    expect(insetFromBox({ x: 3, y: 5, w: 100, h: 30 })).toBe("inset(5px calc(100% - 103px) calc(100% - 35px) 3px)");
  });
});

// Motion belongs to src/motion.ts. These read every source file that is not a test.
describe("script motion", () => {
  const sources = filesUnder("src")
    .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
    .map((file) => ({ file, text: fs.readFileSync(file, "utf8") }));

  const GUARDS = {
    animate: { pattern: /\.animate\(/g, only: "src/motion.ts" },
    smooth: { pattern: /"smooth"/g, only: "src/research/useResearchRail.ts" },
    styleTransition: { pattern: /style\.transition/g, only: null },
    translatePx: { pattern: /translate[XY]?\(\s*-?\d+px/g, only: null },
  };

  // Found when the guards were written; each goes with the card that rewrites its file.
  const KNOWN: { file: string; guard: keyof typeof GUARDS }[] = [
    { file: "src/app/ReadSectionNav.tsx", guard: "smooth" }, // goes with the Read page (I7)
  ];

  function offences(guard: keyof typeof GUARDS): string[] {
    const { pattern, only } = GUARDS[guard];
    return sources
      .filter(({ file }) => file !== only && !KNOWN.some((k) => k.file === file && k.guard === guard))
      .flatMap(({ file, text }) => [...text.matchAll(pattern)].map((m) => `${file}:${text.slice(0, m.index).split("\n").length}`));
  }

  it("reads the source files", () => {
    expect(sources.map((s) => s.file)).toContain("src/motion.ts");
    expect(sources.length).toBeGreaterThan(100);
  });
  it("(a) calls .animate( only in motion.ts", () => expect(offences("animate")).toEqual([]));
  it('(b) says "smooth" only in useResearchRail.ts', () => expect(offences("smooth")).toEqual([]));
  it("(c) sets no style.transition", () => expect(offences("styleTransition")).toEqual([]));
  it("(d) types no translate distance in px", () => expect(offences("translatePx")).toEqual([]));
});
