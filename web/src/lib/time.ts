/** Current time in Unix seconds (the API's timestamp unit). */
export function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

/** yyyy-mm-dd for a Date in local time. */
export function isoDay(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Unix seconds for the end of the given yyyy-mm-dd day (local time). */
export function endOfDaySeconds(day: string): number {
  const [y, m, d] = day.split('-').map(Number);
  return Math.floor(new Date(y!, (m ?? 1) - 1, d ?? 1, 23, 59, 59).getTime() / 1000);
}
