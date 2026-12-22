/**
 * Keeps password managers and browser autofill off a field that is not a login
 * (LastPass offered to fill the members search with the admin's own address).
 *
 * Each manager reads its own attribute; there is no standard one. Safari reads
 * none of them and ignores `autocomplete="off"`: it goes by the words in the
 * placeholder and the label, so a search box must not say "E-Mail" or "Name"
 * either — `searchPlaceholders.test.ts` holds the locale files to that.
 */
export const NO_AUTOFILL_PROPS = {
  autoComplete: 'off',
  'data-lpignore': 'true',
  'data-1p-ignore': 'true',
  'data-bwignore': 'true',
  'data-form-type': 'other',
} as const

/** For every search box in the panel. */
export const SEARCH_FIELD_PROPS = { ...NO_AUTOFILL_PROPS, name: 'search' } as const
