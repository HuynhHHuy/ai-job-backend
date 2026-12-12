/**
 * Date helpers anchored to Vietnam time (`Asia/Ho_Chi_Minh`, BR-08).
 * PostgreSQL runs in UTC, so deadline comparisons always pass `todayVn()` from
 * the application instead of using `CURRENT_DATE` in SQL (erd.md section 3).
 */
const VN_DATE_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Current calendar date in Vietnam as `YYYY-MM-DD`. */
export function todayVn(now: Date = new Date()): string {
  return VN_DATE_FORMAT.format(now);
}

/** Formats a Postgres `DATE` value (UTC midnight) as `YYYY-MM-DD`. */
export function formatDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Parses a `YYYY-MM-DD` string into UTC midnight for a Postgres `DATE` column. */
export function parseDateOnly(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}
