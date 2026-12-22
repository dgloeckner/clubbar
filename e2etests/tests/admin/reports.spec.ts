/**
 * Reports page (UC-A50), end to end: a purchase made at a terminal through the
 * API has to turn up in the views the page draws from it.
 *
 * Patterns: 001 (each test sells a product nobody else has), 003 (the sale is
 * found by that product's name, never by a total other workers move), 004, 005,
 * 006 and 007 (ReportsPage and its fixture), 008, 009 (one flow per test).
 */

import { expect, test } from '../../fixtures/auth.fixture'
import { serverToday } from '../../utils/dates'
import { seedReportSale } from '../../utils/reportSales'

/** Enough of one product to be among the twenty the bubbles show. */
const PLENTY = 40

test.describe('Reports page', () => {
  test('a purchase appears as a point of light, as a bubble and as a day of use', async ({
    authenticatedRequest,
    authenticatedTerminalRequest,
    reportsPage,
  }) => {
    const sale = await seedReportSale(authenticatedRequest, authenticatedTerminalRequest, {
      count: PLENTY,
      amountCents: 350,
    })

    await reportsPage.goto()
    await reportsPage.expectPeriod(12)
    await reportsPage.expectAllViews()

    await reportsPage.expectBookings(sale.productName, PLENTY)
    await reportsPage.pointAtBooking(sale.productName)
    await reportsPage.expectTooltip(sale.productName, sale.categoryName, /3[.,]50/)
    // The page says what was bought and when, never by whom (ADR-0029).
    expect(await reportsPage.tooltipText()).not.toContain(sale.memberLastName)

    await reportsPage.expectProductBubble(sale.productName)
    await reportsPage.pointAtProduct(sale.productName)
    await reportsPage.expectTooltip(sale.productName, sale.categoryName, String(PLENTY), /140[.,]00/)

    await reportsPage.expectDayOfUse(await serverToday(authenticatedRequest))
  })

  test('the period switch asks for whole calendar months and keeps every view', async ({
    authenticatedRequest,
    authenticatedTerminalRequest,
    reportsPage,
  }) => {
    const sale = await seedReportSale(authenticatedRequest, authenticatedTerminalRequest)
    const today = await serverToday(authenticatedRequest)
    const [year, month] = today.split('-').map(Number)
    const firstDay = (monthsBack: number) =>
      new Date(Date.UTC(year, month - 1 - monthsBack, 1)).toISOString().slice(0, 10)

    await reportsPage.goto()

    expect(await reportsPage.choosePeriod(6)).toEqual({ from: firstDay(5), to: today })
    await reportsPage.expectPeriod(6)
    await reportsPage.expectAllViews()
    await reportsPage.expectBookings(sale.productName, 1)

    expect(await reportsPage.choosePeriod(24)).toEqual({ from: firstDay(23), to: today })
    await reportsPage.expectPeriod(24)
    await reportsPage.expectAllViews()
    await reportsPage.expectBookings(sale.productName, 1)
  })

  test('the race says how both periods stood at the month pointed at', async ({
    authenticatedRequest,
    authenticatedTerminalRequest,
    reportsPage,
  }) => {
    await seedReportSale(authenticatedRequest, authenticatedTerminalRequest)
    await reportsPage.coverPreviousPeriod(null)

    await reportsPage.goto()
    await reportsPage.expectComparison()
    await reportsPage.expectNothingSetApart()
    await reportsPage.pointAtRace()
    await reportsPage.expectTooltip(/Dieser Zeitraum|This period/, /Zeitraum davor|Period before/i, '€')
  })

  test('before the records begin, no figure claims a change and those months are set apart', async ({
    authenticatedRequest,
    authenticatedTerminalRequest,
    reportsPage,
  }) => {
    await seedReportSale(authenticatedRequest, authenticatedTerminalRequest)
    // The records begin with the third month of the twelve shown.
    await reportsPage.coverPreviousPeriod(2)

    await reportsPage.goto()
    await reportsPage.expectAllViews()
    // The figures still stand; only the change against an unrecorded period is gone.
    await reportsPage.expectNoComparison()
    await reportsPage.expectUnrecordedMonthsSetApart()

    // A month nobody recorded says so, rather than "0 €".
    await reportsPage.pointAtRaceStart()
    await reportsPage.expectTooltip(/nicht aufgezeichnet|not recorded/)
    expect(await reportsPage.tooltipText()).not.toMatch(/Dieser Zeitraum|This period|Zeitraum davor|Period before/i)

    // The newest month is recorded and reads as such, without a comparison.
    await reportsPage.pointAtRace()
    await reportsPage.expectTooltip(/Dieser Zeitraum|This period/, '€')
    expect(await reportsPage.tooltipText()).not.toMatch(/Zeitraum davor|Period before|Vorsprung|Lead|nicht aufgezeichnet/i)
  })

  test('a failed load says so and can be repeated', async ({ page, reportsPage }) => {
    let refuse = true
    await page.route('**/reports/overview*', (route) =>
      refuse ? route.fulfill({ status: 500, json: { error: 'server_error', message: 'x' } }) : route.continue()
    )

    await page.goto('/reports')
    await expect(page.getByTestId('report-error')).toBeVisible()

    refuse = false
    await page.getByTestId('report-retry').click()
    await expect(page.getByTestId('report-error')).toBeHidden()
    await reportsPage.expectReachable()
  })
})
