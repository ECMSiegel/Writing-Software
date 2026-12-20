import { Settings2 } from "lucide-react";
import { Dropdown } from "../../components/Dropdown";
import { PageHeaderRows } from "../../editor/PageHeaderRows";
import { exportSettings } from "../../research/documentSettingsDefaults";
import { pageNumberPositionOptions } from "../../research/types";
import { insertPageBreak } from "../../editor/pageBreakKeys";
import type { PageLayout } from "../../editor/formatting";
import { PAPERS } from "../../page/paper";
import { equalMargins, marginsLinked, PAGE_MARGIN_SIDES, screenMargins, updateScreenMargins } from "../../page/margins";
import { defineToolbarGroup, withCurrent } from "../core";

const MARGIN_PRESETS = [
  { value: "48", label: "½ inch" },
  { value: "72", label: "¾ inch" },
  { value: "96", label: "1 inch" },
  { value: "120", label: "1¼ inches" },
  { value: "144", label: "1½ inches" },
  { value: "168", label: "1¾ inches" },
  { value: "192", label: "2 inches" },
];

/** Rows of the Page setup panel: a presets menu, the Link margins box, then one field per side. */
function MarginFields({ layout, setLayout }: { layout: PageLayout; setLayout: (patch: Partial<PageLayout>) => void }) {
  const margins = screenMargins(layout);
  const linked = marginsLinked(layout);
  const equal = equalMargins(margins);
  return (
    <>
      <div className="row">
        <span className="row-label">Margins</span>
        <span className="row-trail">
          <Dropdown
            value={equal ? String(margins.top) : "custom"}
            options={withCurrent(
              MARGIN_PRESETS,
              equal ? String(margins.top) : "custom",
              equal ? `${+(margins.top / 96).toFixed(2)} inch` : "Custom",
            )}
            onChange={(value) => {
              const px = Number(value);
              if (px) setLayout({ margins: { top: px, right: px, bottom: px, left: px }, marginsLinked: true });
            }}
            label="Page margins"
            width={112}
          />
        </span>
      </div>
      <label className="row">
        <span className="row-label">Link margins</span>
        <input type="checkbox" checked={linked} onChange={(event) => {
          const next = event.target.checked;
          setLayout(next
            ? { margins: { top: margins.top, right: margins.top, bottom: margins.top, left: margins.top }, marginsLinked: true }
            : { marginsLinked: false });
        }} />
      </label>
      {PAGE_MARGIN_SIDES.map((side) => (
        <label className="row" key={side}>
          <span className="row-label">{side[0].toUpperCase() + side.slice(1)}</span>
          <span className="row-trail" style={{ width: 112 }}>
            <input type="number" className="toolbar-input" aria-label={`${side} page margin in inches`} min="0.5" max="2" step="0.0625" value={margins[side] / 96}
              onChange={(event) => setLayout({ margins: updateScreenMargins(margins, side, (Number(event.target.value) || 0.5) * 96, linked) })} />
          </span>
        </label>
      ))}
    </>
  );
}

defineToolbarGroup({
  id: "setup",
  order: 140,
  overflowRank: 2,
  render: (t) => {
    const { editor, panel: panelButton, setPanel, layout, setLayout, documentSettings, onDocumentSettingsChange, rulerShown, sideRulerShown, toggleRuler } = t;
    return (
      panelButton("setup", "Page setup", Settings2,
        <div className="toolbar-popover-body panel page-setup-panel">
          <div className="row">
            <span className="row-label">Paper</span>
            <span className="row-trail">
            <Dropdown
              value={layout.paper}
              options={Object.entries(PAPERS).map(([value, paper]) => ({ value, label: paper.label }))}
              onChange={(paper) =>
                setLayout({ paper: paper as PageLayout["paper"] })
              }
              label="Paper size"
              width={112}
            />
            </span>
          </div>
          <MarginFields layout={layout} setLayout={setLayout} />
          {onDocumentSettingsChange && (
            <>
              <label className="row">
                <span className="row-label">Page numbers</span>
                <input
                  type="checkbox"
                  checked={
                    exportSettings(documentSettings)
                      .pageNumbers
                  }
                  onChange={(e) =>
                    onDocumentSettingsChange({
                      pageNumbers: e.target.checked,
                    })
                  }
                />
              </label>
              <PageHeaderRows
                settings={exportSettings(documentSettings)}
                onChange={onDocumentSettingsChange}
              />
              {(exportSettings(documentSettings).pageNumbers ||
                !!exportSettings(documentSettings).pageHeaderText?.trim()) && (
                <div className="row">
                  <span className="row-label">Position</span>
                  <span className="row-trail">
                  <Dropdown
                    value={
                      documentSettings?.pageNumberPosition ??
                      "bottom-right"
                    }
                    options={pageNumberPositionOptions}
                    onChange={(pageNumberPosition) =>
                      onDocumentSettingsChange({ pageNumberPosition })
                    }
                    label="Page number position"
                    width={112}
                  />
                  </span>
                </div>
              )}
              <span className="toolbar-field-title">
                Shown in PDF and Word exports.
              </span>
            </>
          )}
          <div className="stack">
            <button
              type="button"
              className="toolbar-text-button"
              onClick={(e) => {
                setPanel(null);
                editor.commands.focus();
                insertPageBreak(editor);
                if (e.detail > 0) editor.view.focus();
              }}
            >
              Insert page break
            </button>
            <div className="toolbar-button-row cluster gap-2">
              <button
                type="button"
                className="toolbar-text-button"
                aria-pressed={rulerShown}
                onClick={() => toggleRuler("top")}
              >
                Ruler
              </button>
              <button
                type="button"
                className="toolbar-text-button"
                aria-pressed={sideRulerShown}
                onClick={() => toggleRuler("side")}
              >
                Side ruler
              </button>
            </div>
          </div>
        </div>, "end")
    );
  },
});
