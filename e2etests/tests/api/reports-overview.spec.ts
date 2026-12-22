import { test, expect } from '../../fixtures/auth.fixture'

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
 * Isolation (Patterns 001, 003, 004): read-only, and every assertion is on
 * structure or on what the period implies, never on a count other workers'
 * sales could move.
 */

type Overview = {
  period: { date_from: string; date_to: string; days: number }
  previous_period: { date_from: string; date_to: string; days: number }
  summary: Record<string, number>
  previous_summary: Record<string, number>
  timeline: { bucket: string; points: { start: string; revenue_cents: number; transaction_count: number }[] }
  products: { total: number; top: { product_id: string | null; transaction_count: number; revenue_cents: number }[] }
  categories: { category_id: string | null; transaction_count: number; revenue_cents: number }[]
  peak_hours: { weekday: number; hour: number; transaction_count: number }[]
}

const TOTALS = ['revenue_cents', 'transaction_count', 'unique_member_count', 'active_day_count']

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
      'products',
      'categories',
      'peak_hours',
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

    expect(body.products.top.length).toBeLessThanOrEqual(10)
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
