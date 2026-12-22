/** This period's running revenue against the one before (UC-A50, A). */

import { useId, useState, type PointerEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReportsOverview } from '../../api/generated/model'
import {
  alignedCumulative,
  cumulative,
  niceMax,
  showsMonthLabel,
  smoothPath,
  type Point,
} from '../../utils/chartScales'
import { theme } from '../../styles/design-system'
import { unrecordedBuckets } from '../../utils/reportViews'
import { TipRow, TipTitle } from './ChartTooltip'
import { useChartTooltip } from './chartTooltipContext'
import { ReportCard } from './ReportCard'
import { chartColors } from './reportTheme'
import { useElementWidth } from './useElementWidth'
import { useReportLabels } from './useReportLabels'

const HEIGHT = 260
const MARGIN = { left: 62, right: 18, top: 18, bottom: 28 }

export function RevenueRace({ overview }: { overview: ReportsOverview }) {
  const { t } = useTranslation()
  const labels = useReportLabels()
  const tooltip = useChartTooltip()
  const [ref, width] = useElementWidth()
  const [hovered, setHovered] = useState<number | null>(null)
  const id = useId()

  const { points } = overview.timeline
  // Without records for the whole period before there is no opponent: its
  // line would run along zero and every lead would be the period's own takings.
  const compared = overview.comparison.available
  const last = points.length - 1
  const current = cumulative(points.map((p) => p.revenue_cents))
  const before = compared
    ? alignedCumulative(
        overview.previous_timeline.points.map((p) => p.revenue_cents),
        points.length
      )
    : null
  const max = niceMax(Math.max(current[last], before?.[last] ?? 0) * 1.05)

  const plotWidth = width - MARGIN.left - MARGIN.right
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const x = (i: number) => MARGIN.left + (last === 0 ? plotWidth / 2 : (i / last) * plotWidth)
  const y = (cents: number) => MARGIN.top + plotHeight - (cents / max) * plotHeight
  // Months before the records begin sit in a grey band with a dashed line:
  // their zero was never measured, and a coloured flat line reads as a quiet
  // spring. The coloured line and its area start where the records do.
  const unrecorded = unrecordedBuckets(
    points.map((p) => p.start),
    overview.comparison.records_since
  )
  const firstRecorded = Math.min(unrecorded, points.length)
  const currentPoints = current.map((cents, i): Point => [x(i), y(cents)])
  const recordedPoints = currentPoints.slice(firstRecorded)
  const line = smoothPath(recordedPoints)
  const unrecordedLine = unrecorded > 0 ? smoothPath(currentPoints.slice(0, unrecorded + 1)) : null
  const bandEnd =
    unrecorded === 0
      ? MARGIN.left
      : unrecorded >= points.length
        ? width - MARGIN.right
        : (x(unrecorded - 1) + x(unrecorded)) / 2

  const signed = (cents: number) => `${cents >= 0 ? '+' : '−'}${labels.price(Math.abs(cents))}`
  const lead = before ? current[last] - before[last] : null

  const indexAt = (event: PointerEvent) => {
    const { left } = event.currentTarget.getBoundingClientRect()
    return Math.max(0, Math.min(last, Math.round(((event.clientX - left) / plotWidth) * last)))
  }
  const track = (event: PointerEvent) => {
    const i = indexAt(event)
    setHovered(i)
    tooltip(() => (
      <>
        <TipTitle>{t('reports.race.until', { month: labels.monthYear(points[i].start) })}</TipTitle>
        {i < unrecorded ? (
          <TipRow label={t('reports.unrecorded')} value="—" color={chartColors.unrecorded} />
        ) : (
          <>
            <TipRow label={t('reports.thisPeriod')} value={labels.price(current[i])} color={chartColors.current} />
            {before && (
              <>
                <TipRow
                  label={t('reports.previousPeriod')}
                  value={labels.price(before[i])}
                  color={chartColors.previous}
                />
                <TipRow label={t('reports.race.lead')} value={signed(current[i] - before[i])} />
              </>
            )}
          </>
        )}
      </>
    )).onPointerMove(event)
  }
  const { onPointerLeave } = tooltip(
    () => null,
    () => setHovered(null)
  )

  return (
    <ReportCard
      testId="report-race"
      title={t('reports.race.title')}
      hint={compared ? t('reports.race.hint') : t('reports.race.hintAlone')}
      footer={
        <>
          <span>
            <i className="rpt-key" />
            {t('reports.thisPeriod')}
          </span>
          {lead === null ? (
            <span className="end" data-testid="report-race-no-comparison">
              {t('reports.noComparison')} – {labels.noComparison(overview.comparison.records_since)}
            </span>
          ) : (
            <>
              <span>
                <i className="rpt-key before" />
                {t('reports.previousPeriod')}
              </span>
              <span className="end">
                <b data-testid="report-race-lead">{signed(lead)}</b>{' '}
                {lead >= 0 ? t('reports.race.ahead') : t('reports.race.behind')}
              </span>
            </>
          )}
        </>
      }
    >
      <div className="rpt-chart" ref={ref} style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            viewBox={`0 0 ${width} ${HEIGHT}`}
            height={HEIGHT}
            role="img"
            aria-label={
              lead === null
                ? t('reports.race.ariaAlone', { total: labels.price(current[last]) })
                : t('reports.race.aria', { lead: signed(lead) })
            }
          >
            <defs>
              <linearGradient id={`${id}line`} x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor={chartColors.currentDeep} />
                <stop offset="1" stopColor={chartColors.current} />
              </linearGradient>
              <linearGradient id={`${id}area`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor={chartColors.glow} stopOpacity="0.34" />
                <stop offset="1" stopColor={chartColors.currentDeep} stopOpacity="0" />
              </linearGradient>
            </defs>
            {[0, 1, 2, 3, 4].map((tick) => {
              const cents = (max / 4) * tick
              return (
                <g key={tick}>
                  <line
                    x1={MARGIN.left}
                    x2={width - MARGIN.right}
                    y1={y(cents)}
                    y2={y(cents)}
                    stroke={chartColors.grid}
                  />
                  <text className="rpt-axis rpt-num" x={MARGIN.left - 10} y={y(cents) + 4} textAnchor="end">
                    {labels.axisPrice(cents)}
                  </text>
                </g>
              )
            })}
            {unrecorded > 0 && (
              <g data-testid="report-race-unrecorded">
                <rect
                  x={MARGIN.left}
                  y={MARGIN.top}
                  width={Math.max(0, bandEnd - MARGIN.left)}
                  height={plotHeight}
                  fill={chartColors.unrecordedBand}
                />
                {bandEnd - MARGIN.left > 110 && (
                  <text className="rpt-axis" x={(MARGIN.left + bandEnd) / 2} y={MARGIN.top + 16} textAnchor="middle">
                    {t('reports.unrecorded')}
                  </text>
                )}
                <path
                  d={unrecordedLine ?? ''}
                  fill="none"
                  stroke={chartColors.unrecorded}
                  strokeWidth="1.5"
                  strokeDasharray="3 4"
                />
              </g>
            )}
            {points.map(
              (point, i) =>
                showsMonthLabel(i, points.length, width) && (
                  <text key={point.start} className="rpt-axis" x={x(i)} y={HEIGHT - 8} textAnchor="middle">
                    {labels.monthShort(point.start)}
                  </text>
                )
            )}
            {before && (
              <path
                d={smoothPath(before.map((cents, i): Point => [x(i), y(cents)]))}
                fill="none"
                stroke={chartColors.previous}
                strokeWidth="1.5"
                strokeDasharray="5 5"
                opacity="0.7"
                style={{ animation: 'rpt-fade .8s .2s both' }}
              />
            )}
            <path
              d={`${line}L${x(last)},${y(0)}L${x(firstRecorded)},${y(0)}Z`}
              fill={`url(#${id}area)`}
              style={{ animation: 'rpt-fade 1.1s .7s both' }}
            />
            <path
              className="rpt-line"
              d={line}
              pathLength={1}
              fill="none"
              // A flat line has no height for a gradient to be measured in.
              stroke={current[last] === current[firstRecorded] ? chartColors.current : `url(#${id}line)`}
              strokeWidth="3"
              style={{ filter: `drop-shadow(0 0 8px ${chartColors.glow})` }}
            />
            <g style={{ animation: 'rpt-fade .4s 1.5s both' }}>
              <circle className="rpt-pulse" cx={x(last)} cy={y(current[last])} r="5" fill={chartColors.current} />
              <circle
                cx={x(last)}
                cy={y(current[last])}
                r="5"
                fill={chartColors.current}
                stroke={theme.colors.bg.card}
                strokeWidth="2"
              />
            </g>
            {hovered !== null && (
              <g>
                <line
                  x1={x(hovered)}
                  x2={x(hovered)}
                  y1={MARGIN.top}
                  y2={y(0)}
                  stroke={chartColors.onDark}
                  strokeOpacity="0.35"
                />
                {before && (
                  <circle
                    cx={x(hovered)}
                    cy={y(before[hovered])}
                    r="4"
                    fill={chartColors.previous}
                    stroke={theme.colors.bg.card}
                    strokeWidth="2"
                  />
                )}
                <circle
                  cx={x(hovered)}
                  cy={y(current[hovered])}
                  r="5"
                  fill={hovered < unrecorded ? chartColors.unrecorded : chartColors.current}
                  stroke={theme.colors.bg.card}
                  strokeWidth="2"
                />
              </g>
            )}
            <rect
              data-testid="report-race-hit"
              x={MARGIN.left}
              y={MARGIN.top}
              width={Math.max(0, plotWidth)}
              height={plotHeight + MARGIN.bottom}
              fill="transparent"
              // A finger drawn across the chart moves the crosshair; up and down still scrolls the page.
              style={{ touchAction: 'pan-y' }}
              onPointerDown={track}
              onPointerMove={track}
              onPointerLeave={onPointerLeave}
            />
          </svg>
        )}
      </div>
    </ReportCard>
  )
}
