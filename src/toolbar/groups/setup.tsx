import { Settings2 } from "lucide-react";
import { Dropdown } from "../../components/Dropdown";
import { PageHeaderRows } from "../../editor/PageHeaderRows";
import { exportSettings } from "../../research/documentSettingsDefaults";
import { pageNumberPositionOptions } from "../../research/types";
import { insertPageBreak } from "../../editor/pageBreakKeys";
import type { PageLayout } from "../../editor/formatting";
import { withCurrent } from "../core";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "setup",
  order: 140,
  overflowRank: 2,
  render: (t) => {
    const { editor, panel: panelButton, setPanel, layout, setLayout, documentSettings, onDocumentSettingsChange, rulerShown, sideRulerShown, toggleRuler } = t;
    return (
      panelButton("setup", "Page setup", Settings2,
        <div className="toolbar-popover-body panel">
          <div className="row">
            <span className="row-label">Paper</span>
            <span className="row-trail">
            <Dropdown
              value={layout.paper}
              options={[
                { value: "letter", label: "Letter" },
                { value: "a4", label: "A4" },
              ]}
              onChange={(paper) =>
                setLayout({ paper: paper as PageLayout["paper"] })
              }
              label="Paper size"
              width={112}
            />
            </span>
          </div>
          <div className="row">
            <span className="row-label">Margins</span>
            <span className="row-trail">
            <Dropdown
              value={String(layout.margin)}
              options={withCurrent(
                [
                  { value: "48", label: "½ inch" },
                  { value: "72", label: "¾ inch" },
                  { value: "96", label: "1 inch" },
                  { value: "120", label: "1¼ inches" },
                  { value: "144", label: "1½ inches" },
                  { value: "168", label: "1¾ inches" },
                  { value: "192", label: "2 inches" },
                ],
                String(layout.margin),
                `${+(layout.margin / 96).toFixed(2)} inch`,
              )}
              onChange={(value) => setLayout({ margin: Number(value) })}
              label="Page margins"
              width={112}
            />
            </span>
          </div>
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
          <div className="toolbar-button-row cluster">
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
        </div>, "end")
    );
  },
});
