/**
 * Clip a3 — a new member.
 *
 * Self-registration from the poster to the roster (#794), accepted ahead of
 * the paper (#1032): the prospect fills in the public form, the application
 * lands in the inbox, the Kassenwart accepts it, prints the mandate, and
 * records the signature when the paper comes back.
 */
import { randomUUID } from 'node:crypto'
import { test, expect, idFromTestId } from '../../fixtures/walkthrough'
import { MembersPage, RegistrationsPage, SettingsPage } from '../../pages'
import { lockClubConfig, unlockClubConfig } from '../../utils/clubConfigLock'
import {
  clearRegistrationAttempts,
  configureSelfRegistration,
  execSql,
  restoreClubDocumentUrl,
  serveClubDocument,
  stopServingClubDocument,
} from '../../utils/sql'
import { uniqueIban } from '../../utils/iban'

const PUBLIC_API = 'http://localhost:8080/api/public/registrations'
const PUBLIC_PAGE = 'http://localhost:8080/register/'

const APPLICANT = {
  firstName: 'Lena',
  lastName: 'Brandt',
  email: 'lena.brandt@sportverein-demo.de',
  // Shown in full on the form, so it is one nobody could mistake for an
  // account: a valid checksum over the account number 1234567890. It is also
  // not the IBAN of any seeded member — a second mandate on a known account is
  // flagged in the inbox, which is another story than this one.
  iban: 'DE14370400441234567890',
}

test.describe('a3', () => {
  // The club's registration settings are one row, shared with every other suite.
  test.beforeAll(() => {
    lockClubConfig()
    serveClubDocument()
  })

  test.afterAll(() => {
    stopServingClubDocument()
    restoreClubDocumentUrl()
    unlockClubConfig()
  })

  test('a3 — a new member', async ({ page, browser, request, capture }) => {
    // The poster's secret: what the QR code on the clubhouse wall carries.
    const secret = `walkthrough-${randomUUID()}`
    configureSelfRegistration(secret)
    // The helper writes the secret the way a test needs it; a club that printed
    // its poster also has the day it did so on the screen.
    execSql('UPDATE self_registration_config SET secret_rotated_at = NOW() WHERE id = 1')
    clearRegistrationAttempts()

    // Two applications are already waiting, so the inbox is not a list of one.
    for (const waiting of [
      { first_name: 'Jonas', last_name: 'Keller', email: 'jonas.keller@sportverein-demo.de', date_of_birth: '1992-03-14' },
      { first_name: 'Marie', last_name: 'Vogel', email: 'marie.vogel@sportverein-demo.de', date_of_birth: '2001-09-30' },
    ]) {
      const seeded = await request.post(PUBLIC_API, {
        data: { secret, preferred_language: 'de', iban: uniqueIban(), ...waiting },
      })
      expect(seeded.status(), await seeded.text()).toBe(201)
    }

    // -- 1. Registration is switched on, and the poster carries the link --
    const settings = new SettingsPage(page)
    await settings.gotoTab('club')
    await settings.clickSelfRegistrationTab()
    await expect(page.getByTestId('self-registration-status')).toHaveAttribute('data-enabled', 'true')
    await expect(page.getByTestId('self-registration-poster')).toBeEnabled()
    await page.getByTestId('self-registration-credentials').scrollIntoViewIfNeeded()
    await capture('Registration is on: a poster in the clubhouse carries the link')

    // -- 2. The prospect, in a browser of their own with no admin session in it --
    const visitor = await browser.newContext({
      viewport: page.viewportSize()!,
      baseURL: 'http://localhost:8080',
    })
    const form = await visitor.newPage()
    try {
      await form.goto(`${PUBLIC_PAGE}#${encodeURIComponent(secret)}`)
      await expect(form.getByTestId('screen-language')).toBeVisible()
      await form.getByTestId('language-de').click()
      await expect(form.getByTestId('screen-form')).toBeVisible()

      await form.getByTestId('field-first-name').fill(APPLICANT.firstName)
      await form.getByTestId('field-last-name').fill(APPLICANT.lastName)
      await form.getByTestId('field-date-of-birth').fill('23111979')
      await form.getByTestId('field-email').fill(APPLICANT.email)
      await form.getByTestId('field-iban').fill(APPLICANT.iban)
      await capture('A prospect scans it and fills in the form themselves', form)

      await form.getByTestId('submit-button').click()
      await expect(form.getByTestId('screen-review')).toBeVisible()
      await form.getByTestId('confirm-button').click()
      await expect(form.getByTestId('screen-done')).toBeVisible()
      await expect(form.getByTestId('mandate-reference')).not.toBeEmpty()
      await capture('Sent: the SEPA mandate is theirs to print and sign', form)
    } finally {
      await visitor.close()
    }

    // -- 3. The application is in the inbox, and the sidebar says so --
    const inbox = new RegistrationsPage(page)
    await inbox.open()
    await expect(page.getByTestId('registrations-count-badge').first()).toHaveText('3')
    const row = page.locator('[data-testid^="registration-row-"]').filter({ hasText: APPLICANT.lastName })
    const registrationId = await idFromTestId(row, 'registration-row-')
    await inbox.expectRowVisible(registrationId)
    await capture('The application is in the inbox, and the sidebar says so')

    // -- 4. Accepted ahead of the paper (#1032) --
    await inbox.openApproval(registrationId)
    await inbox.expectUnsignedAcceptanceExplained()
    await capture('Accept now; the signed mandate can follow')

    const approved = await inbox.acceptWithoutSignature()
    expect(approved.status()).toBe(201)

    // -- 5. A member, on the roster, with the mandate still open --
    await expect(page).toHaveURL(/\/members\?search=/)
    const members = new MembersPage(page)
    await members.expectTableVisible()
    const memberRow = page.locator('[data-testid^="members-table-row-"]').filter({ hasText: APPLICANT.lastName })
    const memberId = await idFromTestId(memberRow, 'members-table-row-')
    await members.expectMemberGapVisible(memberId, 'sepa')
    await capture('A member at once; the list shows the mandate is open')

    // -- 6. Every open mandate prints in one go --
    await members.openPrintMandatesDialog()
    await members.expectPrintDialogAsksForNoCredential()
    await capture('Open mandates print in one go, for signing at the bar')
    const pdf = await members.submitPrintMandates()
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-')

    // -- 7. The paper comes back signed: record the date --
    await members.openEditModalForMember(memberId)
    await members.expectFormModalVisible()
    await members.setMandateSignatureDate('28.12.2026')
    await members.submitForm()
    await members.expectFormModalHidden()
    expect(await members.getErrorMessage()).toBeNull()
    // The list reloads after a save. The row has to be back before its missing
    // chip means anything: a chip is also "hidden" on a table with no rows.
    await expect(memberRow).toBeVisible()
    await members.expectMemberGapVisible(memberId, 'card_uid')
    await members.expectMemberGapHidden(memberId, 'sepa')
    await capture('Signed paper back: record the date, and SEPA is valid')
  })
})
