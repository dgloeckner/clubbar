/**
 * The date-range filter every list page with a date shares (#1102, decision
 * 15): one select with fixed spans plus "Eigener Zeitraum".
 *
 * `periodFilterDef` builds the desktop `FilterBar` entry; `MobilePeriodFilter`
 * (its own file) is the same filter in the phone's filter panel. Both speak in filter patches
 * (`{ period, dateFrom, dateTo }`), which the page hands to
 * `useListQuery().setFilters` — the dates stay in the list state, so the
 * fetcher, the bar and the phone panel cannot disagree.
 */

import type { TFunction } from 'i18next'
import { CUSTOM_PERIOD, PERIOD_CHOICES, periodFilterPatch, type PeriodChoice } from '../../utils/periods'
import type { FilterDef } from './FilterBar'

export interface PeriodPatch {
  period: PeriodChoice
  dateFrom: string | undefined
  dateTo: string | undefined
}

export interface PeriodFilterState {
  period: PeriodChoice
  /** The span the page starts on; the filter counts as "set" on any other. */
  defaultPeriod: PeriodChoice
  dateFrom: string | undefined
  dateTo: string | undefined
  apply: (patch: PeriodPatch) => void
}

export function periodFilterDef(t: TFunction, state: PeriodFilterState): FilterDef {
  const { period, defaultPeriod, dateFrom, dateTo, apply } = state
  return {
    id: 'period',
    label: t('common.period'),
    value: period,
    defaultValue: defaultPeriod,
    options: PERIOD_CHOICES.map((choice) => ({ value: choice, label: t(`periods.long.${choice}`) })),
    onChange: (choice) => apply(periodFilterPatch(choice as PeriodChoice, { dateFrom, dateTo })),
    range: {
      customValue: CUSTOM_PERIOD,
      from: dateFrom ?? '',
      to: dateTo ?? '',
      onChange: (from, to) => apply({ period: CUSTOM_PERIOD, dateFrom: from || undefined, dateTo: to || undefined }),
    },
  }
}
