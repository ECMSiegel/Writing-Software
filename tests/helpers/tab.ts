import type { Page } from "@playwright/test";

// On a Mac with "Keyboard navigation" off, WebKit's plain Tab passes over buttons, links and checkboxes, as Safari's
// does; Option+Tab stops at them. A test that walks the controls by keyboard presses these.
export const tabKey = (page: Page) => (page.context().browser()?.browserType().name() === "webkit" ? "Alt+Tab" : "Tab");
export const backTabKey = (page: Page) => `Shift+${tabKey(page)}`;
// The same habit for Home: on a Mac, Safari's Home scrolls and leaves the caret where it is; Command+Left takes it to
// the start of the line.
export const lineStartKey = (page: Page) => (page.context().browser()?.browserType().name() === "webkit" ? "Meta+ArrowLeft" : "Home");
