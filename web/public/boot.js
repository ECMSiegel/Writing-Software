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
/*
  The line of a page that is still loading (web/build/shell.ts). The app takes it away as it is drawn, so a start that
  takes less than a second never shows it.
*/
(function () {
  var line = document.getElementById("starting");
  var again;
  function show(words) {
    if (words) line.firstChild.data = words;
    line.hidden = false;
  }
  // A script of the app did not arrive, on a line that dropped say. The page loads itself anew once the host has given
  // all of them, but only once: after that the writer is asked, so a file that is gone for good makes no loop. It asks
  // for the scripts themselves because WebKit keeps one that failed, and a page loaded anew would miss it again.
  function lost(e) {
    if (!line.isConnected || again || (e.type === "error" && e.target.tagName !== "SCRIPT")) return;
    if (performance.getEntriesByType("navigation")[0].type === "reload")
      return show("Writing Software could not open. Check the connection, then reload the page.");
    show("The connection was lost before Writing Software could open. It opens by itself once the connection is back.");
    again = true;
    (function look() {
      setTimeout(function () {
        var files = document.querySelectorAll("script[src], link[rel=modulepreload]");
        // The page itself too, and each from the host: an answer of its bad minutes may have been kept.
        Promise.all([location.href].concat([].map.call(files, function (file) { return file.src || file.href; })).map(function (address) {
          return fetch(address, { cache: "no-cache" }).then(function (answer) {
            if (answer.status >= 500) throw answer; // the host is out of order: wait on
            return answer.arrayBuffer();
          });
        })).then(function () { if (line.isConnected) location.reload(); }, look);
      }, 3000);
    })();
  }
  // Not there in a browser that is too old.
  if (!line) return;
  setTimeout(show, 1000 - performance.now());
  addEventListener("error", lost, true);
  addEventListener("vite:preloadError", lost);
})();
