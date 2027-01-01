import { describe, expect, it } from 'vitest'
import { formatVolume } from '../styles/design-system'
import { transactionProductLabel } from './transactionProductLabel'

/**
 * What a booking is called on screen: the product's name in the reader's
 * language, then its size (ADR-0056).
 *
 * The transactions endpoint is language-agnostic (ADR-0002): it sends every
 * translation as a JSON string in `product_names` and no `product_name` at
 * all. A screen that read `product_name` printed a dash for every product
 * booking — the run screen's member detail did, while the journal beside it
 * named the same bookings correctly.
 */
describe('transactionProductLabel', () => {
  const names = JSON.stringify({ de: 'Helles', en: 'Lager' })

  it('names the product in the language asked for, from the translations the API sends', () => {
    expect(transactionProductLabel({ product_names: names }, 'de')).toBe('Helles')
    expect(transactionProductLabel({ product_names: names }, 'en')).toBe('Lager')
  })

  it('prints the size after the name, formatted for the reader', () => {
    expect(transactionProductLabel({ product_names: names, product_volume_ml: 500 }, 'de')).toBe(
      `Helles ${formatVolume(500, 'de-DE')}`,
    )
    expect(transactionProductLabel({ product_names: names, product_volume_ml: 500 }, 'en')).toBe(
      `Lager ${formatVolume(500, 'en-GB')}`,
    )
  })

  it('leaves a product without a size as its name alone', () => {
    expect(transactionProductLabel({ product_names: names, product_volume_ml: null }, 'de')).toBe('Helles')
  })

  it('accepts a name the API already resolved, when that is all there is', () => {
    expect(transactionProductLabel({ product_name: 'Radler', product_volume_ml: 330 }, 'de')).toBe(
      `Radler ${formatVolume(330, 'de-DE')}`,
    )
  })

  it('prefers the translations over an already resolved name', () => {
    expect(transactionProductLabel({ product_name: 'Helles', product_names: names }, 'en')).toBe('Lager')
  })

  it('falls back to the resolved name when the translations cannot be read', () => {
    expect(transactionProductLabel({ product_name: 'Radler', product_names: '{not json' }, 'de')).toBe('Radler')
  })

  it('answers null for a booking that carries no product, so the caller can show its note', () => {
    expect(transactionProductLabel({}, 'de')).toBeNull()
    expect(transactionProductLabel({ product_names: null, product_name: null, product_volume_ml: 500 }, 'de')).toBeNull()
    expect(transactionProductLabel({ product_names: '{}' }, 'de')).toBeNull()
  })
})
