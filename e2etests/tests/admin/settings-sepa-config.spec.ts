/**
 * E2E Tests: SEPA Configuration
 *
 * Tests for the SEPA configuration settings page
 * Pattern 001: Test Data Isolation - each test uses unique data
 * Pattern 008: Playwright Assertions - use expect() for visibility checks
 * E2E Integration: Tests verify complete frontend -> API -> backend -> database flow
 */

import { test, expect } from '../../fixtures/pageObjects'
import { MembersPage } from '../../pages'
import { lockClubConfig, unlockClubConfig } from '../../utils/clubConfigLock'
import {
  CLUB_DOCUMENT_URL,
  restoreClubDocumentUrl,
  serveClubDocument,
  stopServingClubDocument,
} from '../../utils/sql'

/**
 * Helper: Generate unique string for test data isolation
 */
function generateUnique(): string {
  return Math.random().toString(36).substring(2, 10)
}

/**
 * Helper: Generate unique test data
 * Pattern 001: Each test gets unique data to avoid conflicts
 */
function generateTestSepaConfig() {
  const unique = generateUnique()
  // Use a known-valid German IBAN (passes Mod 97 checksum)
  const iban = 'DE89370400440532013000'

  return {
    creditor_id: `DE${unique}ZZZ09999999999`.substring(0, 35),
    creditor_name: `Test Organization ${unique}`,
    creditor_iban: iban,
    creditor_address_street: `Test Street ${unique}`,
    creditor_address_city: `Test City ${unique}`,
    creditor_address_country: 'DE',
    payment_reference_prefix: `Prefix ${unique}`,
    // The club's registration document, and a real one: a URL changed on this
    // form is fetched and checked before it is stored (ADR-0052 decision 5a),
    // so a placeholder host would be refused. The query string is what makes
    // it unique per test — and therefore a change, and therefore a fetch.
    mandate_template_url: `${CLUB_DOCUMENT_URL}?v=${unique}`,
  }
}

test.describe('SEPA Configuration Settings', () => {
  // The SEPA config is a single global row, so tests that save it would
  // clobber each other under `fullyParallel` — whichever reads second sees
  // the other's value. The config cannot be made per-test (E2E Pattern 001),
  // so the writers are serialised instead, as in tests/api/settlements.spec.ts.
  test.describe.configure({ mode: 'serial' })

  /**
   * `mode: 'serial'` only orders *this* file, and that row is not this file's
   * alone: `sepa_config.mandate_template_url` is also the club's registration
   * document, so every spec that calls `configureSelfRegistration()` or
   * `restoreClubDocumentUrl()` writes it from another worker — without ever
   * touching SEPA settings.
   *
   * That is what "should persist the mandate template URL" lost to: it saved a
   * unique URL, reloaded, and read back the constant a registration spec had
   * just restored. A true sentence about a system that works, reported against
   * the file that did not cause it.
   *
   * Held for the whole test, not just around the save, because the window that
   * matters spans the save *and* the reload that reads it back
   * (utils/clubConfigLock.ts).
   */
  test.beforeEach(() => {
    lockClubConfig()
  })

  test.afterEach(() => {
    unlockClubConfig()
  })

  // Every save below carries a document URL the backend fetches.
  test.beforeAll(() => {
    serveClubDocument()
  })

  test.afterAll(() => {
    // The last save here left a `?v=…` URL in the singleton row; put the
    // suite's usual document back for whoever reads it next.
    restoreClubDocumentUrl()
    stopServingClubDocument()
  })

  /**
   * Test: Settings page displays SEPA configuration tab
   * Verifies: Page loads, tab is visible and labeled correctly
   */
  test('should display SEPA Configuration tab', async ({ authenticatedSettingsPage }) => {
    // Navigate and wait for load
    await authenticatedSettingsPage.waitForLoad()

    // Pattern 008: Use expect() for clear error messages
    await authenticatedSettingsPage.expectPageVisible()
    await authenticatedSettingsPage.expectSepaTabVisible()

    // Click SEPA tab to switch to it (default is admin-users)
    await authenticatedSettingsPage.clickSepaTab()
    await authenticatedSettingsPage.expectFormVisible()
  })

  /**
   * Test: Save new SEPA configuration (first-time setup)
   *
   * E2E Verification Flow:
   * 1. Get initial config state
   * 2. Fill form with unique test data
   * 3. Click save
   * 4. Verify API success (success message appears)
   * 5. Verify NO error messages
   * 6. Verify data persists (reload page, verify masked fields)
   * 7. Verify creditor_id is now disabled (immutability)
   *
   * Pattern 001: Unique test data per test
   * Pattern 008: Use expect() for assertions
   */
  test('should save new SEPA configuration successfully', async ({ authenticatedSettingsPage }) => {
    // Arrange: Navigate to settings
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // Check initial state - fields should be empty if not configured
    const initialIban = await authenticatedSettingsPage.getIbanValue()
    const isFirstTimeSetup = initialIban === ''

    if (!isFirstTimeSetup) {
      // eslint-disable-next-line clubbar/no-data-dependent-skip -- #146: ambient config state; fixture work tracked separately, not fixed here
      test.skip() // Skip if already configured (this test is for first-time setup)
    }

    // Generate unique test data (Pattern 001)
    const testData = generateTestSepaConfig()

    // Act: Fill form with valid data
    await authenticatedSettingsPage.fillSepaConfig(testData)

    // Verify form is filled
    expect(await authenticatedSettingsPage.getCreditorNameValue()).toBe(testData.creditor_name)
    expect((await authenticatedSettingsPage.getCountryValue()).toUpperCase()).toBe('DE')

    // Act: Save configuration
    await authenticatedSettingsPage.save()

    // Wait a bit for API response
    await authenticatedSettingsPage.page.waitForTimeout(500)

    // Assert: Success message appears
    await authenticatedSettingsPage.expectSuccessMessage()

    // Assert: No error message
    await authenticatedSettingsPage.expectNoErrorMessage()

    // Assert: Form is still visible (didn't navigate away)
    await authenticatedSettingsPage.expectFormVisible()

    // Verify: Reload page and check that data persists and is masked
    await authenticatedSettingsPage.page.reload({ waitUntil: 'domcontentloaded' })
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // After reload, creditor_id should be disabled (immutability)
    const isNowDisabled = await authenticatedSettingsPage.isCreditorIdDisabled()
    expect(isNowDisabled).toBe(true)

    // Data should still be there
    const reloadedName = await authenticatedSettingsPage.getCreditorNameValue()
    expect(reloadedName).toBe(testData.creditor_name)
  })


  /**
   * Test: Client-side validation prevents invalid submission
   *
   * E2E Verification Flow:
   * 1. Verify form loads with empty fields
   * 2. Try to save with minimal fields
   * 3. Verify form still exists (validation prevented submission)
   * 4. Fill complete valid data
   * 5. Save should succeed
   *
   * Pattern 008: Use expect() for assertions
   */
  test('should prevent submission with empty required fields', async ({ authenticatedSettingsPage }) => {
    // Arrange: Navigate to settings
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // Verify form is visible and ready
    await authenticatedSettingsPage.expectFormVisible()

    // Generate test data
    const testData = generateTestSepaConfig()

    // Fill only partial data (leave some empty)
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_name: testData.creditor_name,
      // Leave other fields empty to trigger validation
    })

    // Act: Try to save with incomplete data
    await authenticatedSettingsPage.save()

    // Wait a bit for validation
    await authenticatedSettingsPage.page.waitForTimeout(300)

    // Assert: Form is still visible (form validation prevented API call)
    await authenticatedSettingsPage.expectFormVisible()

    // Now fill all required fields
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_id: testData.creditor_id,
      creditor_iban: testData.creditor_iban,
      creditor_address_street: testData.creditor_address_street,
      creditor_address_city: testData.creditor_address_city,
      creditor_address_country: testData.creditor_address_country,
    })

    // Try saving again with complete data
    await authenticatedSettingsPage.save()

    // Wait for API response
    await authenticatedSettingsPage.page.waitForTimeout(500)

    // Should show success (form validation passed this time)
    await authenticatedSettingsPage.expectFormVisible() // Form should still be visible
  })


  /**
   * Test: The payment reference prefix survives a save (#90)
   *
   * The prefix appears on member bank statements. It used to be shown, edited
   * and reported as saved while being left out of both request bodies, so it
   * silently reverted on the next page load.
   *
   * E2E Verification Flow:
   * 1. Fill the whole form, including a unique payment reference prefix
   * 2. Save and wait for the actual POST/PATCH to return 200
   * 3. Verify no error is shown
   * 4. Reload the page — the value now comes back from the database
   * 5. Verify the prefix (and the creditor name saved alongside it) persisted
   */
  test('should persist the payment reference prefix', async ({ authenticatedSettingsPage }) => {
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // Pattern 001: unique data per test
    const testData = generateTestSepaConfig()

    // Act: fill everything (creditor_id is skipped when already locked) and save
    await authenticatedSettingsPage.fillSepaConfig(testData)
    const { status } = await authenticatedSettingsPage.saveAndWaitForResponse()

    // Assert: the backend accepted the write
    expect(status).toBe(200)
    await authenticatedSettingsPage.expectSuccessMessage()
    await authenticatedSettingsPage.expectNoErrorMessage()

    // Assert: the value round-trips through the database, not just the form state
    await authenticatedSettingsPage.page.reload({ waitUntil: 'domcontentloaded' })
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    expect(await authenticatedSettingsPage.getPaymentReferencePrefixValue()).toBe(
      testData.payment_reference_prefix,
    )
    expect(await authenticatedSettingsPage.getCreditorNameValue()).toBe(testData.creditor_name)
  })

  /**
   * Test: The mandate template URL survives a save (#360/#456)
   *
   * The externally hosted registration form's link — SepaExportService
   * refuses to export a settlement without it, and the Members page's
   * "SEPA-Vorlage" button opens it directly, so it has to actually persist
   * rather than round-trip through the form only.
   */
  test('should persist the mandate template URL', async ({ authenticatedSettingsPage }) => {
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    const testData = generateTestSepaConfig()

    await authenticatedSettingsPage.fillSepaConfig(testData)
    const { status } = await authenticatedSettingsPage.saveAndWaitForResponse()

    expect(status).toBe(200)
    await authenticatedSettingsPage.expectSuccessMessage()
    await authenticatedSettingsPage.expectNoErrorMessage()

    await authenticatedSettingsPage.page.reload({ waitUntil: 'domcontentloaded' })
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    expect(await authenticatedSettingsPage.getMandateTemplateUrlValue()).toBe(
      testData.mandate_template_url,
    )
  })

  /**
   * Test: a document URL the club cannot use is refused on this form, by name
   *
   * `mandate_template_url` is the club's registration document. This form used
   * to store whatever was typed, while the self-registration screen fetched the
   * same URL and refused an unusable template before saving it — so the check
   * was optional for anyone who used this tab instead. The refusal has to say
   * *why* in the admin's language (not "save failed"), and nothing of the save
   * may be stored: not the URL, and not the creditor name typed beside it.
   */
  test('should refuse an unreachable club document URL by name and store nothing', async ({
    authenticatedSettingsPage,
  }) => {
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // A known-good state to compare against afterwards.
    const stored = generateTestSepaConfig()
    await authenticatedSettingsPage.fillSepaConfig(stored)
    expect((await authenticatedSettingsPage.saveAndWaitForResponse()).status).toBe(200)

    // The backend's own web server, a file it does not have: a 404 with no
    // dependency on anybody else's host.
    const unique = generateUnique()
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_name: `Refused Organization ${unique}`,
      mandate_template_url: `http://localhost/e2e-no-such-document-${unique}.pdf`,
    })
    const { status, reason } = await authenticatedSettingsPage.saveAndWaitForResponse()

    expect(status).toBe(409)
    expect(reason).toBe('document_template_unreachable')

    // The reason, translated — both locale files carry this sentence, and the
    // generic "could not save" fallback contains neither word.
    await authenticatedSettingsPage.expectErrorMessageMatching(/Vereinsdokument|club document/)

    await authenticatedSettingsPage.page.reload({ waitUntil: 'domcontentloaded' })
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    expect(await authenticatedSettingsPage.getMandateTemplateUrlValue()).toBe(stored.mandate_template_url)
    expect(await authenticatedSettingsPage.getCreditorNameValue()).toBe(stored.creditor_name)
  })

  /**
   * Test: the Members page's "SEPA-Vorlage" button opens the configured URL
   * (#360/#456)
   *
   * The button used to trigger a generated-PDF download; it now opens this
   * URL directly in a new tab. Navigates straight to Members right after
   * saving, minimising the window in which a parallel worker could
   * overwrite the singleton `sepa_config` row (same mitigation
   * `journal-and-settlements.spec.ts` uses around SEPA export).
   */
  test('the SEPA-Vorlage button on Members opens the configured mandate template URL', async ({
    authenticatedSettingsPage,
  }) => {
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    const testData = generateTestSepaConfig()
    await authenticatedSettingsPage.fillSepaConfig(testData)
    const { status } = await authenticatedSettingsPage.saveAndWaitForResponse()
    expect(status).toBe(200)

    const page = authenticatedSettingsPage.page

    // The URL names the *backend's* localhost, which is not the browser's, so
    // without interception Chromium replaces the popup with an error page
    // before we can read its target — fulfil it locally instead, which is
    // enough to prove the navigation was aimed at the right place.
    await page.context().route(testData.mandate_template_url, (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>ok</body></html>' }),
    )

    await page.goto('/members', { waitUntil: 'domcontentloaded' })
    await page.waitForSelector('[data-testid="members-page"]', { timeout: 5000 })

    const membersPage = new MembersPage(page)
    await membersPage.expectSepaTemplateLinkEnabled()

    const newTab = await membersPage.clickSepaTemplateLinkButton()
    await newTab.waitForLoadState('domcontentloaded')
    expect(newTab.url()).toBe(testData.mandate_template_url)
    await newTab.close()
  })

  /**
   * Test: The creditor ID is immutable once set (ADR-0007)
   *
   * The field must not be presented as editable, because updates never carry
   * it — an editable field here would silently discard the edit.
   *
   * E2E Verification Flow:
   * 1. Make sure a creditor ID exists (save the form if this is first-time setup)
   * 2. Reload so the state comes from the backend
   * 3. Verify the creditor ID input is disabled and the warning explains why
   * 4. Verify the remaining fields still save
   */
  test('should lock the creditor ID once it is set', async ({ authenticatedSettingsPage }) => {
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    const testData = generateTestSepaConfig()

    // Arrange: ensure a creditor ID is stored (no-op beyond a save if it already is)
    await authenticatedSettingsPage.fillSepaConfig(testData)
    const initialSave = await authenticatedSettingsPage.saveAndWaitForResponse()
    expect(initialSave.status).toBe(200)

    await authenticatedSettingsPage.page.reload({ waitUntil: 'domcontentloaded' })
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // Assert: creditor ID is set, locked, and explained
    const storedId = await authenticatedSettingsPage.getCreditorIdValue()
    expect(storedId).not.toBe('')
    await authenticatedSettingsPage.expectCreditorIdLocked()

    // Assert: the rest of the form still saves, via PATCH and without the creditor ID
    const newName = `Test Organization ${generateUnique()}`
    await authenticatedSettingsPage.fillSepaConfig({ creditor_name: newName })
    const update = await authenticatedSettingsPage.saveAndWaitForResponse()
    expect(update.method).toBe('PATCH')
    expect(update.status).toBe(200)
    await authenticatedSettingsPage.expectNoErrorMessage()

    await authenticatedSettingsPage.page.reload({ waitUntil: 'domcontentloaded' })
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    expect(await authenticatedSettingsPage.getCreditorNameValue()).toBe(newName)
    // The immutable ID is untouched by the update
    expect(await authenticatedSettingsPage.getCreditorIdValue()).toBe(storedId)
  })

  /**
   * Test: Form cancel resets changes
   *
   * E2E Verification Flow:
   * 1. Load existing config
   * 2. Make changes to form
   * 3. Click cancel
   * 4. Verify form is reset to original values
   *
   * Pattern 008: Use expect() for assertions
   */
  test('should reset form to original values when cancel is clicked', async ({ authenticatedSettingsPage }) => {
    // Arrange: Navigate to settings
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // Get original values
    const originalName = await authenticatedSettingsPage.getCreditorNameValue()
    const originalCity = await authenticatedSettingsPage.getCityValue()

    // Make changes
    const testData = generateTestSepaConfig()
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_name: testData.creditor_name,
      creditor_address_city: testData.creditor_address_city,
    })

    // Verify changes are in form
    expect(await authenticatedSettingsPage.getCreditorNameValue()).not.toBe(originalName)
    expect(await authenticatedSettingsPage.getCityValue()).not.toBe(originalCity)

    // Act: Click cancel
    await authenticatedSettingsPage.cancel()

    // Wait a bit for potential state update
    await authenticatedSettingsPage.page.waitForTimeout(300)

    // Assert: Form is reset to original values
    expect(await authenticatedSettingsPage.getCreditorNameValue()).toBe(originalName)
    expect(await authenticatedSettingsPage.getCityValue()).toBe(originalCity)
  })

  /**
   * Test: Country code auto-uppercase
   *
   * E2E Verification Flow:
   * 1. Enter lowercase country code
   * 2. Verify it's automatically uppercased
   * 3. Save successfully
   *
   * Pattern 008: Use expect() for assertions
   */
  test('should show IBAN validation indicator for valid and invalid IBANs', async ({ authenticatedSettingsPage }) => {
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // Enter invalid IBAN (bad checksum) → red X
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_iban: 'DE00000000000000000000',
    })
    await authenticatedSettingsPage.expectIbanInvalidIndicator()

    // Enter valid IBAN → green checkmark
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_iban: 'DE89370400440532013000',
    })
    await authenticatedSettingsPage.expectIbanValidIndicator()

    // IBAN with spaces → normalized (stripped by onChange handler)
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_iban: 'DE89 3704 0044 0532 0130 00',
    })
    const normalizedIban = await authenticatedSettingsPage.getIbanValue()
    expect(normalizedIban).toBe('DE89370400440532013000')
    await authenticatedSettingsPage.expectIbanValidIndicator()

    // Cancel to avoid persisting test data
    await authenticatedSettingsPage.cancel()
  })

  test('should auto-uppercase country code input', async ({ authenticatedSettingsPage }) => {
    // Arrange: Navigate to settings
    await authenticatedSettingsPage.waitForLoad()
    await authenticatedSettingsPage.clickSepaTab()

    // Act: Enter lowercase country code
    await authenticatedSettingsPage.fillSepaConfig({
      creditor_address_country: 'de', // lowercase
    })

    // Assert: Should be auto-uppercased
    const countryValue = await authenticatedSettingsPage.getCountryValue()
    expect(countryValue).toBe('DE')
  })
})
