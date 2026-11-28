import type { TFunction } from 'i18next'

/**
 * The `(key, options?) => string` shape the formatting helpers take
 * (`auditLogSummary`, `reportDimensions`), so their tests can hand in a plain
 * function instead of a configured i18next instance.
 *
 * i18next 27 no longer accepts `undefined` as `t`'s second argument, so its
 * `TFunction` stopped being assignable to that shape. This adapter is the one
 * place that bridges the two: an absent `options` becomes `{}`.
 */
export type PlainT = (key: string, options?: Record<string, unknown>) => string

export const plainT =
  (t: TFunction): PlainT =>
  (key, options) =>
    t(key, options ?? {})
