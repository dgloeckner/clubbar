/**
 * Clip a2 — from Deckel to direct debit.
 *
 * The Kassenwart's main job, end to end: a settlement run over everybody with
 * an open tab, the SEPA file for the bank, and who is left out of it and why.
 */
import { test, expect, idFromTestId } from '../../fixtures/walkthrough'
import { ExcludedFromCollectionPage, NewSettlementPage } from '../../pages'
import { DEV_PRIVATE_KEY } from '../../fixtures/encryption'
import { TEST_CREDENTIALS } from '../../config/test-credentials'

test('a2 — from Deckel to direct debit', async ({
  page, capture, authenticatedSettlementsPage,
}) => {
  // -- A run picks members, not bookings, and starts with all of them (ADR-0030) --
  await authenticatedSettlementsPage.waitForPageLoad()
  const run = new NewSettlementPage(page)
  await run.gotoViaSettlements()
  await run.waitForLoaded()

  const summary = await run.getRunSummary()
  expect(summary.members).toBeGreaterThan(0)
  expect(summary.transactions).toBeGreaterThan(0)
  await run.expectCreateEnabled()
  await capture('A run starts with every member who has an open tab')

  // -- The commit: the run is created with what the summary stated --
  const settlementId = await run.create()
  await authenticatedSettlementsPage.waitForPageLoad()
  await expect(page.getByTestId(`settlements-table-row-${settlementId}`)).toBeVisible()
  await expect(page.getByTestId('settlements-announcements-queued')).toBeVisible()
  await capture('Created: each member is told before the money moves')

  // -- Member IBANs are sealed (#393): the export asks for the club's private key --
  await authenticatedSettlementsPage.openExportSepaDialog(settlementId)
  await authenticatedSettlementsPage.fillExportKeyAndPassword(
    DEV_PRIVATE_KEY, TEST_CREDENTIALS.admin.password,
  )
  expect(await authenticatedSettlementsPage.getExportKeyFieldValue()).not.toBe('')
  await capture('IBANs are sealed: the export asks for the club key')

  const response = await authenticatedSettlementsPage.submitExportSepaDialog()
  expect(response.status()).toBe(200)
  await expect(page.getByTestId('private-key-paste')).toBeHidden()
  // The list reloads after the export; the row is back when its status is.
  await authenticatedSettlementsPage.expectStatusBadge(settlementId, 'Exportiert')
  await capture('Exported: the SEPA file is ready for the bank')

  // -- Who was not collected from, and why: Lisa Hoffmann has no mandate --
  const excluded = new ExcludedFromCollectionPage(page)
  await excluded.gotoViaTab()
  const lisa = page.locator('[data-testid^="excluded-nomandate-row-"]').filter({ hasText: 'Hoffmann' })
  await excluded.expectMemberInNoMandateSection(await idFromTestId(lisa, 'excluded-nomandate-row-'))
  await capture('No mandate, no debit: who is left out, and why')
})
