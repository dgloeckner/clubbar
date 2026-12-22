import { useTranslation } from 'react-i18next'
import { DateField } from '../forms/DateField'
import { CUSTOM_PERIOD, PERIOD_CHOICES, periodFilterPatch, type PeriodChoice } from '../../utils/periods'
import { theme } from '../../styles/design-system'
import { MobileFilterRow } from './MobileFilterRow'
import type { PeriodFilterState } from './periodFilter'

/**
 * The phone control: the spans as a `MobileFilterRow`, and the two Date Fields
 * (a bottom sheet each, per the Date Field pattern) while "Eigener" is picked.
 *
 * Test ids: `<testId>-<choice>` per pill, `<testId>-from` / `<testId>-to`.
 */
export function MobilePeriodFilter({ state, testId }: { state: PeriodFilterState; testId: string }) {
  const { t } = useTranslation()
  const { period, dateFrom, dateTo, apply } = state

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <MobileFilterRow
        label={t('common.period')}
        options={PERIOD_CHOICES.map((choice) => ({
          value: choice,
          label: choice === CUSTOM_PERIOD ? t('periods.customShort') : t(`periods.${choice}`),
        }))}
        value={period}
        onChange={(choice) => apply(periodFilterPatch(choice as PeriodChoice, { dateFrom, dateTo }))}
        testId={testId}
      />
      {period === CUSTOM_PERIOD && (
        <div data-testid={`${testId}-range`} style={{ display: 'flex', gap: 8 }}>
          {(['from', 'to'] as const).map((edge) => (
            <label key={edge} style={{ flex: 1, fontSize: 12, color: theme.colors.text.secondary }}>
              <span style={{ display: 'block', marginBottom: 4 }}>{t(edge === 'from' ? 'common.dateFrom' : 'common.dateTo')}</span>
              <DateField
                testId={`${testId}-${edge}`}
                variant="filter"
                clearable
                ariaLabel={t(edge === 'from' ? 'common.dateFrom' : 'common.dateTo')}
                value={(edge === 'from' ? dateFrom : dateTo) ?? ''}
                onChange={(iso) =>
                  apply({
                    period: CUSTOM_PERIOD,
                    dateFrom: edge === 'from' ? iso || undefined : dateFrom,
                    dateTo: edge === 'to' ? iso || undefined : dateTo,
                  })
                }
              />
            </label>
          ))}
        </div>
      )}
    </div>
  )
}
