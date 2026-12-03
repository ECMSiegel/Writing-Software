import { useEffect } from "react";
import { desktop } from "../../storage";
import { defineOverlay } from "../overlays";
import { placeWindow, readSavedWindow, savedWindowOf, writeSavedWindow, type Monitor } from "../windowState";

const SAVE_AFTER_MS = 500;

/**
 * Reopens the window at its last size and position, and remembers it on every move or resize.
 * The browser preview has no window to move, so this does nothing there.
 */
function WindowState() {
  useEffect(() => {
    if (!desktop) return;
    let stopped = false;
    let timer: number | undefined;
    const stops: (() => void)[] = [];
    void (async () => {
      const { getCurrentWindow, availableMonitors } = await import("@tauri-apps/api/window");
      const { LogicalPosition, LogicalSize } = await import("@tauri-apps/api/dpi");
      const win = getCurrentWindow();
      try {
        const monitors: Monitor[] = (await availableMonitors()).map((m) => ({
          x: m.position.x / m.scaleFactor,
          y: m.position.y / m.scaleFactor,
          width: m.size.width / m.scaleFactor,
          height: m.size.height / m.scaleFactor,
        }));
        const place = placeWindow(readSavedWindow(localStorage), monitors);
        if (place) {
          await win.setSize(new LogicalSize(place.width, place.height));
          if (place.x !== undefined && place.y !== undefined) await win.setPosition(new LogicalPosition(place.x, place.y));
        }
      } catch {
        // A window that cannot be placed opens where the system puts it.
      }
      // The window starts hidden (tauri.conf.json) so it never jumps; show it now, placed or not.
      // (The Rust side shows it anyway after a short wait if this never runs.)
      await win.show().catch(() => {});
      if (stopped) return;
      const save = () => {
        window.clearTimeout(timer);
        timer = window.setTimeout(async () => {
          try {
            // Full screen and minimised windows have no place worth remembering.
            if ((await win.isFullscreen()) || (await win.isMinimized())) return;
            const scale = await win.scaleFactor();
            // The inner size matches what setSize restores; the outer size would include the title bar.
            const [pos, size] = await Promise.all([win.outerPosition(), win.innerSize()]);
            writeSavedWindow(localStorage, savedWindowOf(pos, size, scale));
          } catch {
            // Not remembered this time.
          }
        }, SAVE_AFTER_MS);
      };
      stops.push(await win.onMoved(save), await win.onResized(save));
    })();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      stops.forEach((stop) => stop());
    };
  }, []);
  return null;
}

defineOverlay({ id: "windowState", render: () => <WindowState /> });
