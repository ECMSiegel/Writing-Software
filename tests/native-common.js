// Shared by native-smoke.js, native-screens.js and native-reliability.js: src-tauri/src/smoke.rs puts this file in
// front of each. A script hands over its own wait, delay and editor and takes the helpers it needs.
function nativeHelpers(wait, delay, editor) {
  const button = (text) =>
    [...document.querySelectorAll("button")].find(
      (candidate) =>
        candidate.textContent.trim() === text ||
        (candidate.classList.contains("entry-main") &&
          candidate.querySelector("span")?.textContent === text),
    );
  const type = async (text) => {
    const el = await wait(editor, "writing editor");
    el.focus();
    const range = document.createRange();
    range.selectNodeContents(el);
    const selection = getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    document.execCommand("insertText", false, text);
  };
  // Closes the More formatting popover the way a user would. It only closes via
  // its own React onKeyDown (Escape on the popover element) or a real pointerdown
  // outside; an Escape dispatched on document never reaches it. Falls back to
  // clicking the More button again.
  const moreMenu = () => document.querySelector('[role="dialog"][aria-label="More formatting"]');
  const closeMore = async () => {
    for (let attempt = 0; attempt < 2 && moreMenu(); attempt++) {
      if (attempt === 0)
        moreMenu().dispatchEvent(
          new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true, cancelable: true }),
        );
      else document.querySelector('button[aria-label="More formatting"]')?.click();
      for (let i = 0; i < 40 && moreMenu(); i++) await delay(25);
    }
    if (moreMenu()) throw Error("More formatting popover did not close");
  };
  // Page view and the rulers are ticks in Document setup (0.8.0, F10); the panel is closed again after each.
  const openSetup = async () => {
    if (!document.querySelector('aside[aria-label="Document setup"]'))
      (await wait(() => document.querySelector('button[aria-label="Document setup"]'), "document setup button")).click();
    await wait(() => document.querySelector('aside[aria-label="Document setup"]'), "document setup");
  };
  const closeSetup = async () => {
    document.querySelector('button[aria-label="Close Document setup"]')?.click();
    await delay(150);
  };
  const setupTick = async (field) => {
    await openSetup();
    return wait(() => document.querySelector(`[data-doc-setup-field="${field}"] input`), field);
  };
  const clickPageView = async () => {
    (await setupTick("pageView")).click();
    await closeSetup();
  };
  return { button, type, closeMore, closeSetup, setupTick, clickPageView };
}
