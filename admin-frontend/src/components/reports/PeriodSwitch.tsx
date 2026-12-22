import { useTranslation } from 'react-i18next'
import { REPORT_PERIODS, type ReportMonths } from '../../utils/reportPeriod'

interface PeriodSwitchProps {
  value: ReportMonths
  onChange: (months: ReportMonths) => void
}

export function PeriodSwitch({ value, onChange }: PeriodSwitchProps) {
  const { t } = useTranslation()

  return (
    <div className="rpt-periods" role="group" aria-label={t('reports.period')} data-testid="report-periods">
      {REPORT_PERIODS.map((months) => (
        <button
          key={months}
          type="button"
          className="rpt-period"
          data-testid={`report-period-${months}`}
          aria-pressed={months === value}
          onClick={() => onChange(months)}
        >
          {t('reports.months', { count: months })}
        </button>
      ))}
    </div>
  )
}
