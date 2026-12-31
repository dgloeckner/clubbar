/**
 * E2E: the Settings tabs have addresses.
 *
 * The open tab used to be component state, so `/settings` was the only address
 * the page had: a dashboard warning about an expiring key opened the admin
 * accounts, a reload threw the admin back to the first tab, and the back button
 * left the page instead of the tab. The tab is the URL now (`/settings/<tab>`),
 * and these tests hold the four things that follow from it.
 *
 * Which tabs and sections each *office* sees is `role-navigation.spec.ts`; this
 * file is about the addresses, as the seeded admin, who may open all of them.
 *
 * Pattern 005: every assertion goes through a `data-testid`.
 * Pattern 006/007: through the Settings page object, not raw locators.
 * Pattern 008: `expect()` for every check, no try-catch.
 */

import { test, expect } from '../../fixtures/pageObjects'
import { SettingsPage } from '../../pages/SettingsPage'

test.describe('Settings tab addresses', () => {
  test('a tab opens from its address, with its content loaded from the API', async ({ page }) => {
    const settings = new SettingsPage(page)

    // The key list is fetched when its section mounts, so a 200 here means the
    // address alone — no click — brought the section up and made its request.
    const keysLoaded = page.waitForResponse(
      (response) =>
        response.url().includes('/api/admin/encryption-keys') &&
        response.request().method() === 'GET' &&
        response.status() === 200,
    )
    await settings.gotoTab('security')
    await keysLoaded

    await settings.expectTabOpen('security')
    await settings.expectSectionVisible('security')
    await settings.expectSectionVisible('credentials')
  })

  test('clicking a tab changes the address, and a reload stays on it', async ({ page }) => {
    const settings = new SettingsPage(page)
    await settings.gotoTab('terminals')

    await settings.clickTab('mail')
    await settings.expectSectionVisible('mail')

    await page.reload()

    await settings.expectTabOpen('mail')
    await settings.expectSectionVisible('mail')
    await settings.expectSectionAbsent('terminals')
  })

  test('the back button walks the tabs instead of leaving the page', async ({ page }) => {
    const settings = new SettingsPage(page)
    await settings.gotoTab('terminals')
    await settings.clickTab('club')
    await settings.clickTab('payments')

    await page.goBack()
    await settings.expectTabOpen('club')
    await settings.expectSectionVisible('instance')

    await page.goBack()
    await settings.expectTabOpen('terminals')
    await settings.expectTerminalsTableVisible()
  })

  test('the bare address and an unknown tab both land on the first tab', async ({ page }) => {
    const settings = new SettingsPage(page)

    await settings.goto()
    await settings.expectTabOpen('terminals')

    await settings.gotoTab('no-such-tab')
    await settings.expectTabOpen('terminals')
    await settings.expectTerminalsTableVisible()
  })

  /**
   * The self-registration switch used to be the third block of the Keys tab.
   * It is on the Club tab, and the Security tab no longer carries it — one
   * home, so an admin who finds it once finds it again.
   */
  test('self-registration is on the Club tab and nowhere else', async ({ page }) => {
    const settings = new SettingsPage(page)

    await settings.gotoTab('club')
    await settings.expectSectionVisible('self-registration')

    await settings.clickTab('security')
    await settings.expectSectionVisible('credentials')
    await settings.expectSectionAbsent('self-registration')
    await expect(page.getByTestId('self-registration-credentials')).toHaveCount(0)
  })
})
