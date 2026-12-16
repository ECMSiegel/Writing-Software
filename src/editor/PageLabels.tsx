import { Fragment } from "react";
import type { DocumentSettings } from "../research/types";
import { pageFooter, pageLabel, pageLabelPosition } from "../export/pageLabel";
import { pageNumberingOf } from "../export/pageLabel";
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

/** The page header text and number, drawn in one corner of every page sheet. */
export function PageLabels({ pages, geometry, settings, templateId, layout }: Props) {
  const position = pageLabelPosition(settings);
  const { footerText, style } = pageNumberingOf({ documentSettings: settings });
  const atTop = position.startsWith("top");
  const centred = position.endsWith("center");
  // An APA paper sets its page number (and any header text beside it) like its text (editor.css, `.page-label[data-look="apa"]`).
  const look = layout?.headingLook === "apa" ? "apa" : undefined;
  return (
    <>
      {Array.from({ length: pages }, (_, page) => {
        const label = pageLabel(settings, layout ?? templateId, page, {
          style,
          total: pages,
        });
        const footer = pageFooter(
          settings,
          layout ?? templateId,
          page,
          footerText,
        );
        if (label === null && footer === null) return null;
        const sheetTop = page * (geometry.height + geometry.gap);
        return (
          <Fragment key={page}>
            {footer !== null && (
              <div
                className="page-label"
                data-page={page}
                data-footer="true"
                aria-hidden="true"
                style={{
                  top: sheetTop + geometry.height - geometry.margins.bottom / 2,
                  ...(settings.pageNumbers &&
                  position.startsWith("bottom") &&
                  position.endsWith("left")
                    ? { right: geometry.margins.right }
                    : { left: geometry.margins.left }),
                  transform: "translateY(-50%)",
                  // Like the PDF: 40 percent of the line when a number shares the bottom line.
                  maxWidth:
                    geometry.contentWidth *
                    (settings.pageNumbers && position.startsWith("bottom") && label !== null ? 0.4 : 1),
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                  whiteSpace: "nowrap",
                }}
              >
                {footer}
              </div>
            )}
            {label !== null && (
              <div
                className="page-label"
                data-page={page}
                data-position={position}
                data-look={look}
                aria-hidden="true"
                style={{
                  top: atTop
                    ? sheetTop + geometry.margins.top / 2
                    : sheetTop + geometry.height - geometry.margins.bottom / 2,
                  ...(position.endsWith("left")
                    ? { left: geometry.margins.left }
                    : centred
                      ? { left: "50%" }
                      : { right: geometry.margins.right }),
                  transform: centred
                    ? "translate(-50%, -50%)"
                    : "translateY(-50%)",
                }}
              >
                {label}
              </div>
            )}
          </Fragment>
        );
      })}
    </>
  );
}
