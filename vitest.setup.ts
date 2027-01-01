// The app reads the keyboard from navigator.platform (src/shortcuts/platform.ts) and the tests expect Mac keys. Node on
// Linux says Linux, so off a Mac this says Mac; on a Mac it does nothing. A test that means another system stubs its own.
if (typeof navigator !== "undefined" && !/mac/i.test(navigator.platform ?? "")) {
  Object.defineProperty(navigator, "platform", { value: "MacIntel", configurable: true });
}
