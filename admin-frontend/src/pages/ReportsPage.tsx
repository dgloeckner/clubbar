/**
 * Reports Page (UC-A50)
 *
 * One curated page instead of a report builder: the reader picks how far back
 * to look, and every view follows from one response of
 * `GET /admin/reports/overview`.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getReports } from '../api/generated/reports/reports'
import type { ReportsOverview } from '../api/generated/model'
import { Button } from '../components/common/Button'
import { PageHeader } from '../components/layout/PageHeader'
import { BookingLights } from '../components/reports/BookingLights'
import { ChartTooltipProvider } from '../components/reports/ChartTooltip'
import { KpiTiles } from '../components/reports/KpiTiles'
import { Participation } from '../components/reports/Participation'
import { PeakHoursHeatmap } from '../components/reports/PeakHoursHeatmap'
import { PeriodSwitch } from '../components/reports/PeriodSwitch'
import { ProductBubbles } from '../components/reports/ProductBubbles'
import { REPORT_CSS } from '../components/reports/reportTheme'
import { RevenueRace } from '../components/reports/RevenueRace'
import { UsageCalendar } from '../components/reports/UsageCalendar'
import { useApiError } from '../hooks/useApiError'
import { useLatestRequest } from '../hooks/useLatestRequest'
import { theme } from '../styles/design-system'
import { toClubIsoDate } from '../utils/dates'
import { DEFAULT_REPORT_PERIOD, reportRange, type ReportMonths } from '../utils/reportPeriod'
import { categoryLegend } from '../utils/reportViews'

const messageStyle: React.CSSProperties = {
  display: 'grid',
  justifyItems: 'center',
  gap: theme.spacing.lg,
  padding: '64px 24px',
  textAlign: 'center',
  color: theme.colors.text.secondary,
}

export function ReportsPage() {
  const { t } = useTranslation()
  const { apiErrorMessage } = useApiError()
  const request = useLatestRequest()
  const [months, setMonths] = useState<ReportMonths>(DEFAULT_REPORT_PERIOD)
  const [overview, setOverview] = useState<ReportsOverview | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(
    async (signal: AbortSignal) => {
      const { dateFrom, dateTo } = reportRange(months, toClubIsoDate(new Date()))
      setLoading(true)
      setError(null)
      try {
        const response = await getReports().getReportsOverview({ date_from: dateFrom, date_to: dateTo }, { signal })
        if (signal.aborted) return
        setOverview(response)
      } catch (err) {
        if (signal.aborted) return
        setOverview(null)
        setError(apiErrorMessage(err, t('reports.loadFailed')))
      } finally {
        if (!signal.aborted) setLoading(false)
      }
    },
    [months, apiErrorMessage, t]
  )

  useEffect(() => {
    void load(request.next())
  }, [load, request])

  return (
    <div data-testid="reports-page" className="rpt">
      <style>{REPORT_CSS}</style>
      <PageHeader title={t('reports.title')} actions={<PeriodSwitch value={months} onChange={setMonths} />} />

      {error && (
        <div className="rpt-card" style={messageStyle} role="alert" data-testid="report-error">
          <span>{error}</span>
          <Button variant="secondary" onClick={() => void load(request.next())} data-testid="report-retry">
            {t('common.retry')}
          </Button>
        </div>
      )}
      {!error && !overview && (
        <div style={messageStyle} data-testid="report-loading">
          {t('common.loading')}
        </div>
      )}
      {!error && overview && overview.summary.transaction_count === 0 && (
        <div className="rpt-card" style={messageStyle} data-testid="report-empty">
          {t('reports.empty')}
        </div>
      )}
      {!error && overview && overview.summary.transaction_count > 0 && (
        <ReportViews key={overview.period.date_from} overview={overview} stale={loading} />
      )}
    </div>
  )
}

/** Keyed by period, so choosing another one plays the entrance again. */
function ReportViews({ overview, stale }: { overview: ReportsOverview; stale: boolean }) {
  const legend = useMemo(() => categoryLegend(overview.categories), [overview.categories])

  return (
    <ChartTooltipProvider>
      <div className={`rpt-body${stale ? ' is-stale' : ''}`} data-testid="report-views" aria-busy={stale}>
        <KpiTiles overview={overview} />
        <div className="rpt-pair">
          <ProductBubbles overview={overview} legend={legend} />
          <PeakHoursHeatmap overview={overview} />
        </div>
        <BookingLights overview={overview} legend={legend} />
        <UsageCalendar overview={overview} />
        <div className="rpt-pair">
          <RevenueRace overview={overview} />
          <Participation overview={overview} />
        </div>
      </div>
    </ChartTooltipProvider>
  )
}
