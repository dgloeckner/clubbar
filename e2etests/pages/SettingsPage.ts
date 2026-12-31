import { Page, Locator, expect } from '@playwright/test'
import { TEST_CREDENTIALS } from '../config/test-credentials'
import { generateTotp } from '../utils/totp'
import { acceptInvitation, INVITED_ADMIN_PASSWORD } from '../utils/adminInvitation'

/**
 * Settings Page Object Model
 * Encapsulates interactions with the Settings page
 * Pattern 006: Page Object Model - private locators, public methods
 */
export class SettingsPage {
  readonly page: Page

  // Private locators (Pattern 006)
  private readonly pageContainer: Locator
  private readonly sepaTab: Locator
  private readonly sepaForm: Locator
  private readonly creditorIdInput: Locator
  private readonly creditorNameInput: Locator
  private readonly creditorIbanInput: Locator
  private readonly streetInput: Locator
  private readonly cityInput: Locator
  private readonly countryInput: Locator
  private readonly paymentPrefixInput: Locator
  private readonly mandateTemplateUrlInput: Locator
  private readonly creditorIdWarning: Locator
  private readonly saveButton: Locator
  private readonly cancelButton: Locator
  private readonly errorMessage: Locator
  private readonly successMessage: Locator
  private readonly loadingIndicator: Locator
  private readonly ibanValidationIndicator: Locator
  // Credit limits (ADR-0047, UC-A65) — the treasurer's own section of this page.
  private readonly limitsTab: Locator
  private readonly limitsForm: Locator
  private readonly limitsDefaultInput: Locator
  private readonly limitsDefaultValue: Locator
  private readonly limitsWarnInput: Locator
  private readonly limitsWarnAtValue: Locator
  private readonly limitsHelper: Locator
  private readonly limitsSaveButton: Locator
  private readonly limitsSuccessMessage: Locator
  private readonly limitsDefaultError: Locator

  constructor(page: Page) {
    this.page = page

    // Initialize locators using test IDs (Pattern 005)
    this.pageContainer = page.getByTestId('settings-page')
    // The SEPA form is the first section of the Payments tab.
    this.sepaTab = page.getByTestId('settings-tab-payments')
    this.sepaForm = page.getByTestId('settings-sepa-form')
    this.creditorIdInput = page.getByTestId('settings-sepa-input-creditor_id')
    this.creditorNameInput = page.getByTestId('settings-sepa-input-creditor_name')
    this.creditorIbanInput = page.getByTestId('settings-sepa-input-creditor_iban')
    this.streetInput = page.getByTestId('settings-sepa-input-creditor_address_street')
    this.cityInput = page.getByTestId('settings-sepa-input-creditor_address_city')
    this.countryInput = page.getByTestId('settings-sepa-input-creditor_address_country')
    this.paymentPrefixInput = page.getByTestId('settings-sepa-input-payment_reference_prefix')
    this.mandateTemplateUrlInput = page.getByTestId('settings-sepa-input-mandate_template_url')
    this.creditorIdWarning = page.getByTestId('settings-sepa-alert-warning')
    this.saveButton = page.getByTestId('settings-sepa-save-button')
    this.cancelButton = page.getByTestId('settings-sepa-cancel-button')
    // One banner for the whole page: every tab reports its failures there (#91)
    this.errorMessage = page.getByTestId('settings-error-message')
    this.successMessage = page.getByTestId('settings-sepa-success-message')
    this.loadingIndicator = page.getByTestId('settings-page-loading')
    this.ibanValidationIndicator = page.getByTestId('settings-sepa-validation-creditor_iban')
    // Limits shares the Payments tab with the SEPA form (an admin sees both).
    this.limitsTab = page.getByTestId('settings-tab-payments')
    this.limitsForm = page.getByTestId('settings-limits-form')
    this.limitsDefaultInput = page.getByTestId('settings-limits-input-default')
    this.limitsDefaultValue = page.getByTestId('settings-limits-input-default-value')
    this.limitsWarnInput = page.getByTestId('settings-limits-input-warn')
    this.limitsWarnAtValue = page.getByTestId('settings-limits-warn-at')
    this.limitsHelper = page.getByTestId('settings-limits-helper-default')
    this.limitsSaveButton = page.getByTestId('settings-limits-save-button')
    this.limitsSuccessMessage = page.getByTestId('settings-limits-success-message')
    this.limitsDefaultError = page.getByTestId('settings-limits-error-default')
  }

  // ── Credit limits tab (ADR-0047, UC-A65) ─────────────────────────────────

  /** Open the tab carrying Limits. For a Kassenwart it is already open — see #562. */
  async openLimitsTab() {
    await this.limitsTab.click()
    await expect(this.limitsForm).toBeVisible()
  }

  /** The tabs this caller can actually see, in the order they are rendered. */
  async getVisibleTabTestIds(): Promise<string[]> {
    return await this.page
      .locator('[data-testid^="settings-tab-"]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''))
  }

  /**
   * The sections the open tab shows this caller, in render order.
   *
   * A tab is a heading and a section is the grant (`SETTINGS_SECTION_ROLES`),
   * so "what may this office see" is asked of the sections: a Kassenwart and
   * an admin both open Payments, and find different things on it.
   */
  async getVisibleSectionTestIds(): Promise<string[]> {
    return await this.page
      .locator('[data-testid^="settings-section-"]:not([data-testid^="settings-section-title-"])')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('data-testid') ?? ''))
  }

  /** Open Settings on one tab by its address, as a bookmark or a dashboard link does. */
  async gotoTab(tab: string) {
    await this.page.goto(`/settings/${tab}`)
    await this.pageContainer.waitFor({ state: 'visible' })
  }

  /** Expect this tab to be the open one — the address and the tab bar agree. */
  async expectTabOpen(tab: string) {
    await expect(this.page).toHaveURL(new RegExp(`/settings/${tab}$`))
    await expect(this.page.getByTestId(`settings-tab-${tab}`)).toHaveAttribute('aria-selected', 'true')
  }

  async clickTab(tab: string) {
    await this.page.getByTestId(`settings-tab-${tab}`).click()
    await this.expectTabOpen(tab)
  }

  async expectSectionVisible(section: string) {
    await expect(this.page.getByTestId(`settings-section-${section}`)).toBeVisible()
  }

  async expectSectionAbsent(section: string) {
    await expect(this.page.getByTestId(`settings-section-${section}`)).toHaveCount(0)
  }

  async expectLimitsFormVisible() {
    await expect(this.limitsForm).toBeVisible()
  }

  /**
   * The ceiling the form will send, in canonical `500.00` form — the field's
   * hidden value, not its locale-formatted text ("500,00" in German).
   */
  async getClubDefaultLimit(): Promise<string> {
    return await this.limitsDefaultValue.inputValue()
  }

  async getWarnThresholdPercent(): Promise<string> {
    return await this.limitsWarnInput.inputValue()
  }

  /** The derived figure the tab shows, so the treasurer need not compute it. */
  async getWarnAtText(): Promise<string> {
    return (await this.limitsWarnAtValue.textContent()) ?? ''
  }

  async getLimitsHelperText(): Promise<string> {
    return (await this.limitsHelper.textContent()) ?? ''
  }

  /**
   * Set both numbers and save, waiting for the PATCH so the caller can read
   * back what was stored without racing the request.
   */
  async setCreditLimits(defaultEuros: string, warnPercent: string) {
    await this.limitsDefaultInput.fill(defaultEuros)
    await this.limitsWarnInput.fill(warnPercent)
    await Promise.all([
      this.page.waitForResponse(
        (response) =>
          response.url().includes('/api/admin/credit-limit-config') &&
          response.request().method() === 'PATCH',
      ),
      this.limitsSaveButton.click(),
    ])
  }

  /**
   * Type both numbers and click save without waiting for a request.
   *
   * For the values the form itself refuses: no PATCH is sent, so the waiting
   * form of this would sit out its timeout before the assertion that matters.
   */
  async setCreditLimitsExpectingRefusal(defaultEuros: string, warnPercent: string) {
    await this.limitsDefaultInput.fill(defaultEuros)
    await this.limitsWarnInput.fill(warnPercent)
    await this.limitsSaveButton.click()
  }

  async expectLimitsSaved() {
    await expect(this.limitsSuccessMessage).toBeVisible()
  }

  async expectLimitsRejected() {
    await expect(this.limitsDefaultError).toBeVisible()
  }

  /**
   * Navigate to settings page
   */
  async goto() {
    await this.page.goto('/settings')
    await this.pageContainer.waitFor({ state: 'visible' })
  }

  /**
   * Wait for page to load (loading indicator disappears or content appears)
   */
  async waitForLoad() {
    try {
      // Try to wait for loading indicator to disappear
      await this.page.getByTestId('settings-page-loading').waitFor({ state: 'hidden', timeout: 5000 })
    } catch {
      // Loading indicator may not appear, that's ok
    }

    // Whichever tab the caller landed on, it has rendered once it shows a
    // section. Which tab that is depends on the caller's roles — Terminals for
    // an admin, Payments for a Kassenwart — so no particular panel is named.
    await this.page
      .locator('[data-testid^="settings-section-"]')
      .first()
      .waitFor({ state: 'visible', timeout: 10000 })
  }

  /**
   * Get current creditor ID value
   */
  async getCreditorIdValue(): Promise<string> {
    return await this.creditorIdInput.inputValue()
  }

  /**
   * Get current creditor name value
   */
  async getCreditorNameValue(): Promise<string> {
    return await this.creditorNameInput.inputValue()
  }

  /**
   * Get current IBAN value
   */
  async getIbanValue(): Promise<string> {
    return await this.creditorIbanInput.inputValue()
  }

  /**
   * Get current street value
   */
  async getStreetValue(): Promise<string> {
    return await this.streetInput.inputValue()
  }

  /**
   * Get current city value
   */
  async getCityValue(): Promise<string> {
    return await this.cityInput.inputValue()
  }

  /**
   * Get current country value
   */
  async getCountryValue(): Promise<string> {
    return await this.countryInput.inputValue()
  }

  /**
   * Get current payment reference prefix value
   */
  async getPaymentReferencePrefixValue(): Promise<string> {
    return await this.paymentPrefixInput.inputValue()
  }

  /**
   * Get current mandate template URL value (#360/#456)
   */
  async getMandateTemplateUrlValue(): Promise<string> {
    return await this.mandateTemplateUrlInput.inputValue()
  }

  /**
   * Fill SEPA configuration form with provided data
   */
  async fillSepaConfig(data: {
    creditor_id?: string
    creditor_name?: string
    creditor_iban?: string
    creditor_address_street?: string
    creditor_address_city?: string
    creditor_address_country?: string
    payment_reference_prefix?: string
    mandate_template_url?: string
  }) {
    if (data.creditor_id !== undefined) {
      // Only fill if not disabled (immutability check)
      const disabled = await this.creditorIdInput.isDisabled()
      if (!disabled) {
        await this.creditorIdInput.fill(data.creditor_id)
      }
    }

    if (data.creditor_name !== undefined) {
      await this.creditorNameInput.fill(data.creditor_name)
    }

    if (data.creditor_iban !== undefined) {
      await this.creditorIbanInput.fill(data.creditor_iban)
    }

    if (data.creditor_address_street !== undefined) {
      await this.streetInput.fill(data.creditor_address_street)
    }

    if (data.creditor_address_city !== undefined) {
      await this.cityInput.fill(data.creditor_address_city)
    }

    if (data.creditor_address_country !== undefined) {
      await this.countryInput.fill(data.creditor_address_country)
    }

    if (data.payment_reference_prefix !== undefined) {
      await this.paymentPrefixInput.fill(data.payment_reference_prefix)
    }

    if (data.mandate_template_url !== undefined) {
      await this.mandateTemplateUrlInput.fill(data.mandate_template_url)
    }
  }

  /**
   * Clear all form fields
   */
  async clearForm() {
    // The creditor ID is disabled once set (immutable, ADR-0007)
    if (!(await this.creditorIdInput.isDisabled())) {
      await this.creditorIdInput.clear()
    }
    await this.creditorNameInput.clear()
    await this.creditorIbanInput.clear()
    await this.streetInput.clear()
    await this.cityInput.clear()
    await this.countryInput.clear()
    await this.paymentPrefixInput.clear()
  }

  /**
   * Click save button
   */
  async save() {
    await this.saveButton.click()
  }

  /**
   * Click save and wait for the write to reach the backend.
   * Returns the HTTP method and status of the save request, so a test can
   * assert the request the frontend actually made.
   */
  async saveAndWaitForResponse(): Promise<{ method: string; status: number; reason: string | null }> {
    // Watcher set up before the click to avoid a race with a fast response
    const responsePromise = this.page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/admin/sepa-config') &&
        ['POST', 'PATCH'].includes(resp.request().method()),
      { timeout: 15000 },
    )
    await this.save()
    const response = await responsePromise
    // A refusal names its reason (Pattern 019); a success has none to read.
    const reason = response.ok() ? null : ((await response.json()).reason ?? null)
    return { method: response.request().method(), status: response.status(), reason }
  }

  /**
   * Click cancel button
   */
  async cancel() {
    await this.cancelButton.click()
  }

  /**
   * Check if creditor ID field is disabled (immutability)
   */
  async isCreditorIdDisabled(): Promise<boolean> {
    return await this.creditorIdInput.isDisabled()
  }

  /**
   * Expect the creditor ID to be locked: disabled input plus the warning
   * explaining that it cannot be changed after initial setup (ADR-0007)
   */
  async expectCreditorIdLocked() {
    // Pattern 008: Use Playwright assertions
    await expect(this.creditorIdInput).toBeDisabled()
    await expect(this.creditorIdWarning).toBeVisible()
  }

  /**
   * Get error message text (returns null if not visible)
   */
  async getErrorMessage(): Promise<string | null> {
    if (await this.errorMessage.count() === 0) {
      return null
    }
    return await this.errorMessage.textContent()
  }

  /**
   * Get success message text (returns null if not visible)
   */
  async getSuccessMessage(): Promise<string | null> {
    if (await this.successMessage.count() === 0) {
      return null
    }
    return await this.successMessage.textContent()
  }

  /**
   * Expect error message to be visible
   */
  async expectErrorMessage() {
    // Pattern 008: Use Playwright assertions instead of try-catch
    await expect(this.errorMessage).toBeVisible()
  }

  /**
   * Expect the error message to be visible and to say this
   */
  async expectErrorMessageMatching(text: RegExp) {
    await expect(this.errorMessage).toHaveText(text)
  }

  /**
   * Expect error message to be hidden
   */
  async expectNoErrorMessage() {
    // Pattern 008: Use Playwright assertions
    await expect(this.errorMessage).not.toBeVisible()
  }

  /**
   * Expect success message to be visible
   */
  async expectSuccessMessage() {
    // Pattern 008: Use Playwright assertions
    await expect(this.successMessage).toBeVisible()
  }

  /**
   * Expect form to be visible
   */
  async expectFormVisible() {
    // Pattern 008: Use Playwright assertions
    await expect(this.sepaForm).toBeVisible()
  }

  /**
   * Expect page to be visible
   */
  async expectPageVisible() {
    // Pattern 008: Use Playwright assertions
    await expect(this.pageContainer).toBeVisible()
  }

  /**
   * Expect save button to be enabled
   */
  async expectSaveButtonEnabled() {
    // Pattern 008: Use Playwright assertions
    await expect(this.saveButton).toBeEnabled()
  }

  /**
   * Expect save button to be disabled
   */
  async expectSaveButtonDisabled() {
    // Pattern 008: Use Playwright assertions
    await expect(this.saveButton).toBeDisabled()
  }

  /**
   * Expect the tab carrying the SEPA form to be visible
   */
  async expectSepaTabVisible() {
    // Pattern 008: Use Playwright assertions
    await expect(this.sepaTab).toBeVisible()
  }

  async expectIbanValidIndicator() {
    await expect(this.ibanValidationIndicator).toBeVisible()
    await expect(this.ibanValidationIndicator).toContainText('✓')
  }

  async expectIbanInvalidIndicator() {
    await expect(this.ibanValidationIndicator).toBeVisible()
    await expect(this.ibanValidationIndicator).toContainText('✗')
  }

  /**
   * Open the Payments tab, where the SEPA form is the first section
   */
  async clickSepaTab() {
    await this.sepaTab.click()
    // Wait for SEPA form to appear (SEPA config is loaded on page mount, not on tab switch)
    await this.sepaForm.waitFor({ state: 'visible' })
  }

  // ==================== Admin Users Tab ====================

  /**
   * Click admin users tab to switch to that tab
   */
  async clickAdminUsersTab() {
    const adminUsersTab = this.page.getByTestId('settings-tab-admin-users')
    await adminUsersTab.click()
    // Wait for admin users content to appear
    await this.page.getByTestId('settings-admin-users-table').waitFor({ state: 'visible' })
  }

  /**
   * Expect admin users tab to be visible
   */
  async expectAdminUsersTabVisible() {
    await expect(this.page.getByTestId('settings-tab-admin-users')).toBeVisible()
  }

  /**
   * Click create admin button
   */
  async clickCreateAdminButton() {
    await this.page.getByTestId('settings-admin-create-button').click()
    // Wait for modal to appear
    await this.page.getByTestId('settings-admin-create-modal').waitFor({ state: 'visible' })
  }

  /**
   * Fills the create form, credential included: creating an admin user mints
   * a full-privilege peer account, so the form asks for a step-up in the same
   * sitting (#499).
   */
  async fillCreateAdminForm(data: {
    email: string
    display_name: string
    locale?: string
    /** Defaults to `['admin']` — every role set is a click, none pre-checked. */
    roles?: Array<'admin' | 'kassenwart' | 'getraenkewart'>
  }) {
    if (data.email) {
      await this.page.getByTestId('settings-admin-create-email').fill(data.email)
    }
    if (data.display_name) {
      await this.page.getByTestId('settings-admin-create-display-name').fill(data.display_name)
    }
    if (data.locale) {
      // LanguageSelector is a custom dropdown, not a native select
      await this.page.getByTestId('settings-admin-create-locale-trigger').click()
      await this.page.getByTestId(`settings-admin-create-locale-option-${data.locale}`).click()
    }
    // Set-to, not click-blindly: the modal can carry a role selection over
    // from an earlier rejected submit in the same test (e.g. a validation
    // test that first submits invalid data, then fixes it and resubmits in
    // the same open modal) — a raw click toggles whatever is already there,
    // which can silently uncheck the target role a second call meant to set.
    const target = data.roles ?? ['admin']
    for (const role of ['admin', 'kassenwart', 'getraenkewart'] as const) {
      const checkbox = this.page.getByTestId(`settings-admin-create-role-checkbox-${role}`)
      const wantChecked = target.includes(role)
      if ((await checkbox.isChecked()) !== wantChecked) {
        await this.page.getByTestId(`settings-admin-create-role-option-${role}`).click()
      }
    }
    await this.fillStepUpCredential()
  }

  /**
   * Click create admin confirm button
   */
  async clickCreateAdminConfirm() {
    await this.page.getByTestId('settings-admin-create-confirm-button').click()
  }

  /**
   * Check if create admin modal is visible
   */
  async isCreateAdminModalVisible(): Promise<boolean> {
    return await this.page.getByTestId('settings-admin-create-modal').count() > 0
  }

  /**
   * Close create admin modal by clicking cancel
   */
  async closeCreateAdminModal() {
    await this.page.getByTestId('settings-admin-create-cancel-button').click()
  }

  async expectCreateAdminModalHidden() {
    await expect(this.page.getByTestId('settings-admin-create-modal')).toBeHidden()
  }

  /**
   * What the create admin modal currently holds — a cancelled entry must not
   * still be sitting there when it is opened again (#131)
   */
  async getCreateAdminFormValues(): Promise<{ email: string; display_name: string }> {
    return {
      email: await this.page.getByTestId('settings-admin-create-email').inputValue(),
      display_name: await this.page.getByTestId('settings-admin-create-display-name').inputValue(),
    }
  }

  /**
   * Click the create admin modal backdrop (outside the dialog).
   * A half-typed entry must survive this — see #131.
   */
  async clickCreateAdminModalBackdrop() {
    await this.page.getByTestId('settings-admin-create-modal').click({ position: { x: 5, y: 5 } })
  }

  /**
   * What the create terminal modal currently holds — see above (#131)
   */
  async getCreateTerminalFormValues(): Promise<{ name: string; device_id: string }> {
    return {
      name: await this.page.getByTestId('settings-terminal-create-name').inputValue(),
      device_id: await this.page.getByTestId('settings-terminal-create-device-id').inputValue(),
    }
  }

  /**
   * Expect the create admin modal to report a failure, and to stay open so the
   * typed values are still there to correct (#91)
   */
  async expectCreateAdminModalError(): Promise<string> {
    const modalError = this.page.getByTestId('settings-admin-create-error')
    await expect(modalError).toBeVisible()
    await expect(this.page.getByTestId('settings-admin-create-modal')).toBeVisible()
    return (await modalError.textContent()) ?? ''
  }

  /**
   * Expect the create admin modal to reject a field before anything is sent
   */
  async expectCreateAdminFieldError(field: 'email' | 'display-name') {
    await expect(this.page.getByTestId(`settings-admin-create-${field}-error`)).toBeVisible()
  }

  /**
   * Expect the create terminal modal to report a failure, and to stay open so
   * the typed values are still there to correct (#91)
   */
  async expectCreateTerminalModalError(): Promise<string> {
    const modalError = this.page.getByTestId('settings-terminal-create-error')
    await expect(modalError).toBeVisible()
    await expect(this.page.getByTestId('settings-terminal-create-modal')).toBeVisible()
    return (await modalError.textContent()) ?? ''
  }

  /**
   * Expect the create terminal modal to reject a field before anything is sent
   */
  async expectCreateTerminalFieldError(field: 'name' | 'device-id') {
    await expect(this.page.getByTestId(`settings-terminal-create-${field}-error`)).toBeVisible()
  }

  /**
   * The secret a `SecretDisplayModal` is currently showing, or null when that
   * modal is not on screen.
   *
   * Parameterised by test-id prefix because the same component now serves two
   * one-time secrets in this tab: the password a reset produces, and the
   * invitation link a creation produces (migration 058). One implementation,
   * so a change to the modal cannot make one of them silently untested.
   */
  private async getDisplayedSecret(prefix: string): Promise<string | null> {
    const modal = this.page.getByTestId(`${prefix}-modal`)
    if (await modal.count() === 0) {
      return null
    }
    const text = await this.page.getByTestId(`${prefix}-display`).textContent()
    return text?.trim() || null
  }

  /**
   * Get generated password from password display modal
   */
  async getGeneratedPassword(): Promise<string | null> {
    return this.getDisplayedSecret('settings-admin-password')
  }

  // ==================== Invitation modal (migration 058) ====================

  /**
   * The invitation link the create — or resend — flow just produced.
   *
   * This is what the create flow shows now: an account is created with no
   * password at all, so there is no password to display.
   */
  async getInvitationLink(): Promise<string | null> {
    return this.getDisplayedSecret('settings-admin-invitation')
  }

  async waitForInvitationModal() {
    await expect(this.page.getByTestId('settings-admin-invitation-modal')).toBeVisible({ timeout: 5000 })
  }

  async expectInvitationModalVisible() {
    await expect(this.page.getByTestId('settings-admin-invitation-modal')).toBeVisible()
  }

  async expectInvitationModalHidden() {
    await expect(this.page.getByTestId('settings-admin-invitation-modal')).toBeHidden()
  }

  async closeInvitationModal() {
    await this.page.getByTestId('settings-admin-invitation-close-button').click()
  }

  async copyInvitationToClipboard() {
    await this.page.getByTestId('settings-admin-invitation-copy-button').click()
  }

  async expectInvitationCopyConfirmed() {
    await expect(this.page.getByTestId('settings-admin-invitation-copy-status')).toBeVisible()
  }

  async expectInvitationCopyFailed() {
    await expect(this.page.getByTestId('settings-admin-invitation-copy-error')).toBeVisible()
  }

  /** Click beside the invitation dialog — a one-time secret must survive it (#126). */
  async clickInvitationModalBackdrop() {
    await this.page.getByTestId('settings-admin-invitation-modal').click({ position: { x: 5, y: 5 } })
  }

  /** The "waiting for their invitation" marker on an account's row. */
  async expectInvitationPending(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }
    await expect(this.page.getByTestId(`settings-admin-user-invitation-badge-${adminId}`)).toBeVisible()
  }

  /**
   * Send a pending account a replacement invitation.
   *
   * The button stands where the password reset does for an onboarded account —
   * the two are mutually exclusive, because an account that has never had a
   * password has nothing to reset.
   */
  async clickResendInvitationButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    await this.page.getByTestId(`settings-admin-resend-invitation-button-${adminId}`).click()
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 5000 })
    await this.fillStepUpCredential()
    await this.page.getByTestId('confirm-dialog-ok').click()
    await this.page.getByTestId('settings-admin-invitation-modal').waitFor({ state: 'visible' })
  }

  /**
   * Walk the invitation the modal is currently showing, then dismiss it —
   * leaving the account with a password and out of the "pending" state.
   *
   * A test that wants to exercise something an *onboarded* account can do (a
   * password reset, say) has to do this first, because a pending account is
   * deliberately not offered those actions. The accept goes through the real,
   * public endpoint — from a session-less context, as an invitee's browser is
   * — so this keeps the UI tests honest about the flow rather than reaching
   * into the database.
   *
   * @returns The password the account now has.
   */
  async acceptInvitationFromModal(): Promise<string> {
    const link = await this.getInvitationLink()
    if (!link) {
      throw new Error('No invitation link on screen to accept')
    }

    // The token is the link's fragment — it is never a path segment, so that
    // no web server in front of the installation logs it.
    //
    // Sent from a context of its own rather than through `page.request`, which
    // shares the browser's cookie jar: accepting ends the caller's session
    // (#798), so accepting there would sign the page under test out mid-test.
    await acceptInvitation(link.slice(link.indexOf('#') + 1))

    await this.closeInvitationModal()

    return INVITED_ADMIN_PASSWORD
  }

  /**
   * Re-fetch the admin list, so a row's state reflects something that changed
   * outside the panel — an invitation accepted through the public endpoint,
   * for instance, which the page has no way to hear about.
   */
  async reloadAdminUsers() {
    const loaded = this.page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/admin/admin-users') &&
        resp.request().method() === 'GET' &&
        resp.status() === 200,
    )
    await this.page.reload()
    await this.clickAdminUsersTab()
    await loaded
  }

  /** True when the row offers a password reset — i.e. the account is onboarded. */
  async hasResetPasswordButton(email: string): Promise<boolean> {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }
    return (await this.page.getByTestId(`settings-admin-reset-password-button-${adminId}`).count()) > 0
  }

  /**
   * Copy password to clipboard from password display modal.
   * The modal stays open — the copy has to be confirmed before the one-time
   * secret may be discarded.
   */
  async copyPasswordToClipboard() {
    await this.page.getByTestId('settings-admin-password-copy-button').click()
  }

  /**
   * Expect the password modal to confirm a successful clipboard write
   */
  async expectPasswordCopyConfirmed() {
    await expect(this.page.getByTestId('settings-admin-password-copy-status')).toBeVisible()
  }

  /**
   * Expect the password modal to report a failed clipboard write
   */
  async expectPasswordCopyFailed() {
    await expect(this.page.getByTestId('settings-admin-password-copy-error')).toBeVisible()
  }

  /**
   * Click the password modal backdrop (outside the dialog).
   * A one-time secret must survive this — see #126.
   */
  async clickPasswordModalBackdrop() {
    await this.page.getByTestId('settings-admin-password-modal').click({ position: { x: 5, y: 5 } })
  }

  /**
   * Expect the password modal to still be showing the secret
   */
  async expectPasswordModalVisible() {
    await expect(this.page.getByTestId('settings-admin-password-modal')).toBeVisible()
  }

  /**
   * Expect the password modal to be gone
   */
  async expectPasswordModalHidden() {
    await expect(this.page.getByTestId('settings-admin-password-modal')).toBeHidden()
  }

  /**
   * Close password display modal by acknowledging that the secret was saved
   */
  async closePasswordModal() {
    const closeButton = this.page.getByTestId('settings-admin-password-close-button')
    await closeButton.click()
  }

  /**
   * Get admin user count in table by counting rows.
   *
   * There is always at least one admin (the authenticated caller), so the
   * first row appearing is a safe signal that the list has finished
   * rendering - unlike `waitForResponse` on the list request, which only
   * confirms the data arrived, not that React has painted it yet.
   */
  async getAdminUserCount(): Promise<number> {
    const rows = this.page.locator('[data-testid^="settings-admin-user-row-"]')
    await rows.first().waitFor({ state: 'attached', timeout: 5000 })
    return await rows.count()
  }

  /**
   * Find admin user row by email text content
   */
  private async findAdminUserRowByEmail(email: string) {
    // Wait for the admin users list to finish loading before searching.
    // After a GET response, adminUsersLoading may still be true and the rows are
    // not yet in the DOM. Waiting for ANY row to appear ensures the list has rendered.
    // If no rows exist at all (empty list), the wait times out silently and count() returns 0.
    await this.page
      .locator('[data-testid^="settings-admin-user-row-"]')
      .first()
      .waitFor({ state: 'attached', timeout: 5000 })
      .catch(() => {})

    // Use Playwright's filter() for efficient row lookup without iterating all rows
    const row = this.page
      .locator('[data-testid^="settings-admin-user-row-"]')
      .filter({ has: this.page.locator(`[data-testid^="settings-admin-user-email-"]:text-is("${email}")`) })
    const count = await row.count()
    if (count === 0) {
      return null
    }
    return row.first()
  }

  /**
   * Get admin user ID by email (needed for button test IDs)
   */
  private async getAdminUserIdByEmail(email: string): Promise<string | null> {
    const row = await this.findAdminUserRowByEmail(email)
    if (!row) {
      return null
    }
    const rowTestId = await row.getAttribute('data-testid')
    if (!rowTestId) {
      return null
    }
    // Extract ID from data-testid like "settings-admin-user-row-<id>"
    return rowTestId.replace('settings-admin-user-row-', '')
  }

  /**
   * Get admin user by email
   */
  async getAdminUserByEmail(email: string) {
    const row = await this.findAdminUserRowByEmail(email)
    if (!row) {
      return null
    }

    const emailText = await row.locator('[data-testid^="settings-admin-user-email-"]').textContent()
    const nameText = await row.locator('[data-testid^="settings-admin-user-name-"]').textContent()
    // Status is determined by the toggle button's aria-pressed attribute
    const toggleBtn = row.locator('[data-testid^="settings-admin-user-toggle-"]')
    const isPressed = await toggleBtn.getAttribute('aria-pressed')
    const status = isPressed === 'true' ? 'active' : 'inactive'

    return {
      email: emailText?.trim() || '',
      displayName: nameText?.trim() || '',
      status,
    }
  }

  /**
   * The role badge labels shown on this admin's row (desktop table or mobile
   * card — the badge test IDs are the same in both, `settings-admin-user-
   * role-badge-<id>-<role>`).
   */
  async getAdminUserRoles(email: string): Promise<string[]> {
    const row = await this.findAdminUserRowByEmail(email)
    if (!row) {
      return []
    }

    const badges = row.locator('[data-testid^="settings-admin-user-role-badge-"]')
    return await badges.allTextContents()
  }

  /**
   * How many rows carry this email. Counting a known email instead of the whole
   * table (Pattern 003) keeps the assertion valid while other workers add rows,
   * and survives a list that is still reloading.
   */
  async countAdminUsersWithEmail(email: string): Promise<number> {
    return await this.page.locator(`[data-testid^="settings-admin-user-email-"]:text-is("${email}")`).count()
  }

  /**
   * Click edit button for admin user by email
   */
  async clickEditAdminButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    await this.page.getByTestId(`settings-admin-edit-button-${adminId}`).click()
    // Wait for edit modal to appear
    await this.page.getByTestId('settings-admin-edit-modal').waitFor({ state: 'visible' })
  }

  /**
   * Fill edit admin form
   */
  async fillEditAdminForm(data: {
    email?: string
    display_name?: string
    locale?: string
    /** Toggles this role's checkbox (see `toggleRole` for what one click does). */
    toggleRole?: 'admin' | 'kassenwart' | 'getraenkewart'
  }) {
    if (data.email) {
      const emailInput = this.page.getByTestId('settings-admin-edit-email')
      await emailInput.fill(data.email)
    }
    if (data.display_name) {
      const nameInput = this.page.getByTestId('settings-admin-edit-display-name')
      await nameInput.fill(data.display_name)
    }
    if (data.locale) {
      // LanguageSelector is a custom dropdown, not a native select
      await this.page.getByTestId('settings-admin-edit-locale-trigger').click()
      await this.page.getByTestId(`settings-admin-edit-locale-option-${data.locale}`).click()
    }
    if (data.toggleRole) {
      await this.page.getByTestId(`settings-admin-edit-role-option-${data.toggleRole}`).click()
    }
  }

  /**
   * Fill the step-up fields the Edit modal shows once its role selection has
   * actually moved away from what the account held when it was opened.
   */
  async fillEditAdminStepUpCredential() {
    await this.fillStepUpCredential()
  }

  /** Whether a role's checkbox in the Edit modal is disabled (self-edit). */
  async isEditAdminRoleDisabled(role: 'admin' | 'kassenwart' | 'getraenkewart'): Promise<boolean> {
    return await this.page.getByTestId(`settings-admin-edit-role-checkbox-${role}`).isDisabled()
  }

  /**
   * Click edit admin confirm button and wait for admin list to reload
   */
  async clickEditAdminConfirm() {
    // Set up response watcher BEFORE click to avoid race condition
    const responsePromise = this.page.waitForResponse(
      (resp) => resp.url().includes('/api/admin/admin-users') && resp.request().method() === 'GET',
      { timeout: 10000 }
    )
    await this.page.getByTestId('settings-admin-edit-confirm-button').click()
    await responsePromise
  }

  /**
   * Check if edit admin modal is visible
   */
  async isEditAdminModalVisible(): Promise<boolean> {
    return await this.page.getByTestId('settings-admin-edit-modal').count() > 0
  }

  /**
   * Close edit admin modal by clicking cancel
   */
  async closeEditAdminModal() {
    await this.page.getByTestId('settings-admin-edit-cancel-button').click()
  }

  /**
   * Fill the step-up credential (#337) shown by the reset-password and
   * reset-2FA confirmations: the *signed-in* admin's own password, plus a
   * fresh TOTP code when the `step-up-totp-code` field is present (it only
   * renders when the signed-in admin has 2FA enabled — true for the seeded
   * test admin used across these specs).
   */
  async fillStepUpCredential() {
    // Code first, password second — deliberately. The dialog confirms itself
    // when the code completes *and* the rest of the credential is already
    // there, so filling the code last would submit before the caller's click
    // and before any response waiter it installs afterwards. Filling it first
    // leaves the dialog waiting, which is what these flows assert on. The
    // auto-submit path itself is covered in tests/admin/profile-credentials.spec.ts.
    const totpField = this.page.getByTestId('step-up-totp-code')
    if (await totpField.count() > 0) {
      await totpField.fill(generateTotp(TEST_CREDENTIALS.totp.adminSecret))
    }

    await this.page.getByTestId('step-up-password').fill(TEST_CREDENTIALS.admin.password)
  }

  /**
   * Click reset password button for admin user by email and confirm via
   * ConfirmDialog — the reset invalidates a colleague's current password, so
   * it asks first (#130). Requires the signed-in admin's own step-up
   * credential (#337).
   */
  async clickResetPasswordButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    await this.page.getByTestId(`settings-admin-reset-password-button-${adminId}`).click()
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 5000 })
    await this.fillStepUpCredential()
    await this.page.getByTestId('confirm-dialog-ok').click()
    // Wait for password modal to appear
    await this.page.getByTestId('settings-admin-password-modal').waitFor({ state: 'visible' })
  }

  /**
   * Open the reset-password confirmation without answering it.
   */
  async openResetPasswordConfirm(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    await this.page.getByTestId(`settings-admin-reset-password-button-${adminId}`).click()
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 5000 })
  }

  async cancelConfirmDialog() {
    await this.page.getByTestId('confirm-dialog-cancel').click()
    await expect(this.page.getByTestId('confirm-dialog')).toBeHidden()
  }

  /**
   * The page-level banner that confirms an action leaving no visible trace
   * (#130) — distinct from the SEPA tab's own success message.
   */
  async expectActionSuccessVisible() {
    await expect(this.page.getByTestId('settings-success-message')).toBeVisible()
  }

  async getActionSuccessMessage(): Promise<string> {
    return (await this.page.getByTestId('settings-success-message').textContent()) ?? ''
  }

  /**
   * Click reset 2FA button for admin user by email and confirm via
   * ConfirmDialog. Requires the signed-in admin's own step-up credential
   * (#337).
   */
  async clickReset2faButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    await this.page.getByTestId(`settings-admin-reset-2fa-button-${adminId}`).click()
    // Wait for confirm dialog
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 5000 })
    await this.fillStepUpCredential()
    // Set up response watcher before confirming
    const responsePromise = this.page.waitForResponse(
      (resp) => resp.url().includes('/api/auth/2fa/reset') && resp.request().method() === 'POST' && resp.status() === 200,
      { timeout: 10000 }
    )
    await this.page.getByTestId('confirm-dialog-ok').click()
    await responsePromise
  }

  /**
   * Click toggle to deactivate admin user by email and confirm via ConfirmDialog modal.
   * The Toggle click triggers ConfirmDialog. Waits for the admin users list to reload after deactivation.
   */
  async clickDeactivateButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    // Click the toggle (currently ON → triggers deactivate confirm dialog)
    await this.page.getByTestId(`settings-admin-user-toggle-${adminId}`).scrollIntoViewIfNeeded()
    await this.page.getByTestId(`settings-admin-user-toggle-${adminId}`).click()
    // Confirm via the shared ConfirmDialog modal
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 10000 })
    // Set up response watcher before clicking OK (to capture the reload GET)
    const responsePromise = this.page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/admin/admin-users') &&
        resp.request().method() === 'GET',
      { timeout: 15000 }
    )
    await this.page.getByTestId('confirm-dialog-ok').click()
    // Wait for admin list to reload (triggered by loadAdminUsers() after deactivation)
    await responsePromise
  }

  /**
   * Click toggle to reactivate admin user by email.
   * Waits for the admin users list to reload after reactivation.
   */
  async clickReactivateButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    // Set up response watcher before clicking toggle (to capture the reload GET)
    const responsePromise = this.page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/admin/admin-users') &&
        resp.request().method() === 'GET',
      { timeout: 15000 }
    )
    // Click the toggle (currently OFF → triggers reactivate directly, no confirm dialog)
    await this.page.getByTestId(`settings-admin-user-toggle-${adminId}`).scrollIntoViewIfNeeded()
    await this.page.getByTestId(`settings-admin-user-toggle-${adminId}`).click()
    // Wait for admin list to reload (triggered by loadAdminUsers() after reactivation)
    await responsePromise
  }

  /**
   * Delete an admin account outright and confirm the dialog (UC-A61).
   *
   * Distinct from {@link clickDeactivateButton}, which drives the switch beside
   * it: that one retires a colleague and keeps everything they did, this one
   * removes a row that never did anything. Only a row that has never signed in
   * carries the button at all.
   */
  async clickDeleteAdminButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }

    await this.page.getByTestId(`settings-admin-delete-button-${adminId}`).scrollIntoViewIfNeeded()
    await this.page.getByTestId(`settings-admin-delete-button-${adminId}`).click()
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 10000 })

    // Watch for the reload GET before confirming, same as the deactivate flow:
    // the assertion that follows is about the list *after* it has been refetched.
    const responsePromise = this.page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/admin/admin-users') &&
        resp.request().method() === 'GET',
      { timeout: 15000 }
    )
    await this.page.getByTestId('confirm-dialog-ok').click()
    await responsePromise
  }

  /** The delete button on this admin's row, if the row offers one. */
  private async adminUserDeleteButton(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }
    return this.page.getByTestId(`settings-admin-delete-button-${adminId}`)
  }

  /** Expect this admin's row to offer deletion — it has never signed in. */
  async expectAdminUserDeletable(email: string) {
    await expect(await this.adminUserDeleteButton(email)).toBeVisible()
  }

  /**
   * Expect this admin's row *not* to offer deletion. An account that has signed
   * in is retired with the switch, so the button is withheld rather than
   * offered and then refused (the same reasoning as the own-row switch, #382).
   */
  async expectAdminUserNotDeletable(email: string) {
    await expect(await this.adminUserDeleteButton(email)).toHaveCount(0)
  }

  /** Expect a row for this admin to be on the list. */
  async expectAdminUserPresent(email: string) {
    await expect
      .poll(async () => (await this.findAdminUserRowByEmail(email)) !== null, { timeout: 10000 })
      .toBe(true)
  }

  /** Expect no row for this admin at all — it has been deleted. */
  async expectAdminUserAbsent(email: string) {
    await expect
      .poll(async () => (await this.findAdminUserRowByEmail(email)) === null, { timeout: 10000 })
      .toBe(true)
  }

  /**
   * Expect this admin's active switch to read `status`. Polls, because the
   * switch is redrawn from the list reload that follows the toggle (#1076).
   */
  async expectAdminUserStatus(email: string, status: 'active' | 'inactive') {
    await expect
      .poll(async () => await this.getAdminUserStatus(email), { timeout: 10000 })
      .toBe(status)
  }

  /**
   * Expect the SEPA form to show these values — after a cancel the form is
   * reset from what was last loaded, which lands a render later (#1076).
   */
  async expectSepaFormValues(values: { creditor_name: string; creditor_address_city: string }) {
    await expect.poll(async () => await this.getCreditorNameValue()).toBe(values.creditor_name)
    await expect.poll(async () => await this.getCityValue()).toBe(values.creditor_address_city)
  }

  /**
   * Get admin user status by email
   */
  async getAdminUserStatus(email: string): Promise<string | null> {
    const row = await this.findAdminUserRowByEmail(email)
    if (!row) {
      return null
    }

    // Status is determined by the toggle switch's aria-checked attribute
    const toggleBtn = row.locator('[data-testid^="settings-admin-user-toggle-"]')
    const isChecked = await toggleBtn.getAttribute('aria-checked')
    return isChecked === 'true' ? 'active' : 'inactive'
  }

  /**
   * The active/inactive switch on an admin's row. Private per Pattern 006 —
   * tests assert through the expectations below.
   */
  private async adminUserToggle(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }
    return this.page.getByTestId(`settings-admin-user-toggle-${adminId}`)
  }

  /**
   * Expect the active switch on this admin's row to be locked — the signed-in
   * admin must not be able to deactivate themselves (#382, UC-A61).
   */
  async expectAdminUserToggleDisabled(email: string) {
    await expect(await this.adminUserToggle(email)).toBeDisabled()
  }

  /** Expect the active switch on this admin's row to be operable. */
  async expectAdminUserToggleEnabled(email: string) {
    await expect(await this.adminUserToggle(email)).toBeEnabled()
  }

  /** Expect the "own account" marker on this admin's row (#382). */
  async expectOwnAccountBadgeVisible(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }
    await expect(this.page.getByTestId(`settings-admin-user-self-badge-${adminId}`)).toBeVisible()
  }

  /** Expect no "own account" marker on this admin's row (#382). */
  async expectOwnAccountBadgeHidden(email: string) {
    const adminId = await this.getAdminUserIdByEmail(email)
    if (!adminId) {
      throw new Error(`Admin user with email ${email} not found`)
    }
    await expect(this.page.getByTestId(`settings-admin-user-self-badge-${adminId}`)).toHaveCount(0)
  }

  /**
   * Check if table is empty
   */
  async isAdminUsersTableEmpty(): Promise<boolean> {
    const count = await this.getAdminUserCount()
    return count === 0
  }

  /**
   * Expect admin users table to be visible
   */
  async expectAdminUsersTableVisible() {
    await expect(this.page.getByTestId('settings-admin-users-table')).toBeVisible()
  }

  /**
   * Expect create button to be visible
   */
  async expectCreateAdminButtonVisible() {
    await expect(this.page.getByTestId('settings-admin-create-button')).toBeVisible()
  }

  /**
   * Wait for password modal to appear after admin user creation
   * Implements Pattern 008: Use Playwright auto-waiting with expect()
   */
  async waitForPasswordModal() {
    const modal = this.page.getByTestId('settings-admin-password-modal')
    await expect(modal).toBeVisible({ timeout: 5000 })
  }

  // ==================== Terminals Tab ====================

  /**
   * Click terminals tab to switch to that tab
   */
  async clickTerminalsTab() {
    const terminalsTab = this.page.getByTestId('settings-tab-terminals')
    await terminalsTab.click()
    // Wait for terminals content to appear (table or "no terminals" message)
    await Promise.race([
      this.page.getByTestId('settings-terminals-table').waitFor({ state: 'visible', timeout: 10000 }),
      this.page.getByText('No terminals configured').waitFor({ state: 'visible', timeout: 10000 }),
    ])
  }

  /**
   * Expect terminals tab to be visible
   */
  async expectTerminalsTabVisible() {
    await expect(this.page.getByTestId('settings-tab-terminals')).toBeVisible()
  }

  /**
   * Expect terminals table to be visible
   */
  async expectTerminalsTableVisible() {
    await expect(this.page.getByTestId('settings-terminals-table')).toBeVisible()
  }

  /**
   * Click create terminal button
   */
  async clickCreateTerminalButton() {
    await this.page.getByTestId('settings-terminal-create-button').click()
    await this.page.getByTestId('settings-terminal-create-modal').waitFor({ state: 'visible' })
  }

  /**
   * Fill create terminal form
   */
  /**
   * Fills the create form, credential included: enrolling a terminal mints a
   * token that reads the member roster and writes transactions, so the form
   * asks for a step-up in the same sitting (#395).
   */
  async fillCreateTerminalForm(data: { name: string; device_id: string }) {
    if (data.name) {
      await this.page.getByTestId('settings-terminal-create-name').fill(data.name)
    }
    if (data.device_id) {
      await this.page.getByTestId('settings-terminal-create-device-id').fill(data.device_id)
    }
    await this.fillStepUpCredential()
  }

  /**
   * Click create terminal confirm button
   */
  async clickCreateTerminalConfirm() {
    await this.page.getByTestId('settings-terminal-create-confirm-button').click()
  }

  /**
   * Check if create terminal modal is visible
   */
  async isCreateTerminalModalVisible(): Promise<boolean> {
    return await this.page.getByTestId('settings-terminal-create-modal').count() > 0
  }

  /**
   * Close create terminal modal
   */
  async closeCreateTerminalModal() {
    await this.page.getByTestId('settings-terminal-create-cancel-button').click()
  }

  async expectCreateTerminalModalHidden() {
    await expect(this.page.getByTestId('settings-terminal-create-modal')).toBeHidden()
  }

  /**
   * Get terminal count by counting rows
   */
  async getTerminalCount(): Promise<number> {
    const rows = this.page.locator('[data-testid^="settings-terminal-row-"]')
    return await rows.count()
  }

  /**
   * Private: Find terminal row by name text content
   */
  private async findTerminalRowByName(name: string) {
    await this.page
      .locator('[data-testid^="settings-terminal-row-"]')
      .first()
      .waitFor({ state: 'attached', timeout: 5000 })
      .catch(() => {})

    const row = this.page
      .locator('[data-testid^="settings-terminal-row-"]')
      .filter({ has: this.page.locator(`[data-testid^="settings-terminal-name-"]:text-is("${name}")`) })
    const count = await row.count()
    if (count === 0) {
      return null
    }
    return row.first()
  }

  /**
   * Private: Get terminal ID by name
   */
  private async getTerminalIdByName(name: string): Promise<string | null> {
    const row = await this.findTerminalRowByName(name)
    if (!row) return null
    const rowTestId = await row.getAttribute('data-testid')
    if (!rowTestId) return null
    return rowTestId.replace('settings-terminal-row-', '')
  }

  /**
   * Get terminal by name
   */
  async getTerminalByName(name: string) {
    const row = await this.findTerminalRowByName(name)
    if (!row) return null

    const nameText = await row.locator('[data-testid^="settings-terminal-name-"]').textContent()
    const deviceIdText = await row.locator('[data-testid^="settings-terminal-device-id-"]').textContent()
    const toggleBtn = row.locator('[data-testid^="settings-terminal-toggle-"]')
    const isPressed = await toggleBtn.getAttribute('aria-pressed')
    const status = isPressed === 'true' ? 'active' : 'inactive'

    return {
      name: nameText?.trim() || '',
      device_id: deviceIdText?.trim() || '',
      status,
    }
  }

  /**
   * What the terminals table says about a terminal's token lifetime (#106).
   *
   * Returns the cell's text, which is the expiry date plus — when the token has
   * run out or is about to — the badge that says so. `null` if no row carries
   * that name.
   */
  async getTerminalTokenExpiry(name: string): Promise<string | null> {
    const terminalId = await this.getTerminalIdByName(name)
    if (!terminalId) return null

    const cell = this.page.getByTestId(`settings-terminal-token-expiry-${terminalId}`)
    return (await cell.textContent())?.trim() ?? null
  }

  /**
   * The token lifetime state the row publishes: `expired`, `expiringSoon`,
   * `valid`, or `none` when no token is outstanding.
   *
   * Asserted on the attribute rather than the badge's label, which is
   * translated and differs between the German and English UI.
   */
  async expectTerminalTokenExpiryState(name: string, state: string): Promise<void> {
    const terminalId = await this.getTerminalIdByName(name)
    expect(terminalId, `no terminal row named ${name}`).not.toBeNull()
    await expect(this.page.getByTestId(`settings-terminal-token-expiry-${terminalId}`)).toHaveAttribute(
      'data-token-expiry-state',
      state,
    )
  }

  /**
   * Every terminal's token state as the table publishes it (#395).
   *
   * `tokenState` is `none`, `valid`, or one of the server's warning tiers —
   * the same 90/30/7 days the IBAN encryption key is warned about on.
   */
  async getTerminalTokenStates(): Promise<
    Array<{ id: string; tokenState: string; hasPendingToken: boolean }>
  > {
    const rows = this.page.locator('[data-testid^="settings-terminal-row-"]')
    await rows.first().waitFor({ state: 'attached', timeout: 15000 })

    return await rows.evaluateAll((nodes) =>
      nodes.map((node) => ({
        id: (node.getAttribute('data-testid') ?? '').replace('settings-terminal-row-', ''),
        tokenState:
          node.querySelector('[data-token-expiry-state]')?.getAttribute('data-token-expiry-state') ?? '',
        hasPendingToken: node.getAttribute('data-has-pending-token') === 'true',
      }))
    )
  }

  /**
   * Expect the row to say a rotation has been started and not finished: a
   * replacement token is issued and waiting to be typed in at the device.
   */
  async expectTerminalRotationPending(name: string, pending: boolean): Promise<void> {
    const terminalId = await this.getTerminalIdByName(name)
    expect(terminalId, `no terminal row named ${name}`).not.toBeNull()
    await expect(this.page.getByTestId(`settings-terminal-row-${terminalId}`)).toHaveAttribute(
      'data-has-pending-token',
      String(pending),
    )
    const marker = this.page.getByTestId(`settings-terminal-token-pending-${terminalId}`)
    await (pending ? expect(marker).toBeVisible() : expect(marker).toHaveCount(0))
  }

  /** Expect the row to say when the terminal last presented its credential. */
  async expectTerminalLastSyncShown(id: string): Promise<void> {
    await expect(this.page.getByTestId(`settings-terminal-last-sync-${id}`)).toBeVisible()
  }

  /** Expect the rotation prompt to be waiting for a credential, nothing submitted. */
  async expectRotateTokenStepUpPending(): Promise<void> {
    await expect(this.page.getByTestId('step-up-password')).toBeVisible()
    await expect(this.page.getByTestId('confirm-dialog-ok')).toBeDisabled()
  }

  /**
   * A terminal whose token has run out — or is about to — carries a badge in
   * the expiry cell; one with a healthy token shows the date alone.
   */
  async expectTerminalTokenExpiryBadge(name: string, visible: boolean): Promise<void> {
    const terminalId = await this.getTerminalIdByName(name)
    expect(terminalId, `no terminal row named ${name}`).not.toBeNull()
    const badge = this.page.getByTestId(`settings-terminal-token-expiry-badge-${terminalId}`)
    await (visible ? expect(badge).toBeVisible() : expect(badge).toHaveCount(0))
  }

  /**
   * How many rows carry this terminal name. Counting a known name instead of
   * the whole table (Pattern 003) keeps the assertion valid while other workers
   * add rows, and survives a list that is still reloading.
   */
  async countTerminalsWithName(name: string): Promise<number> {
    return await this.page.locator(`[data-testid^="settings-terminal-name-"]:text-is("${name}")`).count()
  }

  /**
   * Click edit button for terminal by name
   */
  async clickEditTerminalButton(name: string) {
    const terminalId = await this.getTerminalIdByName(name)
    if (!terminalId) throw new Error(`Terminal with name ${name} not found`)
    await this.page.getByTestId(`settings-terminal-edit-button-${terminalId}`).click()
    await this.page.getByTestId('settings-terminal-edit-modal').waitFor({ state: 'visible' })
  }

  /**
   * Fill edit terminal form
   */
  async fillEditTerminalForm(data: { name: string }) {
    await this.page.getByTestId('settings-terminal-edit-name').fill(data.name)
  }

  /**
   * Click edit terminal confirm button and wait for list reload
   */
  async clickEditTerminalConfirm() {
    const responsePromise = this.page.waitForResponse(
      (resp) => resp.url().includes('/api/admin/terminals') && resp.request().method() === 'GET',
      { timeout: 10000 }
    )
    await this.page.getByTestId('settings-terminal-edit-confirm-button').click()
    await responsePromise
  }

  /**
   * Check if edit terminal modal is visible
   */
  async isEditTerminalModalVisible(): Promise<boolean> {
    return await this.page.getByTestId('settings-terminal-edit-modal').count() > 0
  }

  /**
   * Click rotate token button for terminal by name
   */
  async clickRotateTokenButton(name: string) {
    const terminalId = await this.getTerminalIdByName(name)
    if (!terminalId) throw new Error(`Terminal with name ${name} not found`)
    await this.page.getByTestId(`settings-terminal-rotate-token-button-${terminalId}`).click()
  }

  /**
   * Answer the rotation's step-up prompt (#395). Rotation mints a credential,
   * so it asks for the signed-in admin's own password rather than a plain
   * yes/no — and the confirm button stays disabled until it has one.
   */
  async confirmRotateTokenStepUp() {
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 10000 })
    await this.fillStepUpCredential()
    await this.page.getByTestId('confirm-dialog-ok').click()
  }

  /**
   * Click revoke button for terminal by name
   */
  async clickRevokeButton(name: string) {
    const terminalId = await this.getTerminalIdByName(name)
    if (!terminalId) throw new Error(`Terminal with name ${name} not found`)
    await this.page.getByTestId(`settings-terminal-revoke-button-${terminalId}`).click()
  }

  /**
   * Click toggle to deactivate terminal by name and confirm via ConfirmDialog
   */
  async clickDeactivateTerminal(name: string) {
    const terminalId = await this.getTerminalIdByName(name)
    if (!terminalId) throw new Error(`Terminal with name ${name} not found`)

    await this.page.getByTestId(`settings-terminal-toggle-${terminalId}`).click()
    await expect(this.page.getByTestId('confirm-dialog')).toBeVisible({ timeout: 10000 })
    const responsePromise = this.page.waitForResponse(
      (resp) => resp.url().includes('/api/admin/terminals') && resp.request().method() === 'GET',
      { timeout: 15000 }
    )
    await this.page.getByTestId('confirm-dialog-ok').click()
    await responsePromise
  }

  /**
   * Click toggle to reactivate terminal by name (no confirm dialog)
   */
  async clickReactivateTerminal(name: string) {
    const terminalId = await this.getTerminalIdByName(name)
    if (!terminalId) throw new Error(`Terminal with name ${name} not found`)

    const responsePromise = this.page.waitForResponse(
      (resp) => resp.url().includes('/api/admin/terminals') && resp.request().method() === 'GET',
      { timeout: 15000 }
    )
    await this.page.getByTestId(`settings-terminal-toggle-${terminalId}`).click()
    await responsePromise
  }

  /**
   * Get terminal status by name
   */
  async getTerminalStatus(name: string): Promise<string | null> {
    const row = await this.findTerminalRowByName(name)
    if (!row) return null
    const toggleBtn = row.locator('[data-testid^="settings-terminal-toggle-"]')
    const isPressed = await toggleBtn.getAttribute('aria-pressed')
    return isPressed === 'true' ? 'active' : 'inactive'
  }

  /**
   * Wait for token display modal to appear
   */
  async waitForTokenModal() {
    const modal = this.page.getByTestId('settings-terminal-token-modal')
    await expect(modal).toBeVisible({ timeout: 5000 })
  }

  /**
   * Get generated token from token display modal
   */
  async getGeneratedToken(): Promise<string | null> {
    const modal = this.page.getByTestId('settings-terminal-token-modal')
    if (await modal.count() === 0) return null
    const tokenText = await this.page.getByTestId('settings-terminal-token-display').textContent()
    return tokenText?.trim() || null
  }

  /**
   * Copy token to clipboard.
   * The modal stays open — the copy has to be confirmed before the one-time
   * secret may be discarded.
   */
  async copyTokenToClipboard() {
    await this.page.getByTestId('settings-terminal-token-copy-button').click()
  }

  /**
   * Expect the token modal to confirm a successful clipboard write
   */
  async expectTokenCopyConfirmed() {
    await expect(this.page.getByTestId('settings-terminal-token-copy-status')).toBeVisible()
  }

  /**
   * Expect the token modal to report a failed clipboard write
   */
  async expectTokenCopyFailed() {
    await expect(this.page.getByTestId('settings-terminal-token-copy-error')).toBeVisible()
  }

  /**
   * Click the token modal backdrop (outside the dialog).
   * A one-time secret must survive this — see #126.
   */
  async clickTokenModalBackdrop() {
    await this.page.getByTestId('settings-terminal-token-modal').click({ position: { x: 5, y: 5 } })
  }

  /**
   * Expect the token modal to still be showing the secret
   */
  async expectTokenModalVisible() {
    await expect(this.page.getByTestId('settings-terminal-token-modal')).toBeVisible()
  }

  /**
   * Expect the token modal to be gone
   */
  async expectTokenModalHidden() {
    await expect(this.page.getByTestId('settings-terminal-token-modal')).toBeHidden()
  }

  /**
   * Break the clipboard API on the live page so a copy attempt rejects,
   * reproducing a non-secure origin / denied-permission environment.
   */
  async breakClipboard() {
    await this.page.evaluate(() => {
      Object.defineProperty(navigator, 'clipboard', {
        configurable: true,
        value: {
          writeText: () => Promise.reject(new Error('NotAllowedError')),
        },
      })
    })
  }

  /**
   * Grant clipboard permissions so a copy attempt can succeed headlessly
   */
  async grantClipboardPermissions() {
    await this.page.context().grantPermissions(['clipboard-read', 'clipboard-write'])
  }

  /**
   * Read the current clipboard contents (requires granted permissions)
   */
  async readClipboard(): Promise<string> {
    return await this.page.evaluate(() => navigator.clipboard.readText())
  }

  /**
   * Close token display modal by acknowledging that the secret was saved
   */
  async closeTokenModal() {
    const closeButton = this.page.getByTestId('settings-terminal-token-close-button')
    await closeButton.click()
  }

  /**
   * Expect create terminal button to be visible
   */
  async expectCreateTerminalButtonVisible() {
    await expect(this.page.getByTestId('settings-terminal-create-button')).toBeVisible()
  }

  // ==================== Security Tab ====================

  /**
   * Open the security self-check tab and wait for the measurement to land.
   *
   * The report is taken when the tab is opened, never cached — the question it
   * answers ("did a host change break something since?") is only meaningful
   * about the moment it is asked (#247).
   */
  async clickSecurityTab() {
    await this.page.getByTestId('settings-tab-security').click()
    await expect(this.page.getByTestId('security-check-summary')).toBeVisible({ timeout: 15000 })
  }

  /**
   * The overall verdict: `pass`, `warn` or `fail`.
   */
  async getSecurityVerdict(): Promise<string> {
    for (const status of ['pass', 'warn', 'fail']) {
      if (await this.page.getByTestId(`security-check-status-${status}`).isVisible()) {
        return status
      }
    }
    return 'none'
  }

  /**
   * The status of one measured row, found by its stable id rather than by
   * position (Pattern 003).
   */
  async getSecurityFindingStatus(id: string): Promise<string | null> {
    return await this.page.getByTestId(`security-check-finding-${id}`).getAttribute('data-status')
  }

  async getSecurityFindingObserved(id: string): Promise<string> {
    return (await this.page.getByTestId(`security-check-observed-${id}`).textContent()) ?? ''
  }

  /** Every row the report rendered, with its status. */
  async getSecurityFindings(): Promise<Array<{ id: string; status: string }>> {
    return await this.page.locator('[data-testid^="security-check-finding-"]').evaluateAll((nodes) =>
      nodes.map((node) => ({
        id: (node.getAttribute('data-testid') ?? '').replace('security-check-finding-', ''),
        status: node.getAttribute('data-status') ?? '',
      }))
    )
  }

  async expectSecurityFindingVisible(id: string) {
    await expect(this.page.getByTestId(`security-check-finding-${id}`)).toBeVisible()
  }

  async expectSecurityRemedyVisible(id: string) {
    await expect(this.page.getByTestId(`security-check-remedy-${id}`)).toBeVisible()
  }

  /** Re-run the measurement without leaving the page. */
  async clickSecurityRecheck() {
    await this.page.getByTestId('security-check-refresh').click()
  }

  // ==================== Credentials Tab (#394, ADR-0036) ====================

  /**
   * Open the Security tab and wait for the key list — its second section — to land.
   *
   * Like the self-check it is fetched when the tab is opened rather than cached
   * with the page: the warning tiers are computed at request time, so a list
   * from five minutes ago would be a stale warning.
   */
  async clickCredentialsTab() {
    // The key list is the second section of the Security tab, under the self-check.
    await this.page.getByTestId('settings-tab-security').click()
    await expect(this.page.getByTestId('credentials-tab')).toBeVisible({ timeout: 15000 })
    await expect(this.page.getByTestId('credentials-loading')).toBeHidden({ timeout: 15000 })
  }

  /** Every key the page rendered, found by its stable id (Pattern 003). */
  async getEncryptionKeys(): Promise<
    Array<{ id: string; status: string; lifecycleState: string; sealedRecordCount: number }>
  > {
    return await this.page.locator('[data-testid^="credentials-key-"]').evaluateAll((nodes) =>
      nodes
        // The status badge and backlog line carry the same prefix; only the
        // card itself declares a status attribute.
        .filter((node) => node.hasAttribute('data-status'))
        .map((node) => ({
          id: (node.getAttribute('data-testid') ?? '').replace('credentials-key-', ''),
          status: node.getAttribute('data-status') ?? '',
          lifecycleState: node.getAttribute('data-lifecycle-state') ?? '',
          sealedRecordCount: Number(node.getAttribute('data-sealed-record-count') ?? '0'),
        }))
    )
  }

  async expectEncryptionKeyVisible(id: string) {
    await expect(this.page.getByTestId(`credentials-key-${id}`)).toBeVisible()
  }

  /** Open the "register a key" dialog, which collects a step-up credential. */
  async clickRegisterKey() {
    await this.page.getByTestId('credentials-register-button').click()
    await expect(this.page.getByTestId('credentials-public-key')).toBeVisible()
  }

  /** Start the rotation wizard for a key that still has rows under it. */
  async clickRotateKey(id: string) {
    await this.page.getByTestId(`credentials-rotate-${id}`).click()
  }

  // ==================== Self-registration (Club tab, UC-A69) ====================

  /** Open the Club tab and wait for the self-registration section to load. */
  async clickSelfRegistrationTab() {
    await this.page.getByTestId('settings-tab-club').click()
    await expect(this.page.getByTestId('settings-section-self-registration')).toBeVisible({ timeout: 15000 })
    await expect(this.page.getByTestId('self-registration-status')).toBeVisible({ timeout: 15000 })
  }

  // ==================== Instance Branding Tab (ADR-0034 / UC-A64) ====================

  /**
   * Open the Club tab and wait for the instance form to load.
   */
  async clickInstanceTab() {
    // The instance name is the first section of the Club tab.
    await this.page.getByTestId('settings-tab-club').click()
    await this.page.getByTestId('settings-instance-form').waitFor({ state: 'visible' })
  }

  /**
   * Expect the tab carrying the instance form to be visible.
   */
  async expectInstanceTabVisible() {
    await expect(this.page.getByTestId('settings-tab-club')).toBeVisible()
  }

  /**
   * Expect the Instance form to be visible.
   */
  async expectInstanceFormVisible() {
    await expect(this.page.getByTestId('settings-instance-form')).toBeVisible()
  }

  /**
   * Get the current value of the instance name input.
   */
  async getInstanceNameValue(): Promise<string> {
    return await this.page.getByTestId('settings-instance-input-name').inputValue()
  }

  /**
   * Fill the instance name input.
   */
  async fillInstanceName(name: string) {
    await this.page.getByTestId('settings-instance-input-name').fill(name)
  }

  /**
   * Click the Instance tab's save button.
   */
  async saveInstance() {
    await this.page.getByTestId('settings-instance-save-button').click()
  }

  /**
   * Click save and wait for the write to reach the backend. Returns the
   * status of the PATCH, so a test can assert what the frontend actually sent.
   */
  async saveInstanceAndWaitForResponse(): Promise<{ status: number }> {
    const responsePromise = this.page.waitForResponse(
      (resp) =>
        resp.url().includes('/api/admin/instance-config') && resp.request().method() === 'PATCH',
      { timeout: 15000 },
    )
    await this.saveInstance()
    const response = await responsePromise
    return { status: response.status() }
  }

  /**
   * Click the Instance tab's cancel button.
   */
  async cancelInstance() {
    await this.page.getByTestId('settings-instance-cancel-button').click()
  }

  /**
   * Expect the Instance tab's own success message to be visible (#91 split:
   * distinct from the page-level failure banner).
   */
  async expectInstanceSuccessMessage() {
    await expect(this.page.getByTestId('settings-instance-success-message')).toBeVisible()
  }

  /**
   * Expect the instance name field's inline validation error to be visible,
   * and return its text.
   */
  async expectInstanceNameFieldError(): Promise<string> {
    const fieldError = this.page.getByTestId('settings-instance-error-name')
    await expect(fieldError).toBeVisible()
    return (await fieldError.textContent()) ?? ''
  }

  /**
   * The admin header's brand name — reflects the instance name (ADR-0034).
   */
  async getHeaderBrandName(): Promise<string> {
    return ((await this.page.getByTestId('header-brand-name').textContent()) ?? '').trim()
  }

  /**
   * Expect the admin header's brand name to show the given instance name,
   * without a page reload (UC-A64 postcondition).
   */
  async expectHeaderBrandName(name: string) {
    await expect(this.page.getByTestId('header-brand-name')).toHaveText(name)
  }
}
