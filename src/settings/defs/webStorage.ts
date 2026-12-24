import { createElement } from "react";
import { home } from "../../storeHomes/home";
import { defineSetting } from "../store";
import { WebStorageBlock } from "../WebStorageBlock";

export const webStorage = defineSetting<null>({
  id: "storage.browser",
  reach: "app",
  default: null,
  parse: () => undefined,
  label: "Storage",
  tab: "storage",
  group: "This browser",
  keywords: ["browser", "space", "remove", "delete", "erase", "everything", "protected"],
  buttonsOnly: true,
  control: {
    kind: "custom",
    // A row that draws nothing is not there at all: only the web version keeps projects in a browser. The test the
    // build can read comes first, so that the Mac app carries none of the block.
    render: () => (import.meta.env.VITE_FOLIO_HOME === "web" && home().kind === "web" ? createElement(WebStorageBlock) : null),
  },
});
