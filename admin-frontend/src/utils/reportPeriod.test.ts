import { describe, expect, it } from 'vitest'
import { dayNumber, isoDay, monthStart, reportRange, weekdayIndex } from './reportPeriod'

describe('reportRange', () => {
  it('counts the running month as one of the months', () => {
    expect(reportRange(12, '2026-12-22')).toEqual({ dateFrom: '2026-01-01', dateTo: '2026-12-22' })
    expect(reportRange(6, '2026-12-22')).toEqual({ dateFrom: '2026-07-01', dateTo: '2026-12-22' })
  })

  it('reaches back across the turn of a year', () => {
    expect(reportRange(6, '2027-02-01')).toEqual({ dateFrom: '2026-09-01', dateTo: '2027-02-01' })
    expect(reportRange(24, '2026-12-22').dateFrom).toBe('2025-01-01')
  })

  it('is not thrown off by a day the earlier month does not have', () => {
    expect(reportRange(6, '2026-07-31').dateFrom).toBe('2026-02-01')
  })
})

describe('calendar arithmetic', () => {
  it('round-trips a day', () => {
    for (const day of ['1970-01-01', '2026-03-29', '2026-10-25', '2028-02-29']) {
      expect(isoDay(dayNumber(day))).toBe(day)
    }
  })

  it('counts a day as a day across both clock changes', () => {
    expect(dayNumber('2026-03-30') - dayNumber('2026-03-28')).toBe(2)
    expect(dayNumber('2026-10-26') - dayNumber('2026-10-24')).toBe(2)
  })

  it('names Monday 0 and Sunday 6', () => {
    expect(weekdayIndex(dayNumber('2026-12-21'))).toBe(0)
    expect(weekdayIndex(dayNumber('2026-12-27'))).toBe(6)
    expect(weekdayIndex(dayNumber('1969-12-29'))).toBe(0)
  })

  it('finds the first of a month', () => {
    expect(monthStart('2026-12-22')).toBe('2026-12-01')
    expect(monthStart('2026-12-22', 1)).toBe('2027-01-01')
  })
})
