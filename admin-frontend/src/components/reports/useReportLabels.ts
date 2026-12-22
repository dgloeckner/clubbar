import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { useFormatters } from '../../hooks/useFormatters'
import { getLocalizedName } from '../../utils/i18n-helpers'
import { parseApiDate } from '../../utils/dates'

/** 2024-01-01 was a Monday. */
const weekday = (index: number) => new Date(2024, 0, 1 + index)

/** How the reports page names products, categories, months, days and counts. */
export function useReportLabels() {
  const { t } = useTranslation()
  const { intlLocale, language, formatVolume, formatPrice, formatAxisPrice, formatDate } = useFormatters()

  return useMemo(() => {
    const intl = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(intlLocale, options)
    const weekdayShort = intl({ weekday: 'short' })
    const weekdayLong = intl({ weekday: 'long' })
    const monthShort = intl({ month: 'short' })
    const monthYear = intl({ month: 'short', year: 'numeric' })
    const fullDate = intl({ weekday: 'long', day: '2-digit', month: '2-digit', year: 'numeric' })
    const integer = new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 0 })
    const oneDecimal = new Intl.NumberFormat(intlLocale, { maximumFractionDigits: 1 })
    const percent = new Intl.NumberFormat(intlLocale, { style: 'percent', maximumFractionDigits: 0 })

    return {
      weekdayShort: (index: number) => weekdayShort.format(weekday(index)).replace(/\.$/, ''),
      weekdayLong: (index: number) => weekdayLong.format(weekday(index)),
      monthShort: (date: string) => monthShort.format(parseApiDate(date)).replace(/\.$/, ''),
      monthYear: (date: string) => monthYear.format(parseApiDate(date)),
      fullDate: (date: string) => fullDate.format(parseApiDate(date)),
      date: formatDate,
      count: (value: number) => integer.format(value),
      decimal: (value: number) => oneDecimal.format(value),
      percent: (share: number) => percent.format(share),
      price: formatPrice,
      axisPrice: formatAxisPrice,
      category: (names: Record<string, string> | null | undefined) =>
        getLocalizedName(names, language) || t('reports.unnamedCategory'),
      product: (names: Record<string, string> | null | undefined) =>
        getLocalizedName(names, language) || t('reports.unnamedProduct'),
      volume: formatVolume,
      /** Why there is no change to show: the records begin too late to cover the period before. */
      noComparison: (recordsSince: string | null | undefined) =>
        recordsSince
          ? t('reports.recordsSince', { date: formatDate(recordsSince) })
          : t('reports.noRecordsBefore'),
    }
    // The formatters are rebuilt on every render and depend on the language alone.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [intlLocale, language, t])
}

export type ReportLabels = ReturnType<typeof useReportLabels>
