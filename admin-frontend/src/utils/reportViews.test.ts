import { describe, expect, it } from 'vitest'
import {
  CATEGORY_COLORS,
  OTHER_COLOR,
  categoryLegend,
  eveningTime,
  heatGrid,
  hourRange,
  participationDots,
  unrecordedBuckets,
  usageCalendar,
} from './reportViews'

const category = (category_id: string | null, position: number | null, revenue_cents = 100) => ({
  category_id,
  position,
  names: null,
  transaction_count: 1,
  revenue_cents,
})

describe('categoryLegend', () => {
  it('colours by the place in the club’s list, not by the ranking', () => {
    const legend = categoryLegend([category('wein', 1, 900), category('bier', 0, 100)])
    expect(legend.colorOf('bier')).toBe(CATEGORY_COLORS[0])
    expect(legend.colorOf('wein')).toBe(CATEGORY_COLORS[1])
    expect(legend.own.map((c) => c.category_id)).toEqual(['bier', 'wein'])
    expect(legend.other).toBeNull()
  })

  it('keeps a category’s colour when its neighbour sold nothing', () => {
    expect(categoryLegend([category('wein', 1)]).colorOf('wein')).toBe(CATEGORY_COLORS[1])
  })

  it('folds the seventh category and unresolved sales into one neutral rest', () => {
    const legend = categoryLegend([category('bier', 0), category('siebte', 6, 200), category(null, null, 300)])
    expect(legend.colorOf('siebte')).toBe(OTHER_COLOR)
    expect(legend.colorOf(null)).toBe(OTHER_COLOR)
    expect(legend.other).toEqual({ transaction_count: 2, revenue_cents: 500 })
  })
})

describe('the evening axis', () => {
  it('puts the small hours after midnight, not before breakfast', () => {
    expect(eveningTime('00:30')).toBe(24.5)
    expect(eveningTime('20:15')).toBe(20.25)
    expect(eveningTime('05:00')).toBe(5)
  })

  it('shows ten to midnight, and more only where something sold', () => {
    expect(hourRange([])).toEqual([10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22, 23, 24])
    expect(hourRange([8, 20])[0]).toBe(8)
    expect(hourRange([1]).slice(-1)[0]).toBe(25)
  })
})

describe('heatGrid', () => {
  it('counts per weekday and hour and finds the peak', () => {
    const grid = heatGrid([
      { weekday: 5, hour: 21, transaction_count: 3 },
      { weekday: 6, hour: 20, transaction_count: 7 },
    ])
    expect(grid.rows).toHaveLength(7)
    expect(grid.rows[4][21 - 10].count).toBe(3)
    expect(grid.peak).toEqual({ row: 5, hour: 20, count: 7 })
  })

  it('counts a sale after midnight to the evening it ended', () => {
    const grid = heatGrid([
      { weekday: 6, hour: 0, transaction_count: 2 },
      { weekday: 1, hour: 1, transaction_count: 1 },
    ])
    expect(grid.rows[4].slice(-2)[0]).toEqual({ row: 4, hour: 24, count: 2 })
    expect(grid.rows[6].slice(-1)[0]).toEqual({ row: 6, hour: 25, count: 1 })
  })

  it('has no peak when nothing was sold', () => {
    expect(heatGrid([]).peak).toBeNull()
  })
})

describe('usageCalendar', () => {
  const overview = (date_from: string, date_to: string, days: [string, number][] = []) => ({
    period: { date_from, date_to, days: 0 },
    days: days.map(([date, revenue_cents]) => ({ date, transaction_count: 1, revenue_cents })),
  })

  it('shows a shorter period whole', () => {
    const calendar = usageCalendar(overview('2026-07-01', '2026-12-22'))
    expect(calendar.days[0]).toMatchObject({ date: '2026-07-01', week: 0, weekday: 2 })
    expect(calendar.days.slice(-1)[0]?.date).toBe('2026-12-22')
  })

  it('shows the last twelve months of a longer one, and only counts those', () => {
    const calendar = usageCalendar(overview('2025-01-01', '2026-12-22', [['2025-06-06', 900], ['2026-06-05', 300]]))
    expect(calendar.days[0].date).toBe('2026-01-01')
    expect(calendar.used.map((d) => d.date)).toEqual(['2026-06-05'])
  })

  it('places each day in its week and names each month once', () => {
    const calendar = usageCalendar(overview('2026-01-01', '2026-12-22'))
    expect(calendar.weeks).toBe(52)
    expect(calendar.days.every((d) => d.week < calendar.weeks)).toBe(true)
    expect(calendar.months).toHaveLength(12)
    expect(calendar.months[0]).toEqual({ week: 1, date: '2026-01-05' })
  })

  it('finds the strongest day and the favourite weekday', () => {
    const calendar = usageCalendar(
      overview('2026-07-01', '2026-12-22', [['2026-12-04', 300], ['2026-12-11', 500], ['2026-12-12', 900]])
    )
    expect(calendar.best?.date).toBe('2026-12-12')
    expect(calendar.favourite).toEqual({ weekday: 4, count: 2 })
  })

  it('has neither when the club was closed', () => {
    const calendar = usageCalendar(overview('2026-07-01', '2026-12-22'))
    expect(calendar.best).toBeNull()
    expect(calendar.favourite).toBeNull()
  })
})

describe('participationDots', () => {
  it('gives every member of a small club a dot', () => {
    expect(participationDots(21, 30)).toEqual({ dots: 30, lit: 21, membersPerDot: 1 })
  })

  it('lets a dot stand for several members in a large one', () => {
    const { dots, lit, membersPerDot } = participationDots(1, 1000)
    expect(membersPerDot).toBe(4)
    expect(dots).toBe(250)
    expect(lit).toBe(1)
  })

  it('draws nothing for a club without members', () => {
    expect(participationDots(0, 0)).toMatchObject({ dots: 0, lit: 0 })
  })
})

describe('unrecordedBuckets', () => {
  const months = ['2026-01-01', '2026-02-01', '2026-03-01', '2026-04-01']

  it('counts the buckets that end before the records begin', () => {
    expect(unrecordedBuckets(months, '2026-03-14')).toBe(2)
  })

  it('counts a bucket the records begin on the first day of as recorded', () => {
    expect(unrecordedBuckets(months, '2026-03-01')).toBe(2)
  })

  it('counts nothing when the records begin before the period', () => {
    expect(unrecordedBuckets(months, '2024-05-01')).toBe(0)
  })

  it('keeps the last bucket recorded when the records begin inside it', () => {
    expect(unrecordedBuckets(months, '2026-04-20')).toBe(3)
  })

  it('counts every bucket when there are no records at all', () => {
    expect(unrecordedBuckets(months, null)).toBe(4)
  })
})
