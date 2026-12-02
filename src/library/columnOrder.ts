/**
 * The column order after moving `from` to `to`'s place (Alt+Arrow or a drag). `visible` is the order
 * the page shows; `saved` is the stored list, which can also hold columns the page does not show.
 * Those keep their index in `saved`; the visible columns fill the other slots in their new order.
 */
export function moveColumn<T extends string>(saved: T[], visible: T[], from: T, to: T): T[] {
  const start = visible.indexOf(from);
  const end = visible.indexOf(to);
  if (start < 0 || end < 0 || start === end) return saved;
  const order = [...visible];
  order.splice(start, 1);
  order.splice(end, 0, from);
  let next = 0;
  return saved.map((key) => (visible.includes(key) ? order[next++] : key));
}
