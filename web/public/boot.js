(function () {
  var ok = false;
  try {
    ok = Boolean(
      window.indexedDB &&
      navigator.locks &&
      typeof navigator.locks.request === "function" &&
      window.crypto &&
      typeof window.crypto.randomUUID === "function" &&
      typeof Worker === "function" &&
      "noModule" in HTMLScriptElement.prototype &&
      window.CSS &&
      CSS.supports("selector(:has(a))") &&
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
      root.className = "too-old";
      root.textContent =
        "This browser is too old for Writing Software. Use the latest Chrome, Edge or Safari.";
    }
  }
})();
