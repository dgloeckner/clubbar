/** Weekday by hour, the count in every cell that has one (UC-A50, G). */

import { Fragment, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReportsOverview } from '../../api/generated/model'
import { heatColor } from '../../utils/chartScales'
import { heatGrid, type HeatCell } from '../../utils/reportViews'
import { withAlpha } from '../../styles/design-system'
import { TipRow, TipTitle } from './ChartTooltip'
import { useChartTooltip } from './chartTooltipContext'
import { ReportCard } from './ReportCard'
import { chartColors } from './reportTheme'
import { useReportLabels } from './useReportLabels'

export function PeakHoursHeatmap({ overview }: { overview: ReportsOverview }) {
  const { t } = useTranslation()
  const labels = useReportLabels()
  const tooltip = useChartTooltip()
  const [hot, setHot] = useState<HeatCell | null>(null)
  const { hours, rows, peak } = useMemo(() => heatGrid(overview.peak_hours), [overview.peak_hours])
  const max = peak?.count ?? 1

  // A cell past midnight sits in the evening's row, and its hour is already the
  // next day's: "Nacht auf Samstag, 0–1 Uhr" is true of both.
  const slot = (cell: HeatCell) => {
    const range = { from: cell.hour % 24, to: (cell.hour + 1) % 24 }
    return cell.hour >= 24
      ? t('reports.peakHours.nightSlot', { ...range, weekday: labels.weekdayLong((cell.row + 1) % 7) })
      : t('reports.peakHours.slot', { ...range, weekday: labels.weekdayLong(cell.row) })
  }

  return (
    <ReportCard
      testId="report-peak-hours"
      title={t('reports.peakHours.title')}
      hint={t('reports.peakHours.hint')}
      footer={
        <>
          {peak && (
            <span>
              {t('reports.peakHours.busiest')} <b>{slot(peak)}</b> ·{' '}
              {t('reports.bookingCount', { count: peak.count, formatted: labels.count(peak.count) })}
            </span>
          )}
          <span className="rpt-scale">
            {t('reports.peakHours.few')} <i /> {t('reports.peakHours.many')}
          </span>
        </>
      }
    >
      <div
        className="rpt-heat"
        role="img"
        aria-label={peak ? t('reports.peakHours.aria', { slot: slot(peak), count: peak.count }) : t('reports.peakHours.title')}
        style={{ gridTemplateColumns: `30px repeat(${hours.length}, minmax(0, 1fr))` }}
      >
        <div />
        {hours.map((hour) => (
          <div key={hour} className={`hour${hot?.hour === hour ? ' hot' : ''}`}>
            {hour % 24}
          </div>
        ))}
        {rows.map((cells, row) => (
          <Fragment key={row}>
            <div className={`day${hot?.row === row ? ' hot' : ''}`}>{labels.weekdayShort(row)}</div>
            {cells.map((cell, column) => {
              const share = cell.count / max
              const isPeak = cell === peak
              const { onPointerMove, ...handlers } = tooltip(
                () => (
                  <>
                    <TipTitle>{slot(cell)}</TipTitle>
                    {cell.count > 0 ? (
                      <>
                        <TipRow label={t('reports.kpi.bookings')} value={labels.count(cell.count)} color={heatColor(share)} />
                        <TipRow label={t('reports.peakHours.ofPeak')} value={labels.percent(share)} />
                      </>
                    ) : (
                      <TipRow label={t('reports.noBookings')} value="–" />
                    )}
                  </>
                ),
                () => setHot(null)
              )
              return (
                <div
                  key={cell.hour}
                  className={`rpt-cell${isPeak ? ' peak' : ''}`}
                  data-testid={isPeak ? 'report-peak-cell' : undefined}
                  style={{
                    color: share > 0.55 ? chartColors.onBright : chartColors.onDark,
                    background: heatColor(share),
                    animationDelay: isPeak ? `${(row + column) * 28}ms, 1.2s` : `${(row + column) * 28}ms`,
                    boxShadow:
                      share > 0.6 ? `0 0 ${Math.round(share * 14)}px ${withAlpha(chartColors.glow, share * 0.55)}` : undefined,
                  }}
                  {...handlers}
                  onPointerMove={(event) => {
                    setHot(cell)
                    onPointerMove(event)
                  }}
                >
                  {cell.count > 0 ? labels.count(cell.count) : ''}
                </div>
              )
            })}
          </Fragment>
        ))}
      </div>
    </ReportCard>
  )
}
