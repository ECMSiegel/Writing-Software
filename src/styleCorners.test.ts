import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { declarations, filesUnder, parseRules } from "./test/cssRules";

// The corners of the interface are chosen in one place (src/looks/style.css), so that Settings > Appearance > Style can
// change them all. A rule that draws a box names one of the four corner tokens; one that must not is listed here with why.

/** Boxes that stay square in every style: "file | selector" (white space as one space) -> the reason. */
const DOCUMENT = "document content, which no style of the interface rounds";
const SQUARE_BOXES: Record<string, string> = {
  "src/components/sidebar.css | .sidebar-shell.is-overlay .sidebar": "stands against the window's edge from top to bottom: a side of the window, not a box in it",
  "src/app/shell-touch.css | .app[data-panels-over] > div > .research-aside:not(.out-of-flow), .app[data-panels-over] > div > div:has(.research-aside):not(.out-of-flow), .app[data-panels-over]:not(:has(.version-pages)) > div > .versions": "on an iPad, a side panel over the writing: it stands against the window's edge from top to bottom, as the sidebar does",
  "src/styles.css | input[type=\"checkbox\"]:checked::after": "the tick itself, drawn with two borders",
  "src/editor/editor.css | .ProseMirror figure.doc-image .doc-image-alt": DOCUMENT,
  "src/editor/editor.css | .ProseMirror th, .ProseMirror td": DOCUMENT,
  "src/editor/editor.css | .read-prose th, .read-prose td": DOCUMENT,
  "src/editor/editor.css | .read-prose figure.doc-image .doc-image-alt": DOCUMENT,
  "src/editor/image-handles.css | .ProseMirror figure.doc-image .doc-image-handle": "sits on the corner of a picture, and pictures stay square",
};

/** Rules that name corners of their own, not a token: "file | selector" -> the reason. A field or button that takes its
 *  box away and keeps only a line under it (border: 0, or a border at the bottom) may say 0 without being listed: with
 *  corners, the line would bend up at its ends. */
const OWN_CORNERS: Record<string, string> = {
  "src/app/topbar.css | .save-dot": "a circle, in every style",
  "src/components/segmented.css | .segmented button": "joined buttons in one outline: only its two ends have corners",
  "src/components/tabs.css | .tabs [role=\"tab\"]": "the chosen tab has a line under it, drawn as a shadow that corners would bend",
  "src/styles.css | .project-tabs > button, .project-tab > button": "a joined strip, with a straight line between two tabs",
  "src/components/scrollspy.css | .spy-rail > button.spy-line": "a line 2 px thick, not a box",
};

const TOKEN = /^var\(--radius-(control|field|surface|check)\)$/;
const NONE = /^(0|none|transparent)\b/;

type Found = { name: string; box: boolean; bare: boolean; underlined: boolean; radius: string[] };
const found: Found[] = filesUnder(".css").flatMap((file) =>
  parseRules(readFileSync(file, "utf8")).map((rule) => {
    const all = declarations(rule.body);
    return {
      name: `${file} | ${rule.selector.replace(/\s+/g, " ")}`,
      // A line on all four sides, or the shadow of something that lies over the page. An underline is neither.
      box: all.some((d) => (d.prop === "border" && !NONE.test(d.value)) || (d.prop === "box-shadow" && /var\(--shadow/.test(d.value))),
      bare: all.some((d) => (d.prop === "border" && NONE.test(d.value)) || d.prop === "border-bottom"),
      underlined: all.some((d) => d.prop === "border" && NONE.test(d.value)) && all.some((d) => d.prop === "border-bottom" && !NONE.test(d.value)),
      radius: all.filter((d) => /^border(-(top|bottom|start|end))?(-(left|right|start|end))?-radius$/.test(d.prop)).map((d) => d.value),
    };
  }),
);

describe("corners", () => {
  it("every rule that draws a box takes its corners from a token", () => {
    const bad = found.filter((r) => r.box && !(r.name in SQUARE_BOXES) && !r.radius.some((v) => TOKEN.test(v))).map((r) => r.name);
    expect(bad).toEqual([]);
  });

  it("no corner is a number of its own", () => {
    const bad = found.filter((r) => !(r.name in OWN_CORNERS) && r.radius.some((v) => !TOKEN.test(v) && !(v === "0" && r.bare && !r.box))).map((r) => `${r.name} { ${r.radius.join("; ")} }`);
    expect(bad).toEqual([]);
  });

  it("a field that is only a line keeps the line straight", () => {
    expect(found.filter((r) => r.underlined && !r.radius.includes("0")).map((r) => r.name)).toEqual([]);
  });

  it("every exception is still a rule that needs one", () => {
    for (const name of Object.keys(SQUARE_BOXES)) expect(found.some((r) => r.name === name && r.box && !r.radius.length), name).toBe(true);
    for (const name of Object.keys(OWN_CORNERS)) expect(found.some((r) => r.name === name && r.radius.length > 0), name).toBe(true);
  });
});
