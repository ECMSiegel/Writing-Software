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
        width={74}
      />
    );
  },
});
