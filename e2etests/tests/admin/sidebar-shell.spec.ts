/**
 * The shell (#1097): a fixed sidebar from 1100px, a burger and drawer between
 * 769px and 1099px, and at every one of those widths every section the session
 * may open is reachable and labelled.
 *
 * Replaces the header overflow spec of #742: the measured "More" menu is gone,
 * and the property it protected — no permitted section unreachable at any
 * width — is asserted here against the new shell.
 *
 * Patterns: 006 (POM), 008 (Assertions)
 */

import { test, expect } from '../../fixtures/pageObjects'
import { MainLayoutPage } from '../../pages/MainLayoutPage'

/** Every section the seeded admin holds, in sidebar order (ADR-0044). */
const ADMIN_SECTIONS = [
  'nav-dashboard',
  'nav-members',
  'nav-registrations',
  'nav-products',
  'nav-journal',
  'nav-settlements',
  'nav-reports',
  'nav-settings',
  'nav-notifications',
  'nav-backups',
  'nav-audit-log',
]

test.describe('Sidebar shell', () => {
  test('every section is reachable and labelled at every width from 769px', async ({ page }) => {
    await page.goto('/dashboard')
    const layout = new MainLayoutPage(page)

    for (const [width, mode] of [
      [1920, 'fixed'],
      [1280, 'fixed'],
      [1100, 'fixed'],
      [1099, 'drawer'],
      [1024, 'drawer'],
      [769, 'drawer'],
    ] as const) {
      await page.setViewportSize({ width, height: 800 })
      await expect.poll(() => layout.getShellMode(), { message: `mode at ${width}px` }).toBe(mode)

      expect(await layout.getVisibleNavTestIds(), `sections at ${width}px`).toEqual(ADMIN_SECTIONS)
      await layout.expectNavigationInLanguage('de')
    }
  })

  test('at 1280 x 800 nothing but the sidebar is pinned', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 })
    await page.goto('/members')
    await expect(page.getByTestId('members-page')).toBeVisible()

    await expect(page.getByTestId('app-footer')).toHaveCount(0)
    await expect(page.locator('header')).toHaveCount(0)
    await expect(page.getByTestId('shell-burger')).toHaveCount(0)
    // Sign-out and the profile are at the foot of the sidebar, one click away.
    await expect(page.getByTestId('header-logout-button')).toBeVisible()
    await expect(page.getByTestId('header-user-badge')).toHaveAttribute('href', '/profile')
  })

  test('the drawer opens from the burger and closes on navigation, Escape and outside click', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1024, height: 768 })
    await page.goto('/dashboard')
    const layout = new MainLayoutPage(page)

    // Navigation closes it.
    await layout.openNavItem('nav-products')
    await expect(page).toHaveURL('/products')
    await layout.expectDrawerClosed()

    // Escape closes it and gives focus back to the burger.
    await layout.openDrawer()
    await page.keyboard.press('Escape')
    await layout.expectDrawerClosed()
    await layout.expectBurgerFocused()

    // A click on the dimmed page closes it.
    await layout.openDrawer()
    await page.getByTestId('sidebar-scrim').click({ position: { x: 900, y: 400 } })
    await layout.expectDrawerClosed()
  })

  test('long names are shown whole and the menu never scrolls sideways', async ({ page }) => {
    // Both names come from the server: a club's name with its environment, and
    // an admin who never set a display name and so carries an address.
    const clubName = 'FRGS Ruderbar (INT)'
    const adminName = 'firstname.lastname@example.com'
    await page.route('**/instance-config', (route) => route.fulfill({ json: { instance_name: clubName } }))
    await page.route('**/auth/profile', async (route) => {
      const response = await route.fetch()
      const body = await response.json()
      await route.fulfill({ response, json: { ...body, admin: { ...body.admin, display_name: adminName } } })
    })
    const layout = new MainLayoutPage(page)

    await page.goto('/dashboard')
    for (const width of [1280, 1024]) {
      await page.setViewportSize({ width, height: 800 })
      if (width === 1024) await layout.openDrawer()
      await layout.expectSidebarShowsWhole(clubName, adminName)
    }
  })

  test('the settings tabs are all in view on a tablet and a small laptop', async ({ page }) => {
    for (const width of [769, 820, 1024, 1280]) {
      await page.setViewportSize({ width, height: 1000 })
      await page.goto('/settings')
      const tabs = page.locator('[data-testid^="settings-tab-"]')
      await expect(tabs).toHaveCount(6)
      for (const tab of await tabs.all()) await expect(tab).toBeInViewport({ ratio: 1 })
    }
  })

  test('the settings tables show their row actions on a tablet', async ({ page }) => {
    await page.setViewportSize({ width: 820, height: 1000 })
    await page.goto('/settings/admin-users')
    await expect(page.locator('[data-testid^="settings-admin-reset-2fa-button-"]').first()).toBeInViewport({ ratio: 1 })

    await page.getByTestId('settings-tab-terminals').click()
    await expect(page.locator('[data-testid^="settings-terminal-revoke-button-"]').first()).toBeInViewport({ ratio: 1 })
  })
})
