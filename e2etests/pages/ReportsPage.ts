import { Page, expect } from '@playwright/test'
import { BasePage } from './BasePage'

export type ReportMonths = 6 | 12 | 24

/** The curated reports page (UC-A50): one period switch, a fixed set of views. */
export class ReportsPage extends BasePage {
  private readonly root = () => this.page.getByTestId('reports-page')
  private readonly views = () => this.page.getByTestId('report-views')
  private readonly periodButton = (months: ReportMonths) => this.page.getByTestId(`report-period-${months}`)
  private readonly bubble = (product: string) =>
    this.page.locator(`[data-testid="report-bubble"][data-product="${product}"]`)
  private readonly booking = (product: string) =>
    this.page.locator(`[data-testid="report-booking"][data-product="${product}"]`)
  private readonly tooltip = () => this.page.getByTestId('report-tooltip')
  private readonly race = () => this.page.getByTestId('report-race-hit')
  private readonly calendar = () => this.page.getByTestId('report-calendar-scroll')

  constructor(page: Page) {
    super(page)
  }

  async goto() {
    await this.navigate('/reports')
    await this.expectLoaded()
  }

  async expectLoaded() {
    await expect(this.root()).toBeVisible()
    await expect(this.views()).toBeVisible()
    await expect(this.views()).toHaveAttribute('aria-busy', 'false')
  }

  /** The office may open it — whether or not the club has sold anything yet. */
  async expectReachable() {
    await expect(this.root()).toBeVisible()
    await expect(this.views().or(this.page.getByTestId('report-empty'))).toBeVisible()
  }

  async expectNotShown() {
    await expect(this.root()).toBeHidden()
  }

  /** Chooses a period and answers with the days the page then asked for. */
  async choosePeriod(months: ReportMonths): Promise<{ from: string; to: string }> {
    const answered = this.page.waitForResponse(
      (response) => response.url().includes('/reports/overview') && response.status() === 200
    )
    await this.periodButton(months).click()
    const query = new URL((await answered).url()).searchParams
    await this.expectLoaded()
    return { from: query.get('date_from') ?? '', to: query.get('date_to') ?? '' }
  }

  /**
   * Answers every overview request with the backend's real figures, except
   * that the records are said to begin with the timeline bucket numbered
   * `firstRecordedBucket` — or, with null, to cover the period before. Which
   * of the two the shared database holds depends on what other runs left in
   * it; the coverage rule itself is the API suite's to prove. Counting in
   * buckets rather than naming a date keeps the test true whatever today is.
   */
  async coverPreviousPeriod(firstRecordedBucket: number | null) {
    await this.page.route('**/reports/overview*', async (route) => {
      const response = await route.fetch()
      const json = await response.json()
      json.comparison =
        firstRecordedBucket === null
          ? { available: true, records_since: json.previous_period.date_from }
          : { available: false, records_since: json.timeline.points[firstRecordedBucket].start }
      this.recordsSince = json.comparison.records_since
      await route.fulfill({ response, json })
    })
  }

  private recordsSince = ''

  /** The day the records were last said to begin, as the page prints it in either language. */
  private recordsSinceText(): RegExp {
    const [year, month, day] = this.recordsSince.split('-')
    return new RegExp(`${day}\\.${month}\\.${year}|${month}/${day}/${year}`)
  }

  /** Every figure says there is nothing to compare with, and why — none claims a change. */
  async expectNoComparison() {
    const since = this.recordsSinceText()
    for (const kpi of ['revenue', 'bookings', 'members', 'days']) {
      const tile = this.page.getByTestId(`report-kpi-${kpi}`)
      await expect(this.page.getByTestId(`report-kpi-${kpi}-delta`), kpi).toHaveText(/kein Vergleich|no comparison/)
      await expect(tile, kpi).toContainText(since)
      await expect(tile, kpi).not.toContainText(/▲|▼|Zeitraum davor|period before/)
    }
    await expect(this.page.getByTestId('report-race-no-comparison')).toContainText(since)
    await expect(this.page.getByTestId('report-race-lead')).toBeHidden()
    await expect(this.page.getByTestId('report-participation-no-comparison')).toContainText(since)
    await expect(this.page.getByTestId('report-participation-new')).toBeHidden()
  }

  /** The months before the records begin are drawn apart, in every timeline. */
  async expectUnrecordedMonthsSetApart() {
    await expect(this.page.getByTestId('report-spark-unrecorded')).toHaveCount(4)
    await expect(this.page.getByTestId('report-race-unrecorded')).toBeVisible()
  }

  async expectNothingSetApart() {
    await expect(this.page.getByTestId('report-spark-unrecorded')).toHaveCount(0)
    await expect(this.page.getByTestId('report-race-unrecorded')).toHaveCount(0)
  }

  /** Points at the race's first month. */
  async pointAtRaceStart() {
    await this.race().scrollIntoViewIfNeeded()
    await this.race().hover({ position: { x: 2, y: 40 } })
  }

  async expectComparison() {
    for (const kpi of ['revenue', 'bookings', 'members', 'days']) {
      await expect(this.page.getByTestId(`report-kpi-${kpi}`), kpi).toContainText(/Zeitraum davor|period before/)
    }
    await expect(this.page.getByTestId('report-race-lead')).toBeVisible()
    await expect(this.page.getByTestId('report-race-no-comparison')).toBeHidden()
    await expect(this.page.getByTestId('report-participation-new')).toBeVisible()
  }

  async expectPeriod(months: ReportMonths) {
    await expect(this.periodButton(months)).toHaveAttribute('aria-pressed', 'true')
  }

  async expectAllViews() {
    for (const id of ['kpis', 'products', 'peak-hours', 'bookings', 'calendar', 'race', 'participation']) {
      await expect(this.page.getByTestId(`report-${id}`), id).toBeVisible()
    }
    await expect(this.page.getByTestId('report-peak-cell').first()).toBeVisible()
    await expect(this.page.getByTestId('report-calendar-day').first()).toBeAttached()
    await expect(this.page.getByTestId('report-member-dot-lit').first()).toBeVisible()
  }

  async expectBookings(product: string, count: number) {
    await expect(this.booking(product)).toHaveCount(count)
  }

  async expectProductBubble(product: string) {
    await expect(this.bubble(product)).toBeVisible()
  }

  /**
   * Points at a booking and leaves its tooltip open. The event goes to the
   * point itself rather than to its place on the screen, because another
   * worker's sale of the same minute may lie on top of it.
   */
  async pointAtBooking(product: string) {
    await this.booking(product).first().dispatchEvent('pointermove', { pointerType: 'mouse' })
  }

  /** The bubbles float, so none is ever "stable": the card is, and hovering is forced. */
  async pointAtProduct(product: string) {
    await this.page.getByTestId('report-products').scrollIntoViewIfNeeded()
    await this.bubble(product).hover({ force: true })
  }

  async pointAtRace() {
    await this.race().scrollIntoViewIfNeeded()
    await this.race().hover()
  }

  async expectTooltip(...parts: (string | RegExp)[]) {
    await expect(this.tooltip()).toHaveClass(/\bon\b/)
    for (const part of parts) await expect(this.tooltip()).toContainText(part)
  }

  async tooltipText(): Promise<string> {
    return (await this.tooltip().textContent()) ?? ''
  }

  async expectDayOfUse(date: string) {
    await expect(this.page.locator(`[data-testid="report-calendar-day"][data-date="${date}"]`)).toBeAttached()
  }

  /** Nothing on the page pushes it wider than the screen. */
  async expectNoSidewaysScroll() {
    const excess = await this.page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    )
    expect(excess).toBeLessThanOrEqual(0)
  }

  /** The calendar scrolls inside its card, and starts at the newest weeks. */
  async expectCalendarAtNewestWeeks() {
    await expect
      .poll(() =>
        this.calendar().evaluate((element) => ({
          scrolls: element.scrollWidth > element.clientWidth,
          hiddenRight: Math.round(element.scrollWidth - element.clientWidth - element.scrollLeft),
        }))
      )
      .toEqual({ scrolls: true, hiddenRight: 0 })
  }
}
