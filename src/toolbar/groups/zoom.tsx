import { Dropdown } from "../../components/Dropdown";
import { withCurrent } from "../core";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "zoom",
  order: 20,
  overflowRank: 13,
  render: (t) => {
    const { layout, setLayout } = t;
    return (
      <Dropdown
        value={String(layout.zoom)}
        options={withCurrent(
          [50, 75, 100, 125, 150].map((n) => ({
            value: String(n),
            label: `${n}%`,
          })),
          String(layout.zoom),
          `${layout.zoom}%`,
        )}
        onChange={(value) => setLayout({ zoom: Number(value) })}
        label="Editor zoom"
        tip={t.inMore ? false : "Editor zoom"}
        // WS-3 (W7): drawn under 0.995 of the zoom, the trigger reads the size the page is really drawn at.
        triggerText={t.fitScale < 0.995 ? `Fit ${Math.round(layout.zoom * t.fitScale)}%` : undefined}
        width={74}
        className="zoom-dropdown"
      />
    );
  },
});
