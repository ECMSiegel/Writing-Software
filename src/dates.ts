const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" });

const plain = (text: string) => text.replace(/[  ]/g, " ");

/** "Dec 12, 2026", or "Dec 12, 2026, 7:19 PM" with the time; "" for an invalid date. */
export const formatDate = (date: Date, withTime = false): string => {
  if (Number.isNaN(date.getTime())) return "";
  const day = plain(dayFormat.format(date));
  return withTime ? `${day}, ${plain(timeFormat.format(date))}` : day;
};
