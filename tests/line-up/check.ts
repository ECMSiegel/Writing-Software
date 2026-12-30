// The line-up check (rule 21 of the interface checklist, docs/design-system.md): in every window everything that can be
// seen stands on one of the window's named lines. It looks at all there is, not at a list of what somebody thought of:
// what stands off the lines fails unless `windows.ts` names it with its reason, and a window it does not know fails too.
import type { Page } from "@playwright/test";

/** The edge of the padding box of every match, or its middle. Matches that disagree are a fault, unless the line is `many`
 *  (columns, steps of an outline). `plus` is any CSS length, taken from the `of` element, so it may name that element's own tokens. */
export type Line = { name: string; of: string; side: "left" | "right" | "middle"; plus?: string; many?: true };
export type WindowLines = {
  name: string;
  /** The window itself. The left and right edge of its padding box are lines of every window. */
  is: string;
  lines?: Line[];
  /** Rows that stand at the right edge with nothing at the left, such as the buttons at the foot of a dialog. */
  trailing?: string[];
  /** Boxes as wide as their contents: one edge on a line is enough, and why. */
  oneEdge?: { item: string; why: string }[];
  /** What stands off the lines on purpose, and why. */
  off?: { item: string; why: string }[];
};

/** What counts as a window. One that `windows` does not name is reported. */
export const FRAMES =
  'dialog, [role="dialog"], [role="menu"], [role="listbox"], [role="toolbar"], [role="complementary"], aside, main.library, header.topbar, footer.pane-footer, nav.project-tabs, .popover, .pdf-toolbar, .notice, .find-bar, .contents-page, .bibliography-page';

/** Every fault of every window on the screen now. An empty list is a pass. */
export async function lineUp(page: Page, windows: WindowLines[]): Promise<string[]> {
  await page.waitForFunction(() => document.getAnimations().every((a) => a.playState !== "running"));
  const unexplained = windows.flatMap((w) => [...(w.oneEdge ?? []), ...(w.off ?? [])].filter(({ why }) => !why.trim()).map(({ item }) => `${w.name}: ${item} is let off with no reason`));
  return unexplained.concat(await page.evaluate(({ windows, FRAMES }) => {
    type Rect = { left: number; right: number; top: number; bottom: number };
    type Thing = { el: Element; what: string; kind: "field" | "control" | "mark" | "text" | "rule" | "card"; left: number; right: number; mid: number; high: number; ons: Rect[]; nexts: Rect[]; cards: Rect[] };
    const problems: string[] = [];
    const shown = (el: Element) => (el as HTMLElement).checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !el.closest(".visually-hidden, .editor-paper, .ProseMirror");
    const who = (el: Element) => {
      const words = (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().replace(/\s+/g, " ").slice(0, 32);
      const cls = [...el.classList].slice(0, 2).join(".");
      return `${el.tagName.toLowerCase()}${cls ? "." + cls : ""}${words ? ` "${words}"` : ""}`;
    };
    /** What an icon draws, not its box: Lucide leaves room around the shape. */
    const inkOf = (svg: SVGSVGElement) => {
      const box = svg.getBoundingClientRect();
      let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
      for (const shape of svg.querySelectorAll<SVGGraphicsElement>("path, line, circle, rect, polyline, polygon, ellipse")) {
        const cs = getComputedStyle(shape), r = shape.getBoundingClientRect();
        if (cs.stroke === "none" && cs.fill === "none") continue;
        const matrix = shape.getScreenCTM();
        const half = cs.stroke === "none" ? 0 : (parseFloat(cs.strokeWidth) * (matrix ? Math.hypot(matrix.a, matrix.b) : 1)) / 2;
        left = Math.min(left, r.left - half); right = Math.max(right, r.right + half);
        top = Math.min(top, r.top - half); bottom = Math.max(bottom, r.bottom + half);
      }
      return Number.isFinite(left) ? { left, right, top, bottom } : box;
    };
    /** An icon's box, before the hair it is moved so that it looks centred (`--optical-x`, src/styles.css). */
    const boxOf = (svg: Element) => {
      const r = svg.getBoundingClientRect(), moved = parseFloat(getComputedStyle(svg).getPropertyValue("--optical-x")) || 0;
      return { left: r.left - moved, right: r.right - moved, top: r.top, bottom: r.bottom };
    };
    const clear = (c: string) => c === "transparent" || /, 0\)$/.test(c) || /\/ 0\)$/.test(c);

    const collect = (frame: Element): Thing[] => {
      const things: Thing[] = [], cards: Rect[] = [];
      const add = (el: Element, kind: Thing["kind"], r: Rect, ons: Rect[] = [], nexts: Rect[] = []) => {
        if (r.right - r.left < 0.5 || (kind !== "rule" && r.bottom - r.top < 0.5)) return;
        things.push({ el, kind, what: who(el), left: r.left, right: r.right, mid: (r.top + r.bottom) / 2, high: r.bottom - r.top, ons: [r, ...ons], nexts: [r, ...ons, ...nexts], cards: [...cards] });
      };
      const room = frame.clientWidth;
      const PRESSED = 'button, a, [role="button"], [role="radio"], [role="tab"]';
      /** What is drawn in an element: each icon, and the first line of each piece of text. */
      const parts = (el: Element): Rect[] => {
        if (!shown(el)) return [];
        if (el instanceof SVGSVGElement) return [inkOf(el)];
        return [...el.childNodes].flatMap((node): Rect[] => {
          if (node instanceof Element) return parts(node);
          const words = node.nodeType === Node.TEXT_NODE && node.textContent!.trim() ? wordsOf(node, el) : null;
          return words ? [words] : [];
        });
      };
      const wordsOf = (node: Node, el: Element): Rect | null => {
        const range = document.createRange();
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()].filter((l) => l.width > 0.5);
        if (!lines.length) return null;
        // A word that is cut ends where its box does.
        const limit = getComputedStyle(el).overflowX !== "visible" ? el.getBoundingClientRect().right : Infinity;
        return { left: Math.min(...lines.map((l) => l.left)), right: Math.min(limit, Math.max(...lines.map((l) => l.right))), top: lines[0]!.top, bottom: lines[0]!.bottom };
      };
      const walk = (el: Element) => {
        if (!shown(el) || (el !== frame && el.matches(FRAMES))) return;
        const cs = getComputedStyle(el), r = el.getBoundingClientRect();
        if (el instanceof SVGSVGElement) return add(el, "mark", inkOf(el), [boxOf(el)]);
        const sides = [cs.borderTopWidth, cs.borderRightWidth, cs.borderBottomWidth, cs.borderLeftWidth].map(parseFloat);
        const seen = (i: number) => sides[i]! > 0 && !clear([cs.borderTopColor, cs.borderRightColor, cs.borderBottomColor, cs.borderLeftColor][i]!);
        const boxed = el !== frame && [0, 1, 2, 3].every(seen);
        if (el.matches('input[type="checkbox"], input[type="radio"], input[type="color"], img, canvas')) return add(el, "mark", r);
        if (el.matches("input, select, textarea") && !seen(2)) return add(el, "text", r);
        if (el.matches("input, select, textarea") || (boxed && el.matches('[role="combobox"], [aria-haspopup="listbox"]'))) return add(el, "field", r);
        if (el.matches(PRESSED)) {
          if (boxed || !clear(cs.backgroundColor)) return add(el, "control", r);
          // With no box of its own: what is drawn in it counts, and for words also the edge of the button.
          const inside = parts(el);
          if (!inside.length) return;
          const ink = { left: Math.min(...inside.map((i) => i.left)), right: Math.max(...inside.map((i) => i.right)), top: Math.min(...inside.map((i) => i.top)), bottom: Math.max(...inside.map((i) => i.bottom)) };
          // A row that is a button from edge to edge is looked at part by part, as any other row.
          if (r.width <= 0.9 * room || inside.length === 1) {
            const words = !!el.textContent!.trim(), svg = el.querySelector("svg"), icon = svg && boxOf(svg);
            return add(el, words ? "text" : "mark", ink, words ? [r] : icon ? [icon] : [], [r]);
          }
        }
        if (el !== frame && !boxed && (seen(0) || seen(2)) && r.width > 1) add(el, "rule", { left: r.left, right: r.right, top: seen(0) ? r.top : r.bottom - 1, bottom: seen(0) ? r.top + 1 : r.bottom });
        // A card: its own two edges stand on lines as a rule's do, and what is in it may stand on the edges of its padding.
        if (boxed) {
          add(el, "card", r);
          cards.push({ left: r.left + sides[3]! + parseFloat(cs.paddingLeft), right: r.right - sides[1]! - parseFloat(cs.paddingRight), top: r.top, bottom: r.bottom });
        }
        // The words written straight into one element are one piece, however many nodes React made of them.
        const words: Rect[] = [];
        for (const node of el.childNodes) {
          // A link or a bold word in a sentence is part of the sentence.
          if (node instanceof Element && getComputedStyle(node).display === "inline" && !node.matches("svg, input, img") && !node.querySelector("button, input, select, textarea, img")) words.push(...parts(node));
          else if (node instanceof Element) walk(node);
          else if (node.nodeType === Node.TEXT_NODE && node.textContent!.trim()) words.push(...[wordsOf(node, el)].filter((w) => w !== null));
        }
        // A dash or a number drawn before the words begins where the box does.
        const before = getComputedStyle(el, "::before").content;
        if (words.length && !["none", "normal", '""'].includes(before)) words.push({ ...words[0]!, left: r.left + parseFloat(cs.paddingLeft), right: words[0]!.left });
        if (words.length) add(el, "text", { ...words[0]!, left: Math.min(...words.map((w) => w.left)), right: Math.max(...words.map((w) => w.right)) });
        if (boxed) cards.pop();
      };
      walk(frame);
      return things;
    };

    for (const frame of document.querySelectorAll(FRAMES)) {
      if (!shown(frame) || !frame.getClientRects().length) continue;
      const window = windows.find((w) => frame.matches(w.is));
      if (!window) { problems.push(`${who(frame)}: a window with no lines named (tests/line-up/windows.ts)`); continue; }
      const cs = getComputedStyle(frame), box = frame.getBoundingClientRect();
      const px = (value: string) => parseFloat(value) || 0;
      const lines = [
        { name: "left edge", x: box.left + px(cs.borderLeftWidth) + px(cs.paddingLeft) },
        { name: "right edge", x: box.right - px(cs.borderRightWidth) - px(cs.paddingRight) },
      ];
      for (const line of window.lines ?? []) {
        for (const el of [frame, ...frame.querySelectorAll(line.of)]) {
          if (!el.matches(line.of) || !shown(el)) continue;
          const r = el.getBoundingClientRect(), s = getComputedStyle(el);
          let plus = 0;
          if (line.plus) {
            const probe = (el.matches("input") ? el.parentElement! : el).appendChild(document.createElement("i"));
            probe.style.cssText = `position:absolute;visibility:hidden;width:calc(9999px + ${line.plus})`;
            plus = probe.getBoundingClientRect().width - 9999;
            probe.remove();
          }
          const x = line.side === "left" ? r.left + px(s.borderLeftWidth) + px(s.paddingLeft) : line.side === "right" ? r.right - px(s.borderRightWidth) - px(s.paddingRight) : (r.left + r.right) / 2;
          const twin = lines.find((l) => l.name === line.name);
          if (twin && !line.many && Math.abs(twin.x - x - plus) > 1) problems.push(`${window.name}: the ${line.name} is not one line: ${who(el)} is ${Math.abs(x + plus - twin.x).toFixed(1)} px off it`);
          else if (!lines.some((l) => Math.abs(l.x + 0 - (x + plus)) < 0.1)) lines.push({ name: line.name, x: x + plus });
        }
      }
      const middles = new Set((window.lines ?? []).filter((l) => l.side === "middle").map((l) => l.name));
      const root = getComputedStyle(document.documentElement);
      const gaps = [0, ...[1, 2, 3, 4, 5, 6].map((n) => parseFloat(root.getPropertyValue(`--space-${n}`)) || 0)];
      const all = collect(frame);
      const things = all.filter((t) => !(window.off ?? []).some(({ item }) => t.el.closest(item)));
      const on = (x: number, tol: number, middle = false) => lines.find((l) => middles.has(l.name) === middle && Math.abs(l.x - x) <= tol);
      const slack = (t: Thing) => (t.kind === "text" ? 1.5 : 1);
      const sameRow = (a: Thing, b: Thing) => a !== b && a.kind !== "rule" && b.kind !== "rule" && Math.abs(a.mid - b.mid) < Math.max(a.high, b.high) / 2;
      const level = (a: Thing, b: Thing) => Math.abs(a.mid - b.mid) <= 1.5;
      /** One edge stands on a line, or right beside (a spacing token away) something whose own edge does. */
      const holds = (t: Thing, side: "left" | "right", seen = new Set<Thing>()): boolean => {
        if (t.ons.some((e) => on(e[side], slack(t)) || t.cards.some((c) => Math.abs(c[side] - e[side]) <= slack(t)))) return true;
        seen.add(t);
        return all.some((n) => {
          if (seen.has(n) || !sameRow(t, n)) return false;
          const beside = t.nexts.some((a) => n.nexts.some((b) => {
            const gap = side === "left" ? a.left - b.right : b.left - a.right;
            return gap > -1.5 && (gap <= 5 || gaps.some((g) => Math.abs(g - gap) <= slack(t) + 0.5));
          }));
          return beside && holds(n, side, seen);
        });
      };
      const nearest = (x: number) => lines.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a));
      const say = (t: Thing, side: "left" | "right") => { const l = nearest(t[side]); return `its ${side} side is ${Math.abs(t[side] - l.x).toFixed(1)} px ${t[side] < l.x ? "left" : "right"} of the ${l.name}`; };
      const tell = (t: Thing, fault: string) => problems.push(`${window.name}: ${t.what} (${t.kind}): ${fault}`);
      for (const t of things) {
        const left = holds(t, "left"), right = holds(t, "right"), trailing = (window.trailing ?? []).some((s) => t.el.closest(s));
        if ((t.kind === "field" || t.kind === "rule" || t.kind === "card") && !(window.oneEdge ?? []).some(({ item }) => t.el.closest(item))) {
          if (!left && !trailing) tell(t, say(t, "left"));
          if (!right) tell(t, say(t, "right"));
          continue;
        }
        if (!left && on((t.left + t.right) / 2, 1, true)) continue;
        if (!left && !right) { tell(t, `${say(t, "left")}, ${say(t, "right")}`); continue; }
        // What stands at the right belongs to a row that begins at the left, on one centre line with it.
        // A row may be some lines high: then the middle of what stands beside it, or beside the group it is in, counts, and not one of its lines.
        const middle = (n: Element) => { const r = n.getBoundingClientRect(); return Math.abs((r.top + r.bottom) / 2 - t.mid) <= 1.5; };
        let beside = false;
        for (let n = t.el.closest("button, a") ?? t.el; n !== frame && !beside && middle(n); n = n.parentElement!)
          beside = [...n.parentElement!.children].some((o) => o !== n && middle(o) && all.some((x) => o.contains(x.el) && holds(x, "left")));
        if (!left && !trailing && !beside && !all.some((n) => sameRow(t, n) && level(t, n) && holds(n, "left"))) {
          const row = all.filter((n) => n !== t && n.kind !== "rule" && holds(n, "left")).reduce<Thing | null>((a, b) => (!a || Math.abs(b.mid - t.mid) < Math.abs(a.mid - t.mid) ? b : a), null);
          tell(t, row ? `not level with a row: ${Math.abs(t.mid - row.mid).toFixed(1)} px ${t.mid < row.mid ? "above" : "below"} ${row.what}` : "no row begins at the left");
        }
      }
    }
    return [...new Set(problems)];
  }, { windows, FRAMES }));
}
