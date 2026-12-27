/** Calls `act` for a press whose target `outside` says is elsewhere. Returns the clean-up. */
export function onPressOutside(outside: (target: Element) => boolean, act: () => void, capture = false) {
  const press = (event: PointerEvent) => {
    if (outside(event.target as Element)) act();
  };
  document.addEventListener("pointerdown", press, capture);
  return () => document.removeEventListener("pointerdown", press, capture);
}
