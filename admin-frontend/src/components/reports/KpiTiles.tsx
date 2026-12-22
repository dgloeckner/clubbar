/** The four headline figures, each with its months and its change (UC-A50). */

import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReportsOverview } from '../../api/generated/model'
import { smoothPath, type Point } from '../../utils/chartScales'
import { unrecordedBuckets } from '../../utils/reportViews'
import { CountUp } from './CountUp'
import { chartColors } from './reportTheme'
import { useElementWidth } from './useElementWidth'
import { useReportLabels } from './useReportLabels'

interface KpiTileProps {
  testId: string
  label: string
  value: number
  /** Null where the records do not cover the period before: there is nothing to compare with. */
  previous: number | null
  /** What to say in place of a change when `previous` is null. */
  noComparison: string
  format: (value: number) => string
  suffix?: string
  series: number[]
  /** How many of the series' buckets lie wholly before the records begin. */
  unrecorded: number
  colors: readonly [deep: string, bright: string]
  delayMs: number
}

function KpiTile({
  testId,
  label,
  value,
  previous,
  noComparison,
  format,
  suffix,
  series,
  unrecorded,
  colors,
  delayMs,
}: KpiTileProps) {
  const { t } = useTranslation()
  // An absolute change, on purpose: with a handful of bookings a month,
  // 4 → 6 is "2 more" and not "+50 %".
  const change = previous === null ? null : value - previous
  const direction = change === null ? 'none' : change > 0 ? 'up' : change < 0 ? 'down' : 'flat'

  return (
    <div className="rpt-card rpt-kpi" data-testid={testId} style={{ animationDelay: `${delayMs}ms` }}>
      <div className="label">{label}</div>
      <div className="value" data-testid={`${testId}-value`}>
        <CountUp value={value} format={format} />
        {suffix && <small>{suffix}</small>}
      </div>
      <div>
        <span className={`rpt-delta ${direction}`} data-testid={`${testId}-delta`}>
          {change === null
            ? t('reports.noComparison')
            : change === 0
              ? t('reports.unchanged')
              : `${change > 0 ? '▲' : '▼'} ${format(Math.abs(change))}`}
        </span>
        <span className="rpt-vs">{change === null ? noComparison : t('reports.vsPrevious')}</span>
      </div>
      <Sparkline series={series} unrecorded={unrecorded} colors={colors} />
    </div>
  )
}

const SPARK_HEIGHT = 46

function Sparkline({
  series,
  unrecorded,
  colors: [deep, bright],
}: {
  series: number[]
  unrecorded: number
  colors: readonly [string, string]
}) {
  const [ref, width] = useElementWidth()
  const gradient = useId()
  const max = Math.max(...series, 1)
  const points = series.map((value, i): Point => [
    (i / Math.max(1, series.length - 1)) * width,
    SPARK_HEIGHT - 4 - (value / max) * (SPARK_HEIGHT - 12),
  ])
  // The buckets before the records begin are drawn grey and dashed, up to the
  // first recorded one so the two lines meet; the colour starts where the
  // records do. Their zero is no quiet month, and must not look like one.
  const recorded = points.slice(Math.min(unrecorded, points.length))
  const line = smoothPath(recorded)
  const before = unrecorded > 0 ? smoothPath(points.slice(0, unrecorded + 1)) : null
  const from = recorded.length > 0 ? recorded[0][0] : width

  return (
    <div className="rpt-spark" ref={ref}>
      {width > 0 && (
        <svg viewBox={`0 0 ${width} ${SPARK_HEIGHT}`} width={width} height={SPARK_HEIGHT} aria-hidden="true">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={bright} stopOpacity="0.42" />
              <stop offset="1" stopColor={deep} stopOpacity="0" />
            </linearGradient>
          </defs>
          {before && (
            <path
              data-testid="report-spark-unrecorded"
              d={before}
              fill="none"
              stroke={chartColors.unrecorded}
              strokeWidth="1.5"
              strokeDasharray="3 4"
              style={{ animation: 'rpt-fade 1s .3s both' }}
            />
          )}
          {recorded.length > 0 && (
            <>
              <path
                d={`${line}L${width},${SPARK_HEIGHT}L${from},${SPARK_HEIGHT}Z`}
                fill={`url(#${gradient})`}
                style={{ animation: 'rpt-fade 1s .3s both' }}
              />
              <path
                className="rpt-line"
                d={line}
                pathLength={1}
                fill="none"
                stroke={bright}
                strokeWidth="2"
                style={{ animationDuration: '1.2s', animationDelay: '.15s', filter: `drop-shadow(0 0 5px ${bright})` }}
              />
            </>
          )}
        </svg>
      )}
    </div>
  )
}

export function KpiTiles({ overview }: { overview: ReportsOverview }) {
  const { t } = useTranslation()
  const labels = useReportLabels()
  const { summary, previous_summary: before, timeline, members, comparison } = overview
  const { points } = timeline
  // Before the records begin a zero is not a quiet period but an unrecorded
  // one, and a change against it would be a gain the club never made.
  const compared = comparison.available
  const noComparison = labels.noComparison(comparison.records_since)
  const unrecorded = unrecordedBuckets(
    points.map((p) => p.start),
    comparison.records_since
  )

  return (
    <div className="rpt-kpis" data-testid="report-kpis">
      <KpiTile
        testId="report-kpi-revenue"
        label={t('reports.kpi.revenue')}
        value={summary.revenue_cents}
        previous={compared ? before.revenue_cents : null}
        noComparison={noComparison}
        format={labels.price}
        series={points.map((p) => p.revenue_cents)}
        unrecorded={unrecorded}
        colors={chartColors.kpi.revenue}
        delayMs={0}
      />
      <KpiTile
        testId="report-kpi-bookings"
        label={t('reports.kpi.bookings')}
        value={summary.transaction_count}
        previous={compared ? before.transaction_count : null}
        noComparison={noComparison}
        format={labels.count}
        series={points.map((p) => p.transaction_count)}
        unrecorded={unrecorded}
        colors={chartColors.kpi.bookings}
        delayMs={70}
      />
      <KpiTile
        testId="report-kpi-members"
        label={t('reports.kpi.members')}
        value={members.active}
        previous={compared ? members.previous_active : null}
        noComparison={noComparison}
        format={labels.count}
        suffix={t('reports.ofTotal', { total: labels.count(members.total) })}
        series={points.map((p) => p.unique_member_count)}
        unrecorded={unrecorded}
        colors={chartColors.kpi.members}
        delayMs={140}
      />
      <KpiTile
        testId="report-kpi-days"
        label={t('reports.kpi.days')}
        value={summary.active_day_count}
        previous={compared ? before.active_day_count : null}
        noComparison={noComparison}
        format={labels.count}
        series={points.map((p) => p.active_day_count)}
        unrecorded={unrecorded}
        colors={chartColors.kpi.days}
        delayMs={210}
      />
    </div>
  )
}
