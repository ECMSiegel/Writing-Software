import { BetweenHorizontalStart } from "lucide-react";
import { NumberInput } from "../../editor/ToolbarControls";
import { defineToolbarGroup } from "../core";

const LINE_PRESETS = [
  { value: 1, label: "Single" },
  { value: 1.15, label: "1.15" },
  { value: 1.5, label: "1.5" },
  { value: 2, label: "Double" },
];

defineToolbarGroup({
  id: "spacing",
  order: 110,
  overflowRank: 4,
  render: (t) => {
    const { panel: panelButton, line, paragraphAttrs, setParagraphFormat } = t;
    return (
      panelButton("spacing", "Line and paragraph spacing", BetweenHorizontalStart,
        <div className="toolbar-popover-body panel">
          <span className="toolbar-field-title">Line spacing</span>
          <div className="toolbar-presets">
            {LINE_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                aria-pressed={line === preset.value}
                onClick={() =>
                  setParagraphFormat("lineHeight", String(preset.value))
                }
              >
                {preset.label}
              </button>
            ))}
          </div>
          <div className="row">
            <span className="row-label">Custom</span>
            <span className="row-trail">
            <NumberInput
              label="Custom line spacing"
              value={line}
              min={0.8}
              max={5}
              step={0.05}
              width={64}
              onCommit={(n) => setParagraphFormat("lineHeight", String(n))}
            />
            </span>
          </div>
          <div className="row">
            <span className="row-label">Space before</span>
            <span className="row-trail">
            <NumberInput
              label="Space before, points"
              value={parseFloat(paragraphAttrs.spaceBefore ?? "0") || 0}
              min={0}
              max={144}
              step={1}
              width={64}
              onCommit={(n) => setParagraphFormat("spaceBefore", `${n}pt`)}
            />
            </span>
          </div>
          <div className="row">
            <span className="row-label">Space after</span>
            <span className="row-trail">
            <NumberInput
              label="Space after, points"
              value={parseFloat(paragraphAttrs.spaceAfter ?? "0") || 0}
              min={0}
              max={144}
              step={1}
              width={64}
              onCommit={(n) => setParagraphFormat("spaceAfter", `${n}pt`)}
            />
            </span>
          </div>
        </div>)
    );
  },
});
