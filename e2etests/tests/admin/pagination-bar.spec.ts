/**
 * The pagination bar (#1100): pinned to the bottom of the list at 1280 × 800,
 * one set of sizes everywhere, and a size remembered per list.
 *
 * Patterns: 001 (own data), 005 (test ids), 008 (assertions). The bar renders
 * only for a list with rows, so the test books one transaction itself — a
 * fresh CI database has no bookings. Members, products and the audit log always
 * have seed rows. Settlements may legitimately be empty on a fresh database
 * (creating one is a whole settlement run), so that list alone is checked only
 * when it has rows. The page size lives in this test's own browser context.
 */

import { test, expect } from '../../fixtures/auth.fixture'

const LISTS: Array<[path: string, testId: string]> = [
  ['/members', 'members-pagination'],
  ['/journal', 'journal'],
  ['/products', 'products-pagination-bottom'],
  ['/settlements', 'settlements'],
  ['/audit-log', 'audit-log-pagination'],
]

test.describe('Pagination bar', () => {
  test.use({ viewport: { width: 1280, height: 800 } })

  test('is visible without scrolling on every list page', async ({ page, testTransactions }) => {
    const member = await testTransactions.createMember(`Pag${Date.now()}`, 'Bar')
    await testTransactions.createSyncTransaction(member.id, 250, 'pagination-bar booking')

    for (const [path, testId] of LISTS) {
      await page.goto(path)
      if (path === '/settlements') {
        await expect(
          page.locator(`[data-testid="${testId}-toolbar"][data-pinned], [data-testid$="empty-state"]`).first()
        ).toBeVisible()
        if ((await page.locator('[data-testid$="empty-state"]').count()) > 0) continue
      }
      // `data-pinned` tells the pagination bar from a page's filter toolbar,
      // which on the journal shares the `<id>-toolbar` test id.
      const bar = page.locator(`[data-testid="${testId}-toolbar"][data-pinned]`)
      await expect(bar, path).toBeInViewport()
      await expect(page.getByTestId(`${testId}-first`)).toHaveCount(0)
      await expect(page.getByTestId(`${testId}-last`)).toHaveCount(0)
    }
  })

  test('offers 10/25/50/100 and remembers the size per list across a reload', async ({ page }) => {
    await page.goto('/members')
    const members = page.getByTestId('members-pagination-page-size-select')
    await expect(members).toHaveValue('25')
    await expect(members.locator('option')).toHaveText(['10', '25', '50', '100'])

    await members.selectOption('50')
    await page.reload()
    await expect(page.getByTestId('members-pagination-page-size-select')).toHaveValue('50')

    // Another list keeps its own size.
    await page.goto('/products')
    await expect(page.getByTestId('products-pagination-bottom-page-size-select')).toHaveValue('25')
  })
})
