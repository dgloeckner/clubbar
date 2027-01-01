import { formatVolume } from '../styles/design-system'
import { getIntlLocale, getLocalizedName } from './i18n-helpers'

/** The fields of a transaction, as the API lists it, that name its product. */
export interface TransactionProductFields {
  /** Every translation of the product's name, as a JSON string (ADR-0002). */
  product_names?: string | null
  /** A name already resolved to one language, where an endpoint sends one. */
  product_name?: string | null
  /** The product's size in whole millilitres, or null when it has none. */
  product_volume_ml?: number | null
}

/**
 * What a booking is called on screen: the product's name in the reader's
 * language, then its size (ADR-0056) — or `null` for a booking that carries no
 * product, so the caller can fall back to its note.
 *
 * One rule, because two screens listing the same bookings must not name them
 * differently. The transactions endpoint is language-agnostic: it sends the
 * translations in `product_names` and leaves the choice of language to the
 * panel. A screen that read `product_name` instead found nothing there and
 * printed a dash for every product booking.
 *
 * The size goes through `formatVolume` rather than a hand-rolled `${ml/1000} l`:
 * the rule is shared with the backend and the terminal through
 * `api/fixtures/volume-format.json`.
 */
export function transactionProductLabel(item: TransactionProductFields, lang: string): string | null {
  let name = item.product_name ?? ''

  if (typeof item.product_names === 'string') {
    try {
      name = getLocalizedName(JSON.parse(item.product_names), lang) || name
    } catch {
      // Unreadable translations: keep whatever name the row carried.
    }
  }

  if (name === '') return null

  return item.product_volume_ml != null
    ? `${name} ${formatVolume(item.product_volume_ml, getIntlLocale(lang))}`
    : name
}
