import { test, expect } from '../../fixtures/auth.fixture'
import { seedReportSale } from '../../utils/reportSales'
import { serverToday } from '../../utils/dates'

const API_BASE = 'http://localhost:8080/api'

/**
 * `GET /api/admin/reports/overview` (UC-A50) — the one response the curated
 * reports page is drawn from.
 *
 * The figures are held to the row by the backend's own repository and service
 * tests, against data those tests wrote. What is asserted here is the contract
 * the page depends on, through the real stack: the caller sends a period and
 * nothing else, and the shape that comes back — which buckets, how many of
 * them, what the comparison period is — follows from that period alone.
 *
 * Isolation (Patterns 001, 003, 004): assertions are on structure, on what the
 * period implies, or on a sale found by the unique product name this test gave
 * it — never on a count other workers' sales could move.
 */

type Totals = {
  revenue_cents: number
  transaction_count: number
  unique_member_count: number
  active_day_count: number
}
type Period = { date_from: string; date_to: string; days: number }
type Timeline = { bucket: string; points: ({ start: string } & Totals)[] }
type Names = Record<string, string> | null
type Overview = {
  period: Period
  previous_period: Period
  summary: Totals
  previous_summary: Totals
  timeline: Timeline
  previous_timeline: Timeline
  products: {
    total: number
    top: {
      product_id: string | null
      category_id: string | null
      names: Names
      transaction_count: number
      revenue_cents: number
    }[]
  }
  categories: { category_id: string | null; transaction_count: number; revenue_cents: number }[]
  peak_hours: { weekday: number; hour: number; transaction_count: number }[]
  days: { date: string; transaction_count: number; revenue_cents: number }[]
  bookings: {
    total: number
    items: {
      date: string
      time: string
      names: Names
      volume_ml: number | null
      category_id: string | null
      amount_cents: number
    }[]
  }
  members: { active: number; total: number; previous_active: number; new: number }
  comparison: { available: boolean; records_since: string | null }
}

const TOTALS: (keyof Totals)[] = ['revenue_cents', 'transaction_count', 'unique_member_count', 'active_day_count']

test.describe('Reports overview API', () => {
  test('a month comes back whole: figures, comparison period and one point per day', async ({
    authenticatedRequest,
  }) => {
    const response = await authenticatedRequest.get(
      `${API_BASE}/admin/reports/overview?date_from=2026-11-01&date_to=2026-11-30`
    )

    expect(response.status()).toBe(200)
    const body: Overview = await response.json()

    expect(Object.keys(body)).toEqual([
      'period',
      'previous_period',
      'summary',
      'previous_summary',
      'timeline',
      'previous_timeline',
      'products',
      'categories',
      'peak_hours',
      'days',
      'bookings',
      'members',
      'comparison',
    ])
    expect(body.period).toEqual({ date_from: '2026-11-01', date_to: '2026-11-30', days: 30 })
    // The same number of days, ending the day before the period starts.
    expect(body.previous_period).toEqual({ date_from: '2026-10-02', date_to: '2026-10-31', days: 30 })

    for (const totals of [body.summary, body.previous_summary]) {
      expect(Object.keys(totals).sort()).toEqual([...TOTALS].sort())
      for (const key of TOTALS) expect(Number.isInteger(totals[key]), key).toBe(true)
    }

    // Every day is present, sold on or not, oldest first.
    expect(body.timeline.bucket).toBe('day')
    expect(body.timeline.points).toHaveLength(30)
    expect(body.timeline.points[0].start).toBe('2026-11-01')
    expect(body.timeline.points[29].start).toBe('2026-11-30')

    // The month before, cut the same way.
    expect(body.previous_timeline.bucket).toBe('day')
    expect(body.previous_timeline.points).toHaveLength(30)
    expect(body.previous_timeline.points[0].start).toBe('2026-10-02')

    for (const day of body.days) {
      expect(day.date >= '2026-11-01' && day.date <= '2026-11-30', day.date).toBe(true)
      expect(day.transaction_count).toBeGreaterThan(0)
    }

    expect(body.bookings.items.length).toBeLessThanOrEqual(1000)
    expect(body.bookings.total).toBe(body.summary.transaction_count)

    expect(body.members.active).toBe(body.summary.unique_member_count)
    expect(body.members.previous_active).toBe(body.previous_summary.unique_member_count)
    expect(body.members.total).toBeGreaterThanOrEqual(body.members.active)
    expect(body.members.new).toBeLessThanOrEqual(body.members.active)

    // A comparison is offered exactly when the records cover the period before from its first day.
    const { available, records_since } = body.comparison
    expect(available).toBe(records_since !== null && records_since <= body.previous_period.date_from)

    expect(body.products.top.length).toBeLessThanOrEqual(20)
    expect(body.products.total).toBeGreaterThanOrEqual(body.products.top.length)

    const revenues = body.categories.map((category) => category.revenue_cents)
    expect(revenues).toEqual([...revenues].sort((a, b) => b - a))

    for (const cell of body.peak_hours) {
      expect(cell.weekday).toBeGreaterThanOrEqual(1)
      expect(cell.weekday).toBeLessThanOrEqual(7)
      expect(cell.hour).toBeGreaterThanOrEqual(0)
      expect(cell.hour).toBeLessThanOrEqual(23)
      expect(cell.transaction_count).toBeGreaterThan(0)
    }
  })

  test('a sale from the till arrives as a booking, a day and a product, and never as a person', async ({
    authenticatedRequest,
    authenticatedTerminalRequest,
  }) => {
    const sale = await seedReportSale(authenticatedRequest, authenticatedTerminalRequest)
    const today = await serverToday(authenticatedRequest)

    const response = await authenticatedRequest.get(
      `${API_BASE}/admin/reports/overview?date_from=${today}&date_to=${today}`
    )
    expect(response.status()).toBe(200)
    const text = await response.text()
    const body: Overview = JSON.parse(text)

    const booking = body.bookings.items.find((item) => item.names?.de === sale.productName)
    expect(booking).toEqual({
      date: today,
      time: expect.stringMatching(/^([01]\d|2[0-3]):[0-5]\d$/),
      names: { de: sale.productName, en: sale.productName },
      volume_ml: 500,
      category_id: sale.categoryId,
      amount_cents: sale.amountCents,
    })

    expect(body.days.map((day) => day.date)).toEqual([today])
    expect(body.members.active).toBeGreaterThan(0)

    // Neither the buyer nor the id the journal would resolve to them.
    for (const secret of [sale.memberId, sale.memberLastName, sale.transactionId]) {
      expect(text).not.toContain(secret)
    }
  })

  test('a period is compared only with a stretch the records cover from its first day', async ({
    authenticatedRequest,
    authenticatedTerminalRequest,
  }) => {
    // A sale, so the records exist whatever else the database holds.
    await seedReportSale(authenticatedRequest, authenticatedTerminalRequest)
    const today = await serverToday(authenticatedRequest)
    const read = async (query: string): Promise<Overview> => {
      const response = await authenticatedRequest.get(`${API_BASE}/admin/reports/overview?${query}`)
      expect(response.status(), query).toBe(200)
      return response.json()
    }

    const { records_since: since } = (await read(`date_from=${today}&date_to=${today}`)).comparison
    expect(since).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(since! <= today).toBe(true)

    // The day the records begin: the day before it was never recorded, so a zero there is no comparison.
    const first = await read(`date_from=${since}&date_to=${since}`)
    expect(first.comparison).toEqual({ available: false, records_since: since })

    // The day after it: the day before is the records' first, and covered whole.
    const next = new Date(`${since}T00:00:00Z`)
    next.setUTCDate(next.getUTCDate() + 1)
    const day = next.toISOString().slice(0, 10)
    const second = await read(`date_from=${day}&date_to=${day}`)
    expect(second.previous_period.date_from).toBe(since)
    expect(second.comparison).toEqual({ available: true, records_since: since })
  })

  test('the length of the period chooses the granularity', async ({ authenticatedRequest }) => {
    const cases = [
      { query: 'date_from=2026-10-01&date_to=2026-12-31', bucket: 'week', points: 14, first: '2026-09-28' },
      { query: 'date_from=2026-01-01&date_to=2026-12-31', bucket: 'month', points: 12, first: '2026-01-01' },
    ]

    for (const { query, bucket, points, first } of cases) {
      const response = await authenticatedRequest.get(`${API_BASE}/admin/reports/overview?${query}`)

      expect(response.status(), query).toBe(200)
      const body: Overview = await response.json()
      expect(body.timeline.bucket, query).toBe(bucket)
      expect(body.timeline.points, query).toHaveLength(points)
      // A week is named by its Monday, a month by its first day.
      expect(body.timeline.points[0].start, query).toBe(first)
    }
  })

  test('a period that cannot be read is refused, naming the parameter', async ({ authenticatedRequest }) => {
    const cases = [
      { query: '', parameter: 'date_from' },
      { query: 'date_from=2026-11-01', parameter: 'date_to' },
      { query: 'date_from=01.11.2026&date_to=2026-11-30', parameter: 'date_from' },
      { query: 'date_from=2026-11-30&date_to=2026-11-01', parameter: 'date_to' },
    ]

    for (const { query, parameter } of cases) {
      const response = await authenticatedRequest.get(`${API_BASE}/admin/reports/overview?${query}`)

      expect(response.status(), query).toBe(400)
      const body = await response.json()
      expect(body.error, query).toBe('invalid_request')
      expect(body.messages, query).toHaveProperty(parameter)
    }
  })
})
