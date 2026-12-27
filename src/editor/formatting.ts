import { paperPx } from "../page/paper";
import { screenMargins } from "../page/margins";
import { Extension, isMarkActive, Mark, Node, mergeAttributes, type CommandProps } from "@tiptap/core";
import { highlightCss, isColourName, textColourCss } from "./colours";
import { safeFontFamily, safeFontSize } from "../fontValues";
import "./script-marks.css";

export const TextFormat = Mark.create({
  name: "textFormat",
  addAttributes() {
    return {
      fontFamily: {
        default: null,
        parseHTML: (el) => safeFontFamily(el.style.fontFamily),
        renderHTML: (attrs) => {
          const v = safeFontFamily(attrs.fontFamily);
          return v ? { style: `font-family: ${v}` } : {};
        },
      },
      fontSize: {
        default: null,
        parseHTML: (el) => safeFontSize(el.style.fontSize),
        renderHTML: (attrs) => {
          const v = safeFontSize(attrs.fontSize);
          return v ? { style: `font-size: ${v}` } : {};
        },
      },
      // Text colour and highlight hold a swatch name from ./colours, never a raw colour.
      color: {
        default: null,
        parseHTML: (el) => {
          const name = el.getAttribute("data-colour");
          return isColourName(name) ? name : null;
        },
        renderHTML: (attrs) =>
          isColourName(attrs.color)
            ? { "data-colour": attrs.color, style: textColourCss(attrs.color) }
            : {},
      },
      highlight: {
        default: null,
        parseHTML: (el) => {
          const name = el.getAttribute("data-highlight");
          return isColourName(name) ? name : null;
        },
        renderHTML: (attrs) =>
          isColourName(attrs.highlight)
            ? {
                "data-highlight": attrs.highlight,
                style: highlightCss(attrs.highlight),
              }
            : {},
      },
    };
  },
  parseHTML() {
    return [{ tag: "span[style]" }];
  },
  renderHTML({ HTMLAttributes }) {
    return ["span", mergeAttributes(HTMLAttributes), 0];
  },
});
declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    superscript: { toggleSuperscript: () => ReturnType };
    subscript: { toggleSubscript: () => ReturnType };
  }
}

function scriptMark(name: "superscript" | "subscript", tag: "sup" | "sub", vertical: "super" | "sub") {
  const other = name === "superscript" ? "subscript" : "superscript";
  return Mark.create({
    name,
    excludes: `${name} ${other}`,
    parseHTML() {
      // Priority 40, below the footnote node rule (50): at the same priority a mark rule runs first,
      // and a pasted or copied note number would become raised text.
      return [
        { tag, priority: 40, getAttrs: (el) => (el.hasAttribute("data-footnote-id") ? false : null) },
        { style: `vertical-align=${vertical}` },
      ];
    },
    renderHTML({ HTMLAttributes }) {
      return [tag, mergeAttributes(HTMLAttributes, { class: "script" }), 0];
    },
    addCommands() {
      const toggle =
        () =>
        ({ state, dispatch, commands, chain }: CommandProps) => {
          if (isMarkActive(state, name)) return commands.unsetMark(name);
          // Tiptap will not set a mark that the words' present mark excludes, so that one goes first, in a
          // chain: the next step must see it gone. A dry run removes nothing, so it answers for itself.
          if (!dispatch) return isMarkActive(state, other) || commands.setMark(name);
          return chain().unsetMark(other).setMark(name).run();
        };
      return name === "superscript" ? { toggleSuperscript: toggle } : { toggleSubscript: toggle };
    },
  });
}
export const Superscript = scriptMark("superscript", "sup", "super");
export const Subscript = scriptMark("subscript", "sub", "sub");

/** The line spacings offered by name, in the toolbar and in Document setup. */
export const LINE_PRESETS = [
  { value: 1, label: "Single" },
  { value: 1.15, label: "1.15" },
  { value: 1.5, label: "1.5" },
  { value: 2, label: "Double" },
];

export const ParagraphFormat = Extension.create({
  name: "paragraphFormat",
  addGlobalAttributes() {
    return [
      {
        types: ["paragraph", "heading"],
        attributes: {
          textAlign: {
            default: null,
            parseHTML: (el) => el.style.textAlign || null,
            renderHTML: (a) =>
              a.textAlign ? { style: `text-align: ${a.textAlign}` } : {},
          },
          paragraphStyle: {
            default: null,
            parseHTML: (el) => el.getAttribute("data-paragraph-style"),
            renderHTML: (a) =>
              a.paragraphStyle
                ? { "data-paragraph-style": a.paragraphStyle }
                : {},
          },
          firstLineIndent: {
            default: null,
            parseHTML: (el) => el.style.textIndent || null,
            renderHTML: (a) =>
              a.firstLineIndent !== null
                ? { style: `text-indent: ${a.firstLineIndent}` }
                : {},
          },
          indentLeft: {
            default: null,
            parseHTML: (el) => el.style.marginLeft || null,
            renderHTML: (a) =>
              a.indentLeft ? { style: `margin-left: ${a.indentLeft}` } : {},
          },
          indentRight: {
            default: null,
            parseHTML: (el) => el.style.marginRight || null,
            renderHTML: (a) =>
              a.indentRight ? { style: `margin-right: ${a.indentRight}` } : {},
          },
          lineHeight: {
            default: null,
            parseHTML: (el) => el.style.lineHeight || null,
            renderHTML: (a) =>
              a.lineHeight ? { style: `line-height: ${a.lineHeight}` } : {},
          },
          spaceBefore: {
            default: null,
            parseHTML: (el) => el.style.marginTop || null,
            renderHTML: (a) =>
              a.spaceBefore ? { style: `margin-top: ${a.spaceBefore}` } : {},
          },
          spaceAfter: {
            default: null,
            parseHTML: (el) => el.style.marginBottom || null,
            renderHTML: (a) =>
              a.spaceAfter ? { style: `margin-bottom: ${a.spaceAfter}` } : {},
          },
        },
      },
    ];
  },
});
export const PageBreak = Node.create({
  name: "pageBreak",
  group: "block",
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: "div[data-page-break]" }];
  },
  renderHTML() {
    return [
      "div",
      {
        "data-page-break": "",
        class: "manual-page-break",
        "aria-label": "Page break",
      },
    ];
  },
});
export type PaperId = "letter" | "a4" | "legal" | "a5" | "b5" | "executive";
export type PageLayout = {
  mode: "continuous" | "pages";
  paper: PaperId;
  /** Page margins in px (all four sides). Absent means the single `margin` value. */
  margins?: { top: number; right: number; bottom: number; left: number };
  /** The Link margins box, kept per project: a ruler marker and the Page setup fields move all four sides while linked. Absent means linked. */
  marginsLinked?: boolean;
  /** Line length in characters (50 to 110 are shown), for the continuous view. Other values are ignored on screen. */
  lineLength?: number;
  margin: number;
  zoom: number;
  /** Space above the first line in continuous view only (top of the document, screen only, never exported), in px. Absent means DEFAULT_PAGE_GAP. */
  topGap?: number;
};
export const DEFAULT_PAGE_GAP = 32;
export const MAX_PAGE_GAP = 200;
export const defaultPageLayout: PageLayout = {
  mode: "continuous",
  paper: "letter",
  margin: 96,
  zoom: 100,
};
export function paperGeometry(layout: PageLayout) {
  const { width, height } = paperPx(layout.paper);
  // 24..192px is 0.25in..2in, the same range native print and export accept,
  // so the on-screen margin never disagrees with the exported one.
  const sourceMargins = screenMargins(layout);
  const margins = {
    top: Math.min(192, Math.max(24, sourceMargins.top)),
    right: Math.min(192, Math.max(24, sourceMargins.right)),
    bottom: Math.min(192, Math.max(24, sourceMargins.bottom)),
    left: Math.min(192, Math.max(24, sourceMargins.left)),
  };
  const margin = margins.top;
  const gap =
    typeof layout.topGap === "number" && Number.isFinite(layout.topGap)
      ? Math.min(MAX_PAGE_GAP, Math.max(0, layout.topGap))
      : DEFAULT_PAGE_GAP;
  return {
    width,
    height,
    margin,
    margins,
    contentWidth: width - margins.left - margins.right,
    contentHeight: height - margins.top - margins.bottom,
    gap: 32,
    topGap: gap,
  };
}
export const FootnoteReference = Node.create({
  name: "footnoteReference",
  group: "inline",
  inline: true,
  atom: true,
  addAttributes() {
    return {
      id: {
        default: "",
        parseHTML: (el) => el.getAttribute("data-footnote-id"),
        renderHTML: (attrs) => ({ "data-footnote-id": attrs.id }),
      },
    };
  },
  parseHTML() {
    return [{ tag: "sup[data-footnote-id]" }];
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("sup");
      dom.className = "footnote-reference";
      dom.dataset.footnoteId = node.attrs.id;
      dom.textContent = "※";
      dom.setAttribute("aria-label", "Footnote reference");
      return { dom };
    };
  },
  renderHTML({ HTMLAttributes }) {
    return [
      "sup",
      mergeAttributes(HTMLAttributes, {
        class: "footnote-reference",
        "aria-label": "Footnote reference",
      }),
    ];
  },
});

export const screenplayStyles = [
  "scene",
  "action",
  "character",
  "dialogue",
  "parenthetical",
] as const;
export function screenplayAttributes(style: string) {
  const left =
    style === "character"
      ? "2.2in"
      : style === "dialogue"
        ? "1in"
        : style === "parenthetical"
          ? "1.5in"
          : "0";
  const right =
    style === "dialogue" ? "1in" : style === "parenthetical" ? "1.5in" : "0";
  return {
    paragraphStyle: style,
    lineHeight: "1",
    spaceBefore: "0pt",
    spaceAfter:
      style === "character" || style === "parenthetical" ? "0pt" : "12pt",
    firstLineIndent: "0",
    indentLeft: left,
    indentRight: right,
  };
}
