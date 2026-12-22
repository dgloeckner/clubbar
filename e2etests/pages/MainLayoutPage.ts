/**
 * Main Layout Page Object
 *
 * Encapsulates interactions with the shell: sidebar, drawer and the phone header.
 * Implements E2E Testing Pattern 006: Page Object Model
 */

import { Page, expect } from '@playwright/test'
import { BasePage } from './BasePage'

// Navigation labels by language
const NAV_LABELS = {
  de: {
    dashboard: 'Dashboard',
    members: 'Mitglieder',
    products: 'Produkte',
    journal: 'Buchungsjournal',
    settlements: 'Abrechnungen',
    reports: 'Berichte',
    settings: 'Einstellungen',
    auditLog: 'Audit-Log',
  },
  en: {
    dashboard: 'Dashboard',
    members: 'Members',
    products: 'Products',
    journal: 'Journal',
    settlements: 'Settlements',
    reports: 'Reports',
    settings: 'Settings',
    auditLog: 'Audit Log',
  },
}

export class MainLayoutPage extends BasePage {
  // Navigation locators
  private readonly navDashboard = () => this.page.locator('[data-testid="nav-dashboard"]')
  private readonly navMembers = () => this.page.locator('[data-testid="nav-members"]')
  private readonly navProducts = () => this.page.locator('[data-testid="nav-products"]')
  private readonly navJournal = () => this.page.locator('[data-testid="nav-journal"]')
  private readonly navSettlements = () => this.page.locator('[data-testid="nav-settlements"]')
  private readonly navReports = () => this.page.locator('[data-testid="nav-reports"]')
  private readonly navSettings = () => this.page.locator('[data-testid="nav-settings"]')
  private readonly navAuditLog = () => this.page.locator('[data-testid="nav-audit-log"]')
  private readonly headerUserBadge = () => this.page.locator('[data-testid="header-user-badge"]')
  private readonly insufficientRole = () => this.page.locator('[data-testid="insufficient-role-page"]')
  private readonly insufficientRoleHomeLink = () =>
    this.page.locator('[data-testid="insufficient-role-home-link"]')
  private readonly headerLogoutButton = () => this.page.locator('[data-testid="header-logout-button"]')

  constructor(page: Page) {
    super(page)
  }

  /**
   * Wait for the navigation to be visible
   */
  async waitForNavigation() {
    await this.navMembers().waitFor({ state: 'visible', timeout: 10000 })
  }

  async clickProducts() {
    await this.navProducts().click()
    await this.page.waitForURL('**/products', { timeout: 5000 })
  }

  async clickDashboard() {
    await this.navDashboard().click()
    await this.page.waitForURL('**/dashboard', { timeout: 5000 })
  }

  async expectHeaderVisible() {
    await expect(this.navMembers()).toBeVisible()
  }

  async expectUserBadgeContainsText(text: string) {
    await expect(this.headerUserBadge()).toContainText(text)
  }

  /**
   * The admin's name at the foot of the sidebar is the route to /profile from
   * 769px up — the nav carries no profile entry (#138, #1097).
   */
  async expectUserBadgeVisible() {
    await expect(this.headerUserBadge()).toBeVisible()
  }

  /** `aria-label` where one is set, otherwise the visible text (the name). */
  async getUserBadgeAccessibleName(): Promise<string | null> {
    const label = await this.headerUserBadge().getAttribute('aria-label')
    if (label) return label
    return ((await this.headerUserBadge().textContent()) ?? '').trim() || null
  }

  async clickUserBadge() {
    await this.headerUserBadge().click()
    await this.page.waitForURL('**/profile', { timeout: 5000 })
  }

  /**
   * Sign out the way the viewport offers it: the sidebar's button from 769px,
   * the last row of the "Mehr" sheet on a phone (#1103).
   */
  async clickLogout() {
    if ((await this.getShellMode()) === 'phone') {
      await this.openMoreSheet()
      await this.moreSheet().getByTestId('more-sheet-logout').click()
      return
    }
    await this.headerLogoutButton().click()
  }

  /*
   * THE PHONE SHELL (#1103): a 50px header, the tab bar, and the "Mehr" sheet.
   */

  private readonly phoneHeader = () => this.page.getByTestId('phone-header')
  private readonly tabBar = () => this.page.getByTestId('bottom-tab-bar')
  private readonly moreTab = () => this.page.getByTestId('tab-more')
  private readonly moreSheet = () => this.page.getByTestId('more-sheet')
  private readonly moreSheetScrim = () => this.page.getByTestId('more-sheet-scrim')

  async waitForTabBar() {
    await expect(this.tabBar()).toBeVisible({ timeout: 10000 })
  }

  /** The phone header's height and what it holds besides the brand link. */
  async measurePhoneHeader(): Promise<{ height: number; buttons: number; name: string }> {
    await expect(this.phoneHeader()).toBeVisible()
    return this.phoneHeader().evaluate((header) => ({
      height: header.getBoundingClientRect().height,
      buttons: header.querySelectorAll('button').length,
      name: header.querySelector('[data-testid="header-brand-name"]')?.textContent ?? '',
    }))
  }

  /** The tab bar's own entries, left to right. */
  async getTabBarTestIds(): Promise<string[]> {
    await this.waitForTabBar()
    return this.tabBar()
      .locator(':scope > [data-testid^="tab-"]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''))
  }

  async expectRegistrationsBadgeOnTab() {
    await expect(this.page.getByTestId('tab-registrations').getByTestId('registrations-count-badge')).toBeVisible()
  }

  async openMoreSheet() {
    await this.waitForTabBar()
    await this.moreTab().click()
    await expect(this.moreSheet()).toBeVisible()
  }

  async expectMoreSheetOpen() {
    await expect(this.moreSheet()).toBeVisible()
    await expect(this.moreTab()).toHaveAttribute('aria-expanded', 'true')
  }

  async expectMoreSheetClosed() {
    await expect(this.moreSheet()).toBeHidden()
    await expect(this.moreTab()).toHaveAttribute('aria-expanded', 'false')
  }

  /**
   * Every row of the open sheet, top to bottom: sections, then the profile and
   * sign-out. A section the bar has a tab for is `more-sheet-<id>`; one it has
   * no tab for is `tab-<id>`.
   */
  async getMoreSheetEntryTestIds(): Promise<string[]> {
    return this.moreSheet()
      .locator('a[data-testid], button[data-testid]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''))
  }

  /** The sheet's headings, e.g. `more-sheet-group-system`. */
  async getMoreSheetGroupTestIds(): Promise<string[]> {
    return this.moreSheet()
      .locator('[data-testid^="more-sheet-group-"]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''))
  }

  /** The height of the shortest row in the open sheet — its touch target. */
  async getSmallestMoreSheetRowHeight(): Promise<number> {
    const heights = await this.moreSheet()
      .locator('a[data-testid], button[data-testid]')
      .evaluateAll((nodes) => nodes.map((node) => node.getBoundingClientRect().height))
    return Math.min(...heights)
  }

  /** Follow a row of the sheet, opening the sheet first. */
  async openMoreSheetEntry(testId: string) {
    await this.openMoreSheet()
    await this.moreSheet().getByTestId(testId).click()
  }

  /** Tap the dimmed page above the sheet. */
  async tapOutsideMoreSheet() {
    await this.moreSheetScrim().click({ position: { x: 20, y: 20 } })
  }

  async pressEscape() {
    await this.page.keyboard.press('Escape')
  }

  async tapMoreTab() {
    await this.moreTab().click()
  }

  private readonly desktopNav = () => this.page.locator('[data-testid="desktop-nav"]')
  private readonly burger = () => this.page.locator('[data-testid="shell-burger"]')
  private readonly drawer = () => this.page.locator('[data-testid="sidebar-drawer"]')

  /**
   * Wait until the sidebar has rendered its entries.
   *
   * The element exists before the session's roles have arrived, so a bare
   * `waitFor('visible')` can hand back an empty nav — and a `count()` on that
   * reads "the entry is not there" when the truth is "nothing is, yet".
   */
  private async waitForNavReady() {
    await this.desktopNav().waitFor({ state: 'visible', timeout: 10000 })
    await expect(this.desktopNav().locator('[data-testid^="nav-"]').first()).toBeVisible({
      timeout: 10000,
    })
  }

  /**
   * Run `body` with the sidebar on screen (#1097).
   *
   * From 1100px it is pinned and always there; between 769px and 1099px it is
   * a drawer behind the burger, which is opened first and closed afterwards.
   */
  private async withSidebarOpen<T>(body: () => Promise<T>): Promise<T> {
    const viaDrawer = await this.isDrawerMode()
    if (viaDrawer) {
      await this.openDrawer()
    }
    await this.waitForNavReady()
    try {
      return await body()
    } finally {
      if (viaDrawer && (await this.drawer().isVisible())) {
        await this.page.keyboard.press('Escape')
        await expect(this.drawer()).toBeHidden()
      }
    }
  }

  /** Waits for the shell to render, then says whether the nav is behind the burger. */
  private async isDrawerMode(): Promise<boolean> {
    const shell = this.page.locator('[data-testid="app-shell"]')
    await shell.waitFor({ state: 'attached', timeout: 10000 })
    return (await shell.getAttribute('data-shell-mode')) === 'drawer'
  }

  async openDrawer() {
    await this.burger().click()
    await expect(this.drawer()).toBeVisible()
  }

  async expectDrawerClosed() {
    await expect(this.drawer()).toBeHidden()
  }

  /**
   * The club's name, the admin's name and the version are all readable: none is
   * cut (its box holds everything it contains), and the menu has nothing to
   * scroll to sideways.
   */
  async expectSidebarShowsWhole(clubName: string, adminName: string) {
    const sidebar = this.page.getByTestId('sidebar')
    await expect(sidebar.getByTestId('header-brand-name')).toHaveText(clubName)
    await expect(sidebar.getByTestId('header-user-name')).toHaveText(adminName)
    for (const testId of ['header-brand-name', 'header-user-name', 'app-version']) {
      const cut = await sidebar
        .getByTestId(testId)
        .evaluate((el) => el.scrollWidth > el.clientWidth || el.scrollHeight > el.clientHeight + 1)
      expect(cut, `${testId} is cut off`).toBe(false)
    }
    expect(await sidebar.evaluate((el) => el.scrollWidth - el.clientWidth), 'sideways overflow').toBeLessThanOrEqual(0)
  }

  async expectBurgerFocused() {
    await expect(this.burger()).toBeFocused()
  }

  /** The shell mode the layout reports: `fixed`, `drawer` or `phone`. */
  async getShellMode(): Promise<string | null> {
    return this.page.locator('[data-testid="app-shell"]').getAttribute('data-shell-mode')
  }

  /**
   * The sections this session can navigate to, by their test IDs (ADR-0044).
   *
   * Read off the rendered sidebar rather than asserted one locator at a time,
   * so a test can state the whole set an office sees — and fail when an entry
   * the role must not see appears, which per-entry assertions quietly miss.
   */
  async getVisibleNavTestIds(): Promise<string[]> {
    return this.withSidebarOpen(() =>
      this.page
        .locator('[data-testid="desktop-nav"] [data-testid^="nav-"]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''))
    )
  }

  /** The sidebar headings shown, e.g. `sidebar-group-system` (#1097). */
  async getVisibleNavGroupTestIds(): Promise<string[]> {
    return this.withSidebarOpen(() =>
      this.page
        .locator('[data-testid="desktop-nav"] [data-testid^="sidebar-group-"]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''))
    )
  }

  /** Follow a nav entry by test ID, opening the drawer first where there is one. */
  async openNavItem(testId: string) {
    if (await this.isDrawerMode()) {
      await this.openDrawer()
    }
    await this.waitForNavReady()
    const entry = this.desktopNav().locator(`[data-testid="${testId}"]`)
    await expect(entry).toBeVisible()
    await entry.click()
  }

  /** The named refusal screen a role-gated page renders (ADR-0044, #516). */
  async expectInsufficientRoleScreen() {
    await expect(this.insufficientRole()).toBeVisible()
  }

  async expectNoInsufficientRoleScreen() {
    await expect(this.insufficientRole()).toBeHidden()
  }

  async clickInsufficientRoleHomeLink() {
    await this.insufficientRoleHomeLink().click()
  }

  /**
   * Verify all navigation labels are in the expected language
   */
  async expectNavigationInLanguage(lang: 'de' | 'en') {
    const labels = NAV_LABELS[lang]
    await this.withSidebarOpen(async () => {
      await this.expectNavLabels(labels)
    })
  }

  private async expectNavLabels(labels: (typeof NAV_LABELS)['de']) {
    await expect(this.navDashboard()).toContainText(labels.dashboard)
    await expect(this.navMembers()).toContainText(labels.members)
    await expect(this.navProducts()).toContainText(labels.products)
    await expect(this.navJournal()).toContainText(labels.journal)
    await expect(this.navSettlements()).toContainText(labels.settlements)
    await expect(this.navReports()).toContainText(labels.reports)
    await expect(this.navSettings()).toContainText(labels.settings)
    await expect(this.navAuditLog()).toContainText(labels.auditLog)
  }
}
