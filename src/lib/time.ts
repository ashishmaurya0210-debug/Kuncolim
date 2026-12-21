export const DEFAULT_TIMEZONE = "Asia/Kolkata";

/** "3:00 PM" in the market's timezone. */
export function formatTime(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  })
    .format(date)
    .toUpperCase();
}

/** "Fri, 18 Dec" in the market's timezone. */
export function formatDay(date: Date, timeZone: string = DEFAULT_TIMEZONE): string {
  return new Intl.DateTimeFormat("en-IN", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone,
  }).format(date);
}
