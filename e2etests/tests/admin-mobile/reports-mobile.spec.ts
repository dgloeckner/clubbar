/**
 * Reports page (UC-A50) on a phone: the same views in one column, nothing
 * pushing the page sideways, and the calendar opened on the newest weeks.
 *
 * Patterns: 001 and 003 (a sale of the test's own, found by name), 005, 006,
 * 007, 008.
 */

import { test } from '../../fixtures/auth.fixture'
import { seedReportSale } from '../../utils/reportSales'

test.describe('Reports page on a phone', () => {
  test('shows every view in one column, the newest weeks first', async ({
    authenticatedRequest,
    authenticatedTerminalRequest,
    reportsPage,
  }) => {
    const sale = await seedReportSale(authenticatedRequest, authenticatedTerminalRequest)

    await reportsPage.goto()
    await reportsPage.expectAllViews()
    await reportsPage.expectNoSidewaysScroll()
    await reportsPage.expectCalendarAtNewestWeeks()
    await reportsPage.expectBookings(sale.productName, 1)
  })

  test('switches the period', async ({ authenticatedRequest, authenticatedTerminalRequest, reportsPage }) => {
    const sale = await seedReportSale(authenticatedRequest, authenticatedTerminalRequest)

    await reportsPage.goto()
    await reportsPage.choosePeriod(24)
    await reportsPage.expectPeriod(24)
    await reportsPage.expectNoSidewaysScroll()
    await reportsPage.expectBookings(sale.productName, 1)
  })
})
