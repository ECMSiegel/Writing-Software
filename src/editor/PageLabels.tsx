import { Fragment } from "react";
import type { DocumentSettings } from "../research/types";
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
};

/** The header words at the top of every page sheet, the number at its chosen place, and the footer text. */
export function PageLabels({ pages, geometry, settings, templateId, layout }: Props) {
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
        const labels: { at: typeof position; text: string; alone?: boolean }[] = [];
        if (header?.withNumber)
          labels.push({ at: position, text: pageLabel(settings, rules, page, numbering)! });
        else {
          if (header?.text)
            labels.push({ at: `top-${header.side}`, text: header.text, alone: true });
          if (number !== null) labels.push({ at: position, text: number });
        }
        if (!labels.length && footer === null) return null;
        const sheetTop = page * (geometry.height + geometry.gap);
        const bottom = pageEdgeBand("bottom", geometry, sheetTop).centre;
        return (
          <Fragment key={page}>
            {footer !== null && (
              <div
                className="page-label"
                data-page={page}
                data-footer="true"
                aria-hidden="true"
                style={{
                  top: bottom,
                  ...(settings.pageNumbers &&
                  position.startsWith("bottom") &&
                  position.endsWith("left")
                    ? { right: geometry.margins.right }
                    : { left: geometry.margins.left }),
                  transform: "translateY(-50%)",
                  // Like the PDF: 40 percent of the line when a number shares the bottom line.
                  maxWidth:
                    geometry.contentWidth *
                    (position.startsWith("bottom") && number !== null ? 0.4 : 1),
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {footer}
              </div>
            )}
            {labels.map(({ at, text, alone }) => {
              const centred = at.endsWith("center");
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
                    top: at.startsWith("top")
                      ? pageEdgeBand("top", geometry, sheetTop).centre
                      : bottom,
                    ...(at.endsWith("left")
                      ? { left: geometry.margins.left }
                      : centred
                        ? { left: "50%" }
                        : { right: geometry.margins.right }),
                    transform: centred
                      ? "translate(-50%, -50%)"
                      : "translateY(-50%)",
                    // Words on their own line stop at the text column, as the footer text does.
                    ...(alone
                      ? { maxWidth: geometry.contentWidth, overflow: "hidden", textOverflow: "ellipsis" }
                      : {}),
                  }}
                >
                  {text}
                </div>
              );
            })}
          </Fragment>
        );
      })}
    </>
  );
}
