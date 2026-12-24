(function () {
  var ok = false;
  try {
    ok = Boolean(
      window.indexedDB &&
      typeof navigator !== "undefined" &&
      navigator.locks &&
      typeof navigator.locks.request === "function" &&
      window.crypto &&
      typeof window.crypto.randomUUID === "function" &&
      typeof Worker === "function" &&
      typeof HTMLScriptElement !== "undefined" &&
      "noModule" in HTMLScriptElement.prototype &&
      window.CSS &&
      typeof CSS.supports === "function" &&
      CSS.supports("selector(:has(a))") &&
      typeof Intl !== "undefined" &&
      typeof Intl.Segmenter === "function" &&
      // Built from a string: a lookbehind literal would be a parse error there.
      new RegExp("(?<=a)")
    );
  } catch (e) {
    // Not too old: it refuses its storage, and the app has a page that says so.
    ok = e.name === "SecurityError";
  }
  if (!ok) {
    window.__WS_UNSUPPORTED__ = true;
    var root = document.getElementById("root");
    if (root) {
      root.textContent =
        "This browser is too old for Writing Software. Use the latest Chrome, Edge or Safari.";
    }
  }
})();
