// F8: a double-click on a sheet's top or bottom margin edits the page header or footer where it stands. The field
// writes the setting Document setup writes (which stays the lasting editor); Format > Edit page header reaches it too.
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type MouseEvent } from "react";
import type { Editor } from "@tiptap/react";
import { Selection } from "@tiptap/pm/state";
import { requestDocumentSetup } from "../app/useDocumentSetup";
import { reportsUnzoomedRects, totalZoom } from "../components/floating";
import { FOOTER_TEXT_MAX, pageHeaderBand, pageLabelPosition, pageNumberingOf, pageNumberLabel } from "../export/pageLabel";
import type { LayoutTraits } from "../layoutTraits";
import type { DocumentSettings } from "../research/types";
import type { paperGeometry } from "./formatting";
import { pageEdgeBand } from "./pageEdgeBands";
import { footerSpot, labelPlace } from "./PageLabels";
import "./page-edges.css";

type Side = "header" | "footer";
export type PageEdge = { side: Side; page: number };
type Rules = string | undefined | LayoutTraits;

/** A first page that shows nothing (a title page, or "Different first page") takes no header or footer. */
export function edgeEditability(settings: DocumentSettings, templateId: Rules, pageIndex: number): boolean {
  return !!pageHeaderBand(settings, templateId, pageIndex);
}

const openers = new Map<Editor, (side: Side) => void>();
/** Opens the field of the section `editor` writes in: the menu's and the palette's way to what the double-click does. */
export const requestPageEdgeEdit = (side: Side, editor: Editor | null | undefined) => {
  if (editor) openers.get(editor)?.(side);
};

type Caret = { editor: Editor; doc: Editor["state"]["doc"]; selection: unknown };
/** The caret to give back, and the press on a margin that may be the first of a double-click. */
let given: Caret | null = null;
let press: { paper: Element; side: Side; page: number; left: number; top: number } | null = null;
const caretOf = (editor: Editor): Caret => ({ editor, doc: editor.state.doc, selection: editor.state.selection.toJSON() });
/** Gives the keyboard and the caret back; over text that has changed, the caret stays where it now is. */
function giveBack({ editor, doc, selection }: Caret) {
  if (editor.state.doc.eq(doc)) editor.view.dispatch(editor.state.tr.setSelection(Selection.fromJSON(editor.state.doc, selection)));
  // The view's own focus: it writes the selection back as it takes the keyboard (the command's focus let WebKit put
  // the caret at the start), and it scrolls nothing.
  editor.view.focus();
}

/** A press on the field's box leaves the keyboard in the field. */
const hold = (event: MouseEvent) => {
  event.preventDefault();
  event.stopPropagation();
};

type Props = {
  pages: number;
  geometry: ReturnType<typeof paperGeometry>;
  settings: DocumentSettings;
  templateId: string | undefined;
  layout?: LayoutTraits;
  editor: Editor;
  editing: PageEdge | null;
  onEditing: (editing: PageEdge | null) => void;
  onDocumentSettingsChange: (patch: Partial<DocumentSettings>) => void;
  notify: (text: string) => void;
};

/**
 * Two unpainted bands on every sheet, over its margins, and the one open field. The bands take no pointer: a single
 * click does what it always did there, and only the double-click is the header's or footer's. That click may scroll
 * to the line it lands on, so the second press is read from the document: the margin is the first press's.
 */
export function PageEdges({ pages, geometry, settings, templateId, layout, editor, editing, onEditing, onDocumentSettingsChange, notify }: Props) {
  const rules = layout ?? templateId;
  const editable = (page: number) => edgeEditability(settings, rules, page);
  const refuse = (side: Side) =>
    notify(settings.pageFirstDifferent ? `Different first page is on, so page 1 has no ${side}.` : `This title page has no ${side}.`);

  const fromKeys = useRef<(side: Side) => void>(() => {});
  fromKeys.current = (side) => {
    const paper = editor.view.dom.closest(".editor-paper")!;
    const view = paper.closest(".writer-scroll")!.getBoundingClientRect();
    const scale = reportsUnzoomedRects() ? totalZoom(paper) : 1;
    const sheets = paper.querySelectorAll(".page-sheet");
    const open = Array.from({ length: pages }, (_, page) => page).filter((page) => editable(page));
    const page = open.find((n) => {
      const box = sheets[n]?.getBoundingClientRect();
      return box && box.bottom * scale > view.top && box.top * scale < view.bottom;
    }) ?? open[0];
    if (page === undefined) return refuse(side);
    // From the keys nothing has moved the caret; a double-click made with this field open gives back this one.
    press = null;
    given = back.current = caretOf(editor);
    onEditing({ side, page });
  };
  const back = useRef<Caret | null>(null);
  /** `stay`: a caret from before the double-click that is in another section is not given back. */
  const done = (stay: boolean) => {
    const caret = back.current;
    if (caret && !caret.editor.isDestroyed && !(stay && caret.editor !== editor)) giveBack(caret);
    else editor.view.focus();
  };

  const mouse = useRef<(event: globalThis.MouseEvent) => void>(() => {});
  mouse.current = (event) => {
    const paper = first.current!.parentElement!;
    const target = event.target as Element;
    if (event.button !== 0) return;
    const scroller = paper.closest<HTMLElement>(".writer-scroll")!;
    if (event.type === "mousedown" && event.detail < 2) {
      if (press?.paper === paper) press = null;
      // The page itself: not the ruler or the open field over its margins, nor words that run on through them (a table
      // row taller than a sheet). The own box of a list or a table is blank there.
      if (target !== paper && !(paper.contains(target) && target.matches(
        ".writing-surface, .page-sheet, .page-spacer, .page-spacer *, .writing-surface :is(ul, ol, li, blockquote, .tableWrapper)"))) return;
      const scale = reportsUnzoomedRects() ? totalZoom(paper) : 1;
      const band = Array.from(paper.querySelectorAll<HTMLElement>(".page-edge")).find((el) => {
        const box = el.getBoundingClientRect();
        return event.clientX >= box.left * scale && event.clientX < box.right * scale
          && event.clientY >= box.top * scale && event.clientY < box.bottom * scale;
      });
      if (!band) return;
      press = { paper, side: band.dataset.side as Side, page: Number(band.dataset.page), left: scroller.scrollLeft, top: scroller.scrollTop };
      // (With a field already open, the caret to give back stays the one from before it.)
      if (!document.activeElement?.closest(".page-edge-field")) {
        given = caretOf((document.activeElement as { editor?: Editor } | null)?.editor ?? editor);
      }
      return;
    }
    // The rest of that press's double-click, wherever its first click left the page.
    if (press?.paper !== paper || target.closest(".page-edge-field")) return;
    if (event.type === "mousedown") {
      // The second press selects no word.
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    const { side, page, left, top } = press;
    if (!editable(page)) return refuse(side);
    // The page as it stood at the first press, so the margin is under the pointer again; taking the keyboard brings
    // the field into view if that place does not show it.
    scroller.scrollTo({ left, top, behavior: "instant" });
    back.current = given;
    onEditing({ side, page });
    // Two frames later: the panel narrows the page, and the line held through that (useLineHold) must be one noted
    // from the place put back, not from where the first click scrolled.
    requestAnimationFrame(() => requestAnimationFrame(() => requestDocumentSetup("header-footer")));
  };
  const first = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const listen = (event: globalThis.MouseEvent) => mouse.current(event);
    document.addEventListener("mousedown", listen, true);
    document.addEventListener("dblclick", listen);
    return () => {
      document.removeEventListener("mousedown", listen, true);
      document.removeEventListener("dblclick", listen);
    };
  }, []);

  // Leaving Page view takes the field away without a blur: it does not come back by itself with the page.
  useEffect(() => () => onEditing(null), [onEditing]);

  useEffect(() => {
    openers.set(editor, (side) => fromKeys.current(side));
    return () => void openers.delete(editor);
  }, [editor]);

  return (
    <>
      {Array.from({ length: pages }, (_, page) =>
        (["header", "footer"] as const).map((side) => {
          const band = pageEdgeBand(side === "header" ? "top" : "bottom", geometry, page * (geometry.height + geometry.gap));
          return (
            <div
              key={`${side} ${page}`}
              ref={page === 0 && side === "header" ? first : undefined}
              className={editing?.page === page && editing.side === side ? "page-edge is-editing" : "page-edge"}
              data-page={page}
              data-side={side}
              aria-hidden="true"
              style={{ top: band.top, height: band.height }}
            />
          );
        }),
      )}
      {editing && editing.page < pages && editable(editing.page) && (
        <EdgeField
          key={`${editing.side} ${editing.page}`}
          {...editing}
          {...{ pages, geometry, settings, rules, onEditing, onDocumentSettingsChange }}
          onDone={done}
        />
      )}
    </>
  );
}

/** The text field, standing where the label stands, in the label's own type; a number sharing its line stays beside it. */
function EdgeField({ side, page, pages, geometry, settings, rules, onEditing, onDocumentSettingsChange, onDone }: PageEdge & {
  pages: number;
  rules: Rules;
  onDone: (stay: boolean) => void;
} & Pick<Props, "geometry" | "settings" | "onEditing" | "onDocumentSettingsChange">) {
  const input = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const field = input.current!;
    field.focus();
    field.setSelectionRange(field.value.length, field.value.length);
  }, []);

  const header = side === "header";
  const band = header ? pageHeaderBand(settings, rules, page)! : null;
  const spot = header ? null : footerSpot(settings, rules, page, geometry);
  const at = spot ? spot.at : band!.withNumber ? pageLabelPosition(settings) : (`top-${band!.side}` as const);
  const number = band?.withNumber
    ? pageNumberLabel(settings, rules, page, { style: pageNumberingOf({ documentSettings: settings }).style, total: pages })
    : null;
  const key = header ? "pageHeaderText" : "pageFooterText";
  const value = settings[key] ?? "";
  const style: CSSProperties = {
    ...labelPlace(at, geometry, page * (geometry.height + geometry.gap)),
    maxWidth: spot ? spot.maxWidth : geometry.contentWidth,
  };

  return (
    <div
      className="page-label page-edge-field"
      data-page={page}
      data-look={header && typeof rules === "object" && rules.headingLook === "apa" ? "apa" : undefined}
      style={style}
      onMouseDown={(event) => {
        if (event.target === input.current) event.stopPropagation();
        else hold(event);
      }}
    >
      <span className="page-edge-fit">
        <span aria-hidden="true">{value}</span>
        <input
          ref={input}
          type="text"
          size={1}
          dir="auto"
          className={at.slice(at.indexOf("-") + 1)}
          aria-label={header ? "Page header" : "Page footer"}
          maxLength={FOOTER_TEXT_MAX}
          value={value}
          onChange={(event) => onDocumentSettingsChange({ [key]: event.target.value })}
          onKeyDown={(event) => {
            // With Scroll through sections on, Tab goes back to this section's writing too: the stop before the field is in the section above.
            const back = event.key === "Tab" && !event.ctrlKey && !!event.currentTarget.closest(".section-scroll");
            // 229: WebKit's Enter that ends a composed word.
            if (event.nativeEvent.isComposing || event.keyCode === 229 || (event.key !== "Enter" && event.key !== "Escape" && !back)) return;
            event.preventDefault();
            event.stopPropagation();
            onEditing(null);
            onDone(back);
          }}
          // The window losing focus blurs too, and leaves the field the active one.
          onBlur={() => { if (document.activeElement !== input.current) onEditing(null); }}
        />
      </span>
      {number !== null && <span className="page-edge-number">{value.trim() ? " " : ""}{number}</span>}
    </div>
  );
}
