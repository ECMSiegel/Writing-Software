import { Palette } from "lucide-react";
import { getAction, runAction } from "../../actions/registry";
import { COLOUR_NAMES, COLOURS, highlightCss, textColourCss } from "../../editor/colours";
import { defineToolbarGroup } from "../core";

// "background-color: light-dark(a, b)" as a style object, so a swatch is drawn in the page's own colour.
const asStyle = (css: string) => {
  const i = css.indexOf(":");
  return { [css.slice(0, i).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase())]: css.slice(i + 1).trim() };
};

defineToolbarGroup({
  id: "colour",
  order: 62,
  overflowRank: 0.15,
  render: (t) => {
    const { editor, ctx, panel } = t;
    const marked = editor.getAttributes("textFormat") as { color?: string | null; highlight?: string | null };
    return panel(
      "colour",
      "Text colour and highlight",
      Palette,
      <div className="toolbar-popover-body panel">
        <span className="toolbar-field-title">Text colour</span>
        <div className="toolbar-presets">
          {COLOUR_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={marked.color === name}
              aria-label={getAction(`format.colour.${name}`)?.label}
              style={asStyle(textColourCss(name))}
              onClick={() => runAction(`format.colour.${name}`, ctx)}
            >
              {COLOURS[name].label}
            </button>
          ))}
        </div>
        <span className="toolbar-field-title">Highlight</span>
        <div className="toolbar-presets">
          {COLOUR_NAMES.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={marked.highlight === name}
              aria-label={getAction(`format.highlight.${name}`)?.label}
              style={asStyle(highlightCss(name))}
              onClick={() => runAction(`format.highlight.${name}`, ctx)}
            >
              {COLOURS[name].label}
            </button>
          ))}
        </div>
        <div className="toolbar-button-row">
          <button
            type="button"
            className="toolbar-text-button"
            onClick={() => runAction("format.clearColour", ctx)}
          >
            {getAction("format.clearColour")?.label}
          </button>
          <button
            type="button"
            className="toolbar-text-button"
            onClick={() => runAction("format.clearHighlight", ctx)}
          >
            {getAction("format.clearHighlight")?.label}
          </button>
        </div>
      </div>,
    );
  },
});
