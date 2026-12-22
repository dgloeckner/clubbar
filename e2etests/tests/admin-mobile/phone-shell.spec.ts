/**
 * Admin Panel — the phone shell (#1103, epic #1094; decisions 17–19)
 *
 * On a 390 × 844 phone the header used to be 76px for a 60px logo and a
 * sign-out button, the stat cards stacked one per row and every member card
 * carried a full-width button row: the first member appeared after about 500px
 * of scrolling. These tests pin the replacement — a 50px header, "Mehr" as a
 * grouped bottom sheet that ends with the profile and sign-out, two stat tiles
 * side by side, and member cards with both actions as 44px icon buttons.
 *
 * Implements E2E Testing Patterns:
 * - Pattern 001: Test Data Isolation (own member, own admin accounts)
 * - Pattern 002: Authentication Isolation (signing out and the role test use an
 *   isolated admin; the seeded admin's session is never ended)
 * - Pattern 003: Database-Agnostic Assertions (the member is found by search)
 * - Pattern 006: Page Object Model (MainLayoutPage, MembersPage)
 * - Pattern 008: Playwright Assertions & Auto-Waiting
 * - Pattern 009: User-Flow-Based Tests
 *
 * Project config uses `devices['iPhone 14']` (390x844, WebKit).
 */

import { test, expect } from '../../fixtures/pageObjects'
import { MainLayoutPage } from '../../pages/MainLayoutPage'
import { MembersPage } from '../../pages/MembersPage'
import { createIsolatedAdmin, signInAndEnroll } from '../../utils/isolatedAdmin'
import { createMemberViaPage } from '../../utils/members'

/** Every section an admin may open, as the sheet lists it. */
const ADMIN_SHEET = [
  'more-sheet-dashboard',
  'more-sheet-members',
  'more-sheet-registrations',
  'more-sheet-products',
  'more-sheet-journal',
  'tab-settlements',
  'tab-reports',
  'tab-settings',
  'tab-notifications',
  'tab-backups',
  'tab-audit-log',
  'tab-profile',
  'more-sheet-logout',
]

test.describe('Phone shell', () => {
  test('the header is 50px and holds the brand only; the five tabs and the badge slot are unchanged', async ({
    page,
  }) => {
    await page.goto('/members')
    const layout = new MainLayoutPage(page)
    await layout.waitForTabBar()

    expect(await layout.getShellMode()).toBe('phone')
    const header = await layout.measurePhoneHeader()
    expect(header.height).toBe(50)
    // Sign-out left the header (decision 17); it is at the end of the sheet.
    expect(header.buttons).toBe(0)
    expect(header.name.trim().length).toBeGreaterThan(0)

    expect(await layout.getTabBarTestIds()).toEqual([
      'tab-dashboard',
      'tab-members',
      'tab-registrations',
      'tab-products',
      'tab-journal',
      'tab-more',
    ])
  })

  test('"Mehr" lists every section in the sidebar groups, then Profil and Abmelden, and closes three ways', async ({
    page,
  }) => {
    await page.goto('/members')
    const layout = new MainLayoutPage(page)

    await layout.openMoreSheet()
    await layout.expectMoreSheetOpen()
    expect(await layout.getMoreSheetEntryTestIds()).toEqual(ADMIN_SHEET)
    expect(await layout.getMoreSheetGroupTestIds()).toEqual([
      'more-sheet-group-master-data',
      'more-sheet-group-cash',
      'more-sheet-group-system',
    ])
    expect(await layout.getSmallestMoreSheetRowHeight()).toBeGreaterThanOrEqual(44)

    // Escape
    await layout.pressEscape()
    await layout.expectMoreSheetClosed()

    // A tap outside
    await layout.openMoreSheet()
    await layout.tapOutsideMoreSheet()
    await layout.expectMoreSheetClosed()
    await expect(page).toHaveURL(/\/members$/)

    // "Mehr" again
    await layout.openMoreSheet()
    await layout.tapMoreTab()
    await layout.expectMoreSheetClosed()

    // Navigation — a section the bar has no tab for …
    await layout.openMoreSheetEntry('tab-audit-log')
    await expect(page).toHaveURL(/\/audit-log$/)
    await layout.expectMoreSheetClosed()

    // … one it has a tab for …
    await layout.openMoreSheetEntry('more-sheet-products')
    await expect(page).toHaveURL(/\/products$/)
    await layout.expectMoreSheetClosed()

    // … and the profile, which has no other door on a phone.
    await layout.openMoreSheetEntry('tab-profile')
    await expect(page).toHaveURL(/\/profile$/)
    await layout.expectMoreSheetClosed()
  })

  test.describe('as another office', () => {
    // Start logged out: each test signs in as the account it is about.
    test.use({ storageState: { cookies: [], origins: [] } })

    test('a Getränkewart is shown only what it may open, and can sign out from the sheet', async ({
      loginPage,
      page,
      playwright,
    }) => {
      test.setTimeout(120_000)
      const { email, password } = await createIsolatedAdmin(playwright, 'phone-bar', ['getraenkewart'])
      await signInAndEnroll(loginPage, page, email, password, '/products')

      const layout = new MainLayoutPage(page)
      expect(await layout.getTabBarTestIds()).toEqual(['tab-products', 'tab-more'])

      await layout.openMoreSheet()
      expect(await layout.getMoreSheetEntryTestIds()).toEqual([
        'more-sheet-products',
        'tab-reports',
        'tab-profile',
        'more-sheet-logout',
      ])
      // No "System" over an empty space.
      expect(await layout.getMoreSheetGroupTestIds()).toEqual(['more-sheet-group-master-data', 'more-sheet-group-cash'])
      await layout.pressEscape()
      await layout.expectMoreSheetClosed()

      await layout.clickLogout()
      await page.waitForURL('**/login', { timeout: 10000 })

      // Signed out for real, not just sent to the login screen: a section is
      // no longer served.
      await page.goto('/products')
      await expect(page).toHaveURL(/\/login/)
    })
  })
})

test.describe('Members on a phone', () => {
  // The criterion is stated for 390 × 844. The project's iPhone 14 viewport is
  // 390 × 664 — the screen less Safari's own bars — so the size is set here.
  test.use({ viewport: { width: 390, height: 844 } })

  test('at least three member cards are fully visible on arrival, under two stat tiles', async ({ page }) => {
    await page.goto('/members')
    const members = new MembersPage(page)

    // Decision 19: two tiles side by side, and no "Letzte Abrechnung".
    expect(await members.getStatTileTestIds()).toEqual(['stat-card-aktive-mitglieder', 'stat-card-offene-posten'])
    expect(await members.statTilesShareARow()).toBe(true)

    const arrival = await members.measureCardsOnArrival()
    // The page's own share: from the top of the page's content to the first
    // card. It was about 345px; three 115px cards need it to stay under 290.
    expect(arrival.firstCardOffset).toBeLessThanOrEqual(290)
    // A card with every gap chip wrapped onto a second line is the tallest a
    // card gets.
    expect(arrival.tallestCard).toBeLessThanOrEqual(120)
    expect(arrival.smallestTarget).toBeGreaterThanOrEqual(44)

    // "With the notice collapsed": one collapsed notice is about 50px. A
    // second one (scheduler heartbeat *and* backup both unverified) is outside
    // what the criterion describes and is not held to the count.
    if (arrival.noticeHeight <= 60) {
      expect(arrival.fullCards).toBeGreaterThanOrEqual(3)
    }
  })

  test('both card actions open from 44px icon buttons, and the pagination is not pinned', async ({ page }) => {
    await page.goto('/members')
    const members = new MembersPage(page)
    await members.expectPhoneListVisible()

    const prefix = `Phone${Date.now()}`
    const member = await createMemberViaPage(page, {
      firstName: prefix,
      lastName: 'Card',
      email: `${prefix.toLowerCase()}@test.com`,
    })
    await members.search(prefix)

    await members.openEditFromCard(member.id)
    expect(await members.getFormFirstNameValue()).toBe(prefix)
    await members.cancelForm()
    await members.expectFormModalHidden()

    await members.openAnonymizeFromCard(member.id)
    await members.expectAnonymizeConfirmVisible()
    await members.cancelAnonymize()
    await members.expectAnonymizeConfirmHidden()

    // Still there, untouched: both dialogs were cancelled.
    await members.expectCardVisible(member.id)

    expect(await members.isPaginationPinned()).toBe(false)
  })
})
