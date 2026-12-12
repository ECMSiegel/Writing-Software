// CI-3r timing doctor. inject.py puts this file, after a line that sets window.__ciTimingMode, as the
// first child of <head> in the BUILT index.html, so it runs before the app's module script.
// Modes (CI_TIMING environment variable at injection time):
//   selection:<ms>  every selectionchange is held back <ms> ms, then delivered to its own target
//                   (the editor learns a click's or a key's caret late, as on the GitHub runner)
//   raf:<ms>        every requestAnimationFrame callback runs <ms> ms later, in a later frame
//                   (cancelAnimationFrame still cancels it at either stage)
// window.__ciTiming is the marker a probe reads: { mode, ms, held, delivered, rafs }.
(function () {
  "use strict";
  var spec = String(window.__ciTimingMode || "");
  var m = /^(selection|raf):(\d+)$/.exec(spec);
  if (!m) { window.__ciTiming = { mode: "invalid", spec: spec }; return; }
  var mode = m[1];
  var ms = Number(m[2]);
  var marker = { mode: mode, ms: ms, held: 0, delivered: 0, rafs: 0 };
  window.__ciTiming = marker;

  if (mode === "selection") {
    var ours = new WeakSet();
    window.addEventListener("selectionchange", function (event) {
      if (ours.has(event)) return; // our own late delivery: let it through
      event.stopImmediatePropagation();
      marker.held++;
      var target = event.target;
      var bubbles = event.bubbles;
      setTimeout(function () {
        var late = new Event("selectionchange", { bubbles: bubbles });
        ours.add(late);
        marker.delivered++;
        target.dispatchEvent(late);
      }, ms);
    }, true);
    return;
  }

  // raf
  var realRaf = window.requestAnimationFrame.bind(window);
  var realCancel = window.cancelAnimationFrame.bind(window);
  var next = 0;
  var pending = new Map(); // our id -> { timer } before the delay ends, { frame } after
  window.requestAnimationFrame = function (callback) {
    var id = ++next;
    marker.rafs++;
    var timer = setTimeout(function () {
      var frame = realRaf(function (time) {
        pending.delete(id);
        callback(time);
      });
      pending.set(id, { frame: frame });
    }, ms);
    pending.set(id, { timer: timer });
    return id;
  };
  window.cancelAnimationFrame = function (id) {
    var entry = pending.get(id);
    if (!entry) return;
    pending.delete(id);
    if (entry.timer !== undefined) clearTimeout(entry.timer);
    if (entry.frame !== undefined) realCancel(entry.frame);
  };
})();
