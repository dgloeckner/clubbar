/**
 * Clip a1 — the panel in 25 seconds (README hero).
 *
 * What there is, and that all of it is one click away in the sidebar: the
 * dashboard, then one screen from each of the sidebar's groups.
 */
import { test, expect } from '../../fixtures/walkthrough'
import { JournalPage, MembersPage, ProductsPage } from '../../pages'
import { MainLayoutPage } from '../../pages/MainLayoutPage'

test('a1 — the panel in 25 seconds', async ({
  page, capture, authenticatedDashboardPage, reportsPage,
}) => {
  const layout = new MainLayoutPage(page)

  // -- Dashboard, and the sidebar every other screen is reached from --
  await authenticatedDashboardPage.expectPageVisible()
  await expect(page.getByTestId('dashboard-metrics')).toBeVisible()
  for (const group of ['master-data', 'cash', 'system']) {
    await expect(page.getByTestId(`sidebar-group-${group}`)).toBeVisible()
  }
  await capture('The dashboard: what is open, and what needs attention')

  // -- Master data --
  await layout.openNavItem('nav-members')
  const members = new MembersPage(page)
  await members.expectPageVisible()
  await members.expectTableVisible()
  await capture('Members: card, mandate and open tab in one list')

  await layout.openNavItem('nav-products')
  const products = new ProductsPage(page)
  await products.expectPageVisible()
  await expect(page.getByTestId('products-table')).toBeVisible()
  await capture('Products: prices, age limits and categories for the terminal')

  // -- Cash --
  await layout.openNavItem('nav-journal')
  const journal = new JournalPage(page)
  await journal.waitForTableToLoad()
  await expect(page.getByTestId('journal-table')).toBeVisible()
  await capture('The journal: every booking, as the terminals wrote it')

  await layout.openNavItem('nav-reports')
  await reportsPage.expectLoaded()
  await expect(page.getByTestId('report-participation')).toBeVisible()
  await capture('Reports: the club at a glance')

  const calendar = page.getByTestId('report-calendar')
  await calendar.scrollIntoViewIfNeeded()
  await expect(calendar).toBeVisible()
  await capture('…down to every day the bar was used')
})
