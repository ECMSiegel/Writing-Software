// Where the window was last, and whether that place is still on a screen.
export type SavedWindow = { x: number; y: number; width: number; height: number };
/** A screen in the same (logical) units as the window. */
export type Monitor = { x: number; y: number; width: number; height: number };
export type Placement = { x?: number; y?: number; width: number; height: number };

export const WINDOW_KEY = "personal-word.windowState";
const MIN_WIDTH = 850;
const MIN_HEIGHT = 600;
/** The strip of title bar that must be on a screen for the position to be kept. */
const GRAB_WIDTH = 100;
const GRAB_HEIGHT = 30;

const finite = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n);

/**
 * What to apply at launch. The size is always kept (never below the smallest window); the position
 * is kept only when a strip of the title bar is still on an attached screen, so a window left on a
 * screen that is gone opens where the system puts it.
 */
export function placeWindow(saved: SavedWindow | null, monitors: Monitor[]): Placement | null {
  if (!saved || !finite(saved.width) || !finite(saved.height) || !finite(saved.x) || !finite(saved.y)) return null;
  const width = Math.max(MIN_WIDTH, Math.round(saved.width));
  const height = Math.max(MIN_HEIGHT, Math.round(saved.height));
  const onScreen = monitors.some(
    (m) =>
      saved.x + GRAB_WIDTH > m.x &&
      saved.x < m.x + m.width &&
      saved.y >= m.y &&
      saved.y + GRAB_HEIGHT <= m.y + m.height,
  );
  return onScreen ? { x: Math.round(saved.x), y: Math.round(saved.y), width, height } : { width, height };
}

/**
 * What to remember from the window's physical position and inner (content) size. The inner size is
 * the one placeWindow restores with setSize; the outer size includes the title bar and would grow the window.
 */
export function savedWindowOf(
  position: { x: number; y: number },
  innerSize: { width: number; height: number },
  scale: number,
): SavedWindow {
  return {
    x: position.x / scale,
    y: position.y / scale,
    width: innerSize.width / scale,
    height: innerSize.height / scale,
  };
}

export function readSavedWindow(storage: Storage): SavedWindow | null {
  try {
    const raw = JSON.parse(storage.getItem(WINDOW_KEY) ?? "null");
    return raw && finite(raw.x) && finite(raw.y) && finite(raw.width) && finite(raw.height) ? raw : null;
  } catch {
    return null;
  }
}

export function writeSavedWindow(storage: Storage, value: SavedWindow): void {
  try {
    storage.setItem(WINDOW_KEY, JSON.stringify(value));
  } catch {
    // Not remembered this time.
  }
}
