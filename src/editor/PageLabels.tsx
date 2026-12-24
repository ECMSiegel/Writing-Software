import { Fragment, type CSSProperties } from "react";
import type { DocumentSettings, PageNumberPosition } from "../research/types";
import {
  pageFooter,
  pageHeaderBand,
  pageLabel,
  pageLabelPosition,
  pageNumberingOf,
  pageNumberLabel,
} from "../export/pageLabel";
import { pageEdgeBand } from "./pageEdgeBands";
import type { LayoutTraits } from "../layoutTraits";
import type { paperGeometry } from "./formatting";

type Props = {
  pages: number;
  geometry: ReturnType<typeof paperGeometry>;
  settings: DocumentSettings;
  templateId: string | undefined;
  /** When given, it is passed to the page-number rules in place of `templateId`. */
  layout?: LayoutTraits;
  /** F8: the header or footer whose field is open on one sheet; its label is left out. */
  editing?: { side: "header" | "footer"; page: number } | null;
};

/** Where a label stands: the middle of its margin, at the side `at` names. */
export function labelPlace(at: PageNumberPosition, geometry: Props["geometry"], sheetTop: number): CSSProperties {
  const centred = at.endsWith("center");
  return {
    top: pageEdgeBand(at.startsWith("top") ? "top" : "bottom", geometry, sheetTop).centre,
    ...(at.endsWith("left")
      ? { left: geometry.margins.left }
      : centred
        ? { left: "50%" }
        : { right: geometry.margins.right }),
    transform: centred ? "translate(-50%, -50%)" : "translateY(-50%)",
  };
}

/** The footer text's side and width: at the left unless the number is there, and 40% beside a number, as in the PDF. */
export function footerSpot(
  settings: DocumentSettings,
  rules: string | undefined | LayoutTraits,
  page: number,
  geometry: Props["geometry"],
): { at: "bottom-left" | "bottom-right"; maxWidth: number } {
  const position = pageLabelPosition(settings);
  const shares = position.startsWith("bottom") && pageNumberLabel(settings, rules, page) !== null;
  return {
    at: settings.pageNumbers && position === "bottom-left" ? "bottom-right" : "bottom-left",
    maxWidth: geometry.contentWidth * (shares ? 0.4 : 1),
  };
}

/** The header words at the top of every page sheet, the number at its chosen place, and the footer text. */
export function PageLabels({ pages, geometry, settings, templateId, layout, editing }: Props) {
  const position = pageLabelPosition(settings);
  const { footerText, style } = pageNumberingOf({ documentSettings: settings });
  // An APA paper sets its page number (and any header text beside it) like its text (editor.css, `.page-label[data-look="apa"]`).
  const look = layout?.headingLook === "apa" ? "apa" : undefined;
  return (
    <>
      {Array.from({ length: pages }, (_, page) => {
        const rules = layout ?? templateId;
        const numbering = { style, total: pages };
        const header = pageHeaderBand(settings, rules, page, numbering);
        const number = pageNumberLabel(settings, rules, page, numbering);
        const footer = pageFooter(settings, rules, page, footerText);
        // At a top position the words and the number are one line; otherwise each has its own place.
        const labels: { at: typeof position; text: string; alone?: boolean; words?: string }[] = [];
        if (header?.withNumber)
          labels.push({ at: position, text: pageLabel(settings, rules, page, numbering)!, words: header.text });
        else {
          if (header?.text)
            labels.push({ at: `top-${header.side}`, text: header.text, alone: true });
          if (number !== null) labels.push({ at: position, text: number });
        }
        const open = editing?.page === page ? editing.side : null;
        const shown = labels.filter(({ at }) => !(open === "header" && at.startsWith("top")));
        const sheetTop = page * (geometry.height + geometry.gap);
        const spot = footerSpot(settings, rules, page, geometry);
        return (
          <Fragment key={page}>
            {footer !== null && open !== "footer" && (
              <div
                className="page-label"
                data-page={page}
                data-footer="true"
                aria-hidden="true"
                style={{
                  ...labelPlace(spot.at, geometry, sheetTop),
                  maxWidth: spot.maxWidth,
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {footer}
              </div>
            )}
            {shown.map(({ at, text, alone, words }) => {
              // The joined line stops at the text column too; only its words are cut, the number stays.
              const joined = !!words && number !== null;
              return (
                <div
                  key={at}
                  className="page-label"
                  data-page={page}
                  data-position={at}
                  data-header={alone ? "true" : undefined}
                  data-look={look}
                  aria-hidden="true"
                  style={{
                    ...labelPlace(at, geometry, sheetTop),
                    // Words on their own line stop at the text column, as the footer text does.
                    ...(alone
                      ? { maxWidth: geometry.contentWidth, overflow: "hidden", textOverflow: "ellipsis" }
                      : joined
                        ? { maxWidth: geometry.contentWidth, display: "flex" }
                        : {}),
                  }}
                >
                  {joined ? (
                    <>
                      <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{words}</span>
                      <span style={{ flex: "none", whiteSpace: "pre" }}> {number}</span>
                    </>
                  ) : text}
                </div>
              );
            })}
          </Fragment>
        );
      })}
    </>
  );
}
