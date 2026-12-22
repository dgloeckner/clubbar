import { describe, expect, it } from 'vitest'
import de from '../../public/locales/de.json'
import en from '../../public/locales/en.json'

/**
 * Safari ignores `autocomplete="off"` and offers the admin's own address in any
 * field whose placeholder or label mentions one. See `searchFieldProps.ts`.
 */
function searchTexts(node: Record<string, unknown>, path = ''): [string, string][] {
  return Object.entries(node).flatMap(([key, value]): [string, string][] => {
    if (typeof value === 'string') return key === 'searchPlaceholder' ? [[path + key, value]] : []
    return searchTexts(value as Record<string, unknown>, `${path}${key}.`)
  })
}

describe.each([
  ['de', de],
  ['en', en],
])('search placeholders (%s)', (_language, locale) => {
  const texts = searchTexts(locale)

  it('finds the placeholders', () => {
    expect(texts.length).toBeGreaterThan(5)
  })

  it.each(texts)('%s does not read as a contact field: %s', (_key, text) => {
    expect(text).not.toMatch(/mail|\bname\b|adress|address/i)
  })
})
