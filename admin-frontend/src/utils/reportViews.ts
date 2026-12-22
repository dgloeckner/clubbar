/**
 * What the reports page's views are drawn from: the overview response turned
 * into colours, hours, weeks and dots (UC-A50). Pure, so it is tested here and
 * the components only draw.
 */

import type { ReportsOverview } from '../api/generated/model'
import { dayNumber, isoDay, monthStart, weekdayIndex } from './reportPeriod'

/** Validated as a set against the dark card surface; the order is part of that. */
export const CATEGORY_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef'] as const
export const OTHER_COLOR = '#8a94a6'

type Category = ReportsOverview['categories'][number]

export interface CategoryLegend {
  /** Categories with a colour of their own, in the club's order. */
  own: (Category & { color: string })[]
  /** Everything else, summed; null when there is nothing else. */
  other: { transaction_count: number; revenue_cents: number } | null
  colorOf: (categoryId: string | null) => string
}

/**
 * Colour by the category's place in the club's list, never by its rank in this
 * period: Bier stays blue in a month in which it sells less than Wein.
 */
export function categoryLegend(categories: readonly Category[]): CategoryLegend {
  const own = categories
    .filter((c) => c.position !== null && c.position < CATEGORY_COLORS.length)
    .sort((a, b) => a.position! - b.position!)
    .map((c) => ({ ...c, color: CATEGORY_COLORS[c.position!] as string }))
  const colors = new Map(own.map((c) => [c.category_id, c.color]))
  const rest = categories.filter((c) => !colors.has(c.category_id))

  return {
    own,
    other:
      rest.length === 0
        ? null
        : {
            transaction_count: rest.reduce((sum, c) => sum + c.transaction_count, 0),
            revenue_cents: rest.reduce((sum, c) => sum + c.revenue_cents, 0),
          },
    colorOf: (id) => colors.get(id) ?? OTHER_COLOR,
  }
}

/** Sales up to this hour belong to the evening before. */
const NIGHT_ENDS = 5
const FIRST_HOUR = 10
const LAST_HOUR = 24

/** An hour on an axis that runs past midnight: 0:30 is 24.5, after 23:59. */
export function eveningHour(hour: number): number {
  return hour < NIGHT_ENDS ? hour + 24 : hour
}

/** `20:15` on that axis. */
export function eveningTime(time: string): number {
  const [hour, minute] = time.split(':').map(Number)
  return eveningHour(hour) + minute / 60
}

/** The hours an axis shows: ten to midnight, and further where something sold. */
export function hourRange(hours: readonly number[]): number[] {
  const used = hours.map(eveningHour)
  const first = Math.min(FIRST_HOUR, ...used)
  const last = Math.max(LAST_HOUR, ...used)
  return Array.from({ length: last - first + 1 }, (_, i) => first + i)
}

export interface HeatCell {
  /** The evening the cell belongs to, 0 = Monday. */
  row: number
  /** Hour on the evening axis (24 = midnight). */
  hour: number
  count: number
}

export interface HeatGrid {
  hours: number[]
  /** Seven rows, Monday first, one cell per hour. */
  rows: HeatCell[][]
  peak: HeatCell | null
}

/**
 * Weekday × hour. A sale after midnight is counted to the evening it ended:
 * the calendar calls it Saturday, the bar was still having its Friday.
 */
export function heatGrid(slots: ReportsOverview['peak_hours']): HeatGrid {
  const hours = hourRange(slots.map((s) => s.hour))
  const rows = Array.from({ length: 7 }, (_, row) => hours.map((hour): HeatCell => ({ row, hour, count: 0 })))
  for (const slot of slots) {
    const hour = eveningHour(slot.hour)
    const row = (slot.weekday - 1 + (hour >= 24 ? 6 : 0)) % 7
    rows[row][hour - hours[0]].count += slot.transaction_count
  }
  const peak = rows.flat().reduce((best, cell) => (cell.count > best.count ? cell : best))

  return { hours, rows, peak: peak.count > 0 ? peak : null }
}

export interface CalendarDay {
  date: string
  week: number
  weekday: number
  transaction_count: number
  revenue_cents: number
}

export interface UsageCalendar {
  weeks: number
  days: CalendarDay[]
  /** The first full week of each month, to hang its name on. */
  months: { week: number; date: string }[]
  used: CalendarDay[]
  best: CalendarDay | null
  /** The weekday with the most days of use, and how many. */
  favourite: { weekday: number; count: number } | null
}

/** The last twelve months of the period, or all of it when it is shorter. */
export function usageCalendar(overview: Pick<ReportsOverview, 'period' | 'days'>): UsageCalendar {
  const { date_from, date_to } = overview.period
  const yearStart = monthStart(date_to, -11)
  const from = dayNumber(date_from > yearStart ? date_from : yearStart)
  const to = dayNumber(date_to)
  const monday = from - weekdayIndex(from)
  const sold = new Map(overview.days.map((day) => [day.date, day]))

  const days = Array.from({ length: to - from + 1 }, (_, i): CalendarDay => {
    const date = isoDay(from + i)
    const offset = from + i - monday
    return {
      date,
      week: Math.floor(offset / 7),
      weekday: offset % 7,
      transaction_count: sold.get(date)?.transaction_count ?? 0,
      revenue_cents: sold.get(date)?.revenue_cents ?? 0,
    }
  })

  const used = days.filter((day) => day.transaction_count > 0)
  const perWeekday = Array.from({ length: 7 }, (_, w) => used.filter((day) => day.weekday === w).length)
  const most = Math.max(...perWeekday)

  return {
    weeks: Math.floor((to - monday) / 7) + 1,
    days,
    months: days
      .filter((day) => day.weekday === 0 && Number(day.date.slice(8)) <= 7)
      .map(({ week, date }) => ({ week, date })),
    used,
    best: used.length === 0 ? null : used.reduce((a, b) => (b.revenue_cents > a.revenue_cents ? b : a)),
    favourite: most === 0 ? null : { weekday: perWeekday.indexOf(most), count: most },
  }
}

const MAX_DOTS = 300

/**
 * The participation dots: one per member, until a large club would need
 * hundreds of them — then each stands for several. The lit ones are simply the
 * first ones, so a dot's place says nothing about whose it is.
 */
export function participationDots(active: number, total: number): { dots: number; lit: number; membersPerDot: number } {
  const membersPerDot = Math.max(1, Math.ceil(total / MAX_DOTS))
  return {
    dots: Math.ceil(total / membersPerDot),
    lit: Math.ceil(active / membersPerDot),
    membersPerDot,
  }
}

/**
 * How many timeline buckets lie wholly before the records begin, which is the
 * index of the first bucket that holds any recorded day.
 *
 * A bucket before the first transaction carries a zero that nobody measured:
 * drawn like the others it reads as a quiet month. The bucket in which the
 * records begin counts as recorded — part of it is. With no records at all
 * every bucket is unrecorded.
 */
export function unrecordedBuckets(starts: readonly string[], recordsSince: string | null | undefined): number {
  if (!recordsSince) return starts.length
  let count = 0
  while (count < starts.length - 1 && starts[count + 1] <= recordsSince) count++
  return count
}
