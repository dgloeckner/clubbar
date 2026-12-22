/**
 * The periods the reports page offers, and the calendar arithmetic its charts
 * share (UC-A50).
 *
 * Everything here works on `YYYY-MM-DD` strings and on day numbers counted in
 * UTC, where no day is 23 or 25 hours long. A chart that placed days by local
 * milliseconds would drift by an hour at every clock change.
 */

const DAY_MS = 86_400_000

export const REPORT_PERIODS = [6, 12, 24] as const
export type ReportMonths = (typeof REPORT_PERIODS)[number]
export const DEFAULT_REPORT_PERIOD: ReportMonths = 12

/** Whole days since 1970 for a calendar day. */
export function dayNumber(isoDay: string): number {
  const [year, month, day] = isoDay.split('-').map(Number)
  return Date.UTC(year, month - 1, day) / DAY_MS
}

/** The calendar day a day number names. */
export function isoDay(dayNo: number): string {
  return new Date(dayNo * DAY_MS).toISOString().slice(0, 10)
}

/** 0 for Monday through 6 for Sunday. */
export function weekdayIndex(dayNo: number): number {
  // 1970-01-01 was a Thursday.
  return (((dayNo + 3) % 7) + 7) % 7
}

/** The first of the month `offset` months away from the day's own month. */
export function monthStart(isoDate: string, offset = 0): string {
  const [year, month] = isoDate.split('-').map(Number)
  return new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString().slice(0, 10)
}

/**
 * A period of whole calendar months that ends today: twelve months on the 22nd
 * of December start on the 1st of January.
 */
export function reportRange(months: number, today: string): { dateFrom: string; dateTo: string } {
  return { dateFrom: monthStart(today, 1 - months), dateTo: today }
}
