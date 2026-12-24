import { defineAction } from "../core";
import { openExternal } from "../../native/shell";

// The user guide on the repository of the app (the same owner and repository as the What's new page).
export const USER_GUIDE_URL = "https://github.com/ECMSiegel/Writing-Software/blob/main/docs/user-guide.md";

// Opens the user guide in the browser. No default key. If the link cannot be opened, a notice says why.
defineAction({
  id: "help.userGuide",
  label: "User guide",
  group: "Help",
  where: "app",
  words: ["help", "guide", "manual", "how do i", "instructions", "shortcuts"],
  run: async (ctx) => {
    try {
      await openExternal(USER_GUIDE_URL);
    } catch {
      ctx.notify("The User guide needs the internet and could not be opened.");
    }
  },
});
