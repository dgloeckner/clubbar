import { randomUUID } from 'crypto'
import { expect, type APIRequestContext } from '@playwright/test'
import { uniqueIban } from './iban'

export interface ReportSale {
  transactionId: string
  memberId: string
  memberLastName: string
  categoryId: string
  categoryName: string
  productName: string
  amountCents: number
  count: number
}

/**
 * A purchase the reports page can be held to: one member, one category and one
 * product nobody else uses, bought `count` times just now at a terminal.
 *
 * Everything is uniquely named, so a test finds *its* sale by name among
 * whatever parallel workers are booking (Patterns 001 and 003).
 */
export async function seedReportSale(
  admin: APIRequestContext,
  terminal: APIRequestContext,
  { count = 1, amountCents = 350 }: { count?: number; amountCents?: number } = {},
): Promise<ReportSale> {
  const unique = randomUUID().substring(0, 8)
  const memberLastName = `Buyer${unique}`
  const categoryName = `Kategorie ${unique}`
  const productName = `Helles ${unique}`

  const member = await admin.post('/api/admin/members', {
    data: {
      first_name: 'Report',
      last_name: memberLastName,
      email: `report-sale-${unique}@example.com`,
      date_of_birth: '1985-06-15',
      iban: uniqueIban(),
      mandate_signed_at: '2026-01-15',
      preferred_language: 'de',
    },
  })
  expect(member.ok(), await member.text()).toBeTruthy()
  const memberId: string = (await member.json()).id

  const category = await admin.post('/api/admin/categories', {
    data: { names: { de: categoryName, en: categoryName } },
  })
  expect(category.ok(), await category.text()).toBeTruthy()
  const categoryId: string = (await category.json()).id

  const product = await admin.post('/api/admin/products', {
    data: {
      names: { de: productName, en: productName },
      price_cents: amountCents,
      volume_ml: 500,
      category_id: categoryId,
    },
  })
  expect(product.ok(), await product.text()).toBeTruthy()
  const productId: string = (await product.json()).id

  const transactions = Array.from({ length: count }, () => ({
    id: randomUUID(),
    member_id: memberId,
    product_id: productId,
    amount_cents: amountCents,
    created_at: new Date().toISOString(),
  }))
  const upload = await terminal.post('/api/sync/transactions', { data: { transactions } })
  expect(upload.status(), await upload.text()).toBe(201)
  expect((await upload.json()).rejected.count).toBe(0)

  return {
    transactionId: transactions[0].id,
    memberId,
    memberLastName,
    categoryId,
    categoryName,
    productName,
    amountCents,
    count,
  }
}
