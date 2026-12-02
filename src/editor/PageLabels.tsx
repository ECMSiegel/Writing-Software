import type { DocumentSettings } from "../research/types";
import { pageLabel, pageLabelPosition } from "../export/pageLabel";
import type { paperGeometry } from "./formatting";

type Props = {
  pages: number;
  geometry: ReturnType<typeof paperGeometry>;
  settings: DocumentSettings;
  templateId: string | undefined;
};

/** The page header text and number, drawn in one corner of every page sheet. */
export function PageLabels({ pages, geometry, settings, templateId }: Props) {
  const position = pageLabelPosition(settings);
  const atTop = position.startsWith("top");
  const centred = position.endsWith("center");
  return (
    <>
      {Array.from({ length: pages }, (_, page) => {
        const label = pageLabel(settings, templateId, page);
        if (label === null) return null;
        const sheetTop = page * (geometry.height + geometry.gap);
        return (
          <div
            key={page}
            className="page-label"
            data-page={page}
            data-position={position}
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
              transform: centred ? "translate(-50%, -50%)" : "translateY(-50%)",
            }}
          >
            {label}
          </div>
        );
      })}
    </>
  );
}
