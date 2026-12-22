/**
 * The shared filter bar (#1102, decision 15): one row at 1280 px on every list
 * page, select buttons that work from the keyboard and announce their value,
 * a set filter highlighted and clearable in place, "Zurücksetzen" only while
 * something is set, and a date range that is one select with fixed spans plus
 * "Eigener Zeitraum".
 *
 * Patterns: 001 (own data — the journal rows are booked here and found by a
 * unique prefix), 003 (counts are of this test's rows only), 005 (test ids),
 * 006 (page objects for the pages that have one), 008 (web-first assertions).
 */

import { test, expect } from '../../fixtures/auth.fixture'
import { JournalPage } from '../../pages/JournalPage'
import { MembersPage } from '../../pages/MembersPage'

/** Every list page that carries the bar, and a filter to set on it (if any). */
const PAGES: Array<{ path: string; bar: string; set?: [filter: string, option: string] }> = [
  { path: '/members', bar: 'members-filter', set: ['sepa', 'invalid'] },
  { path: '/products', bar: 'products-filter', set: ['status', 'inactive'] },
  { path: '/products/categories', bar: 'categories-filter', set: ['status', 'inactive'] },
  { path: '/journal', bar: 'journal-filter', set: ['status', 'open'] },
  { path: '/settlements', bar: 'settlements-filter', set: ['status', 'cancelled'] },
  // The fullest bar: four filters. Its widest state is checked on its own below.
  { path: '/audit-log', bar: 'audit-log-filter', set: ['entity-type', 'member'] },
  { path: '/notifications', bar: 'notifications-filter', set: ['status', 'failed'] },
  { path: '/registrations', bar: 'registrations-filter' },
]

/** Local calendar day, shifted — never `toISOString()`, which shifts the day. */
function isoDay(offsetDays: number): string {
  const d = new Date()
  d.setDate(d.getDate() + offsetDays)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

test.describe('Filter bar', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('is one row at 1280 px on every list page, set filter and reset included', async ({ page }) => {
    for (const { path, bar, set } of PAGES) {
      await page.goto(path)
      const barEl = page.getByTestId(bar)
      await expect(barEl, path).toBeVisible()

      // Controls are 34 px in a 40 px row; a second row would be 76 px or more.
      const oneRow = async (when: string) => {
        const box = await barEl.boundingBox()
        expect(box, `${path} ${when}`).not.toBeNull()
        expect(box!.height, `${path} ${when}: bar height`).toBeLessThanOrEqual(44)
        // Nothing is pushed out of the bar sideways either.
        expect(await barEl.evaluate((el) => el.scrollWidth <= el.clientWidth), `${path} ${when}: no overflow`).toBe(true)
      }
      await oneRow('on arrival')
      await expect(page.getByTestId(`${bar}-reset`), `${path}: no reset while nothing is set`).toHaveCount(0)

      if (!set) continue
      const [filter, option] = set
      await page.getByTestId(`${bar}-${filter}`).click()
      await page.getByTestId(`${bar}-${filter}-option-${option}`).click()
      await expect(page.getByTestId(`${bar}-${filter}`)).toHaveAttribute('data-set', 'true')
      await expect(page.getByTestId(`${bar}-reset`), `${path}: reset while set`).toBeVisible()
      await expect(page.getByTestId(`${bar}-${filter}-clear`)).toBeVisible()
      await oneRow('with a filter set')
    }
  })

  test('audit log stays one row with a typed date range and every filter set', async ({ page }) => {
    await page.goto('/audit-log')
    const bar = page.getByTestId('audit-log-filter')
    await page.getByTestId('audit-log-search-input').fill('x')
    for (const [filter, option] of [['action', 'deactivate'], ['entity-type', 'member']]) {
      await page.getByTestId(`audit-log-filter-${filter}`).click()
      await page.getByTestId(`audit-log-filter-${filter}-option-${option}`).click()
    }
    await page.getByTestId('audit-log-filter-period').click()
    await page.getByTestId('audit-log-filter-period-option-custom').click()
    await page.getByTestId('audit-log-filter-period-from').fill(isoDay(-30))
    await page.getByTestId('audit-log-filter-period-to').fill(isoDay(0))
    await expect(page.getByTestId('audit-log-filter-period-to-value')).toHaveValue(isoDay(0))
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)

    await expect(page.getByTestId('audit-log-filter-reset')).toBeVisible()
    await expect(page.getByTestId('audit-log-filter-count')).toBeVisible()
    const box = await bar.boundingBox()
    expect(box!.height).toBeLessThanOrEqual(44)
  })

  test('members: ten full rows on arrival at 1280 × 800', async ({ page, testTransactions }) => {
    // Own data (Pattern 001): the newest members sort first, so these eleven
    // fill the screen whatever else the database holds.
    const prefix = `Rows${Date.now()}`
    for (let i = 0; i < 11; i++) await testTransactions.createMember(`${prefix}${i}`, 'Row')

    const members = new MembersPage(page)
    await members.navigate()
    const { fullRows, firstRowOffset, noticeHeight } = await members.measureListOnArrival()

    // The page's own share: title, tabs, quick filters, filter bar and table
    // header take 235 px before the first 44 px row. That is what this PR
    // changed, and it holds whatever notice the instance shows above it.
    expect(firstRowOffset).toBeLessThanOrEqual(236)
    // With no notice or the usual one-line notice, that leaves ten rows above
    // the pinned pagination bar. A second notice line costs one of them.
    if (noticeHeight <= 40) expect(fullRows).toBeGreaterThanOrEqual(10)
  })

  test('a select button works from the keyboard and announces its value', async ({ page }) => {
    await page.goto('/products')
    const status = page.getByTestId('products-filter-status')
    await expect(status).toHaveAccessibleName('Status: Alle')
    await expect(status).toHaveAttribute('aria-haspopup', 'listbox')

    await status.focus()
    const listed = page.waitForResponse(
      (resp) => resp.url().includes('/api/admin/products') && new URL(resp.url()).searchParams.get('status') === 'active'
    )
    await page.keyboard.press('ArrowDown') // opens on the current value
    await expect(page.getByRole('listbox', { name: 'Status' })).toBeFocused()
    await page.keyboard.press('ArrowDown') // Alle → Aktiv
    await page.keyboard.press('Enter')
    await listed

    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(status).toHaveAccessibleName('Status: Aktiv')
    await expect(status).toBeFocused()

    // Escape closes without choosing.
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('ArrowDown')
    await page.keyboard.press('Escape')
    await expect(page.getByRole('listbox')).toHaveCount(0)
    await expect(status).toHaveAccessibleName('Status: Aktiv')
  })

  test('journal: set, clear in place, custom range and reset each yield the right rows', async ({
    page,
    testTransactions,
  }) => {
    const prefix = `FBar${Date.now()}`
    const member = await testTransactions.createMember(`${prefix}First`, `${prefix}Last`)
    await testTransactions.createSyncTransaction(member.id, 150, `${prefix} one`)
    await testTransactions.createSyncTransaction(member.id, 250, `${prefix} two`)

    const journal = new JournalPage(page)
    await journal.navigate()
    await journal.waitForPageLoad()
    await journal.search(`${prefix}Last`)
    await journal.waitForTableToLoad()
    await expect.poll(() => journal.getTransactionCount()).toBe(2)
    expect(await journal.getResultCountText()).toContain('2')

    // The default span is not a "set" filter; the search alone offers the reset.
    await journal.expectPeriodSelected('3m')
    await journal.expectFilterSet('period', false)
    await journal.expectFilterSet('status', false)
    await journal.expectResetVisible(true)

    // ── Status: both bookings are unsettled ───────────────────────────
    await journal.filterBySettlementStatus('settled')
    await journal.expectFilterSet('status', true)
    await journal.expectEmptyStateVisible()
    await journal.clearFilter('status')
    await journal.expectFilterSet('status', false)
    await expect.poll(() => journal.getTransactionCount()).toBe(2)

    // ── "Eigener Zeitraum" starts from the range on screen ────────────
    // A window around today keeps both rows; one in the past has neither.
    await journal.setCustomPeriod(isoDay(-2), isoDay(1))
    await journal.expectPeriodSelected('custom')
    await journal.expectFilterSet('period', true)
    await expect.poll(() => journal.getTransactionCount()).toBe(2)

    await journal.setCustomPeriod('2020-01-01', '2020-01-31')
    await journal.expectEmptyStateVisible()

    // Cleared in place: back on the default span, with its rows.
    await journal.clearFilter('period')
    await journal.expectPeriodSelected('3m')
    await expect.poll(() => journal.getTransactionCount()).toBe(2)

    // ── "Zurücksetzen" clears search and filters together ─────────────
    await journal.filterBySettlementStatus('open')
    await expect.poll(() => journal.getTransactionCount()).toBe(2)
    await journal.resetFilters()
    await journal.expectFilterSet('status', false)
    await journal.expectPeriodSelected('3m')
    await journal.expectResetVisible(false)
    await expect(page.getByTestId('journal-search-input')).toHaveValue('')
  })
})
