import { Dropdown, type DropdownOption } from "../../components/Dropdown";
import { primaryFamily, sameFont } from "../../fonts/names";
import { loadRecentFonts, pushRecentFont, recentFontOptions, saveRecentFonts } from "../../fonts/recent";
import { BUILT_IN_FONTS } from "../../fonts/registry";
import { FONT_FACES, withCurrent } from "../core";
import { defineToolbarGroup } from "../core";

defineToolbarGroup({
  id: "font",
  order: 40,
  overflowRank: 11,
  render: (t) => {
    const { editor, fontValue, documentFontOptions } = t;
    const fontOptions: DropdownOption<string>[] = FONT_FACES.map((value) => ({
      value,
      label: primaryFamily(value),
      style: { fontFamily: value },
    }));
    for (const option of documentFontOptions) {
      if (!fontOptions.some((existing) => sameFont(existing.value, option.value)))
        fontOptions.push(option);
    }
    const recentFonts = recentFontOptions(loadRecentFonts(), fontOptions);
    return (
      <Dropdown
        value={fontValue}
        options={[
          ...(recentFonts.length
            ? [
                { value: "\0recent-heading", label: "Recent", kind: "heading" as const },
                ...recentFonts,
                { value: "\0recent-divider", label: "", kind: "separator" as const },
              ]
            : []),
          ...withCurrent(
            fontOptions,
            fontValue,
            BUILT_IN_FONTS.find((f) => sameFont(f.stack, fontValue))?.label ??
              primaryFamily(fontValue),
          ),
        ]}
        onChange={(value) => {
          saveRecentFonts(pushRecentFont(loadRecentFonts(), value));
          editor
            .chain()
            .focus()
            .setMark("textFormat", { fontFamily: value })
            .run();
          editor.view.focus(); // see Paragraph style: no one-frame focus gap
        }}
        label="Font family"
        tip={t.inMore ? false : "Font family"}
        className="font-family-dropdown"
      />
    );
  },
});
