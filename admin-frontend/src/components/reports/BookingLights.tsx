/** Every purchase of the period as a point of light: date across, time down (UC-A50, L). */

import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReportsOverview } from '../../api/generated/model'
import { showsMonthLabel } from '../../utils/chartScales'
import { dayNumber, monthStart } from '../../utils/reportPeriod'
import { OTHER_COLOR, eveningTime, hourRange, type CategoryLegend } from '../../utils/reportViews'
import { theme, withAlpha } from '../../styles/design-system'
import { TipRow, TipTitle } from './ChartTooltip'
import { useChartTooltip } from './chartTooltipContext'
import { ReportCard } from './ReportCard'
import { chartColors } from './reportTheme'
import { useElementWidth } from './useElementWidth'
import { useReportLabels } from './useReportLabels'

const HEIGHT = 290
const MARGIN = { left: 54, right: 14, top: 12, bottom: 28 }
/** Above this many points a glow on each costs more than it adds. */
const MAX_GLOWING = 300

export function BookingLights({ overview, legend }: { overview: ReportsOverview; legend: CategoryLegend }) {
  const { t } = useTranslation()
  const labels = useReportLabels()
  const tooltip = useChartTooltip()
  const [ref, width] = useElementWidth()
  const { period, timeline, bookings, categories, summary } = overview

  // Oldest first, so the newest booking lies on top where they overlap.
  const items = useMemo(() => [...bookings.items].reverse(), [bookings.items])
  const hours = useMemo(() => hourRange(items.map((b) => Number(b.time.slice(0, 2)))), [items])
  const categoryNames = new Map(categories.map((c) => [c.category_id, labels.category(c.names)]))

  const plotWidth = width - MARGIN.left - MARGIN.right
  const plotHeight = HEIGHT - MARGIN.top - MARGIN.bottom
  const first = dayNumber(period.date_from)
  const last = dayNumber(monthStart(period.date_to, 1))
  const x = (day: number) => MARGIN.left + ((day - first) / (last - first)) * plotWidth
  const top = hours[0] - 0.5
  const bottom = hours[hours.length - 1] + 1.2
  const y = (hour: number) => MARGIN.top + ((hour - top) / (bottom - top)) * plotHeight
  const months = timeline.points.map((p) => p.start)
  const capped = bookings.items.length < bookings.total

  return (
    <ReportCard
      testId="report-bookings"
      title={t('reports.bookings.title')}
      hint={t('reports.bookings.hint')}
      footer={
        <>
          {legend.own.map((c) => (
            <span key={c.category_id}>
              <i className="rpt-swatch" style={{ background: c.color }} />
              {labels.category(c.names)}
            </span>
          ))}
          {legend.other && (
            <span>
              <i className="rpt-swatch" style={{ background: OTHER_COLOR }} />
              {t('reports.otherCategories')}
            </span>
          )}
          {capped && (
            <span data-testid="report-bookings-capped">
              {t('reports.bookings.capped', {
                shown: labels.count(bookings.items.length),
                total: labels.count(bookings.total),
              })}
            </span>
          )}
          <span className="end">
            <b>{t('reports.bookingCount', { count: bookings.total, formatted: labels.count(bookings.total) })}</b>{' '}
            {t('reports.bookings.onDays')}{' '}
            <b>
              {t('reports.dayCount', {
                count: summary.active_day_count,
                formatted: labels.count(summary.active_day_count),
              })}
            </b>
          </span>
        </>
      }
    >
      <div className="rpt-chart" ref={ref} style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg viewBox={`0 0 ${width} ${HEIGHT}`} height={HEIGHT} role="img" aria-label={t('reports.bookings.aria')}>
            {hours
              .filter((hour) => hour % 2 === 0)
              .map((hour) => (
                <g key={hour}>
                  <line x1={MARGIN.left} x2={width - MARGIN.right} y1={y(hour)} y2={y(hour)} stroke={chartColors.grid} />
                  <text className="rpt-axis rpt-num" x={MARGIN.left - 10} y={y(hour) + 4} textAnchor="end">
                    {t('reports.hour', { hour: hour % 24 })}
                  </text>
                </g>
              ))}
            {months.map((month, i) => {
              const from = x(Math.max(first, dayNumber(month)))
              const to = x(dayNumber(monthStart(month, 1)))
              return (
                <g key={month}>
                  {i % 2 === 1 && (
                    <rect
                      x={from}
                      y={MARGIN.top}
                      width={to - from}
                      height={plotHeight}
                      fill={withAlpha(theme.colors.text.secondary, 0.035)}
                    />
                  )}
                  {showsMonthLabel(i, months.length, width) && (
                    <text className="rpt-axis" x={(from + to) / 2} y={HEIGHT - 8} textAnchor="middle">
                      {labels.monthShort(month)}
                    </text>
                  )}
                </g>
              )
            })}
            {items.map((booking, i) => {
              const color = legend.colorOf(booking.category_id)
              const name = labels.product(booking.names)
              const cx = x(dayNumber(booking.date) + 0.5)
              const cy = y(eveningTime(booking.time))
              return (
                <g
                  key={i}
                  className="rpt-light-hit"
                  data-testid="report-booking"
                  data-product={name}
                  {...tooltip(() => (
                    <>
                      <TipTitle>
                        {labels.fullDate(booking.date)} · {t('reports.clock', { time: booking.time })}
                      </TipTitle>
                      <TipRow
                        label={[name, labels.volume(booking.volume_ml)].filter(Boolean).join(' · ')}
                        value={labels.price(booking.amount_cents)}
                        color={color}
                      />
                      <TipRow
                        label={t('reports.category')}
                        value={categoryNames.get(booking.category_id) ?? labels.category(null)}
                      />
                    </>
                  ))}
                >
                  <g
                    className="rpt-light"
                    style={{ animationDelay: `${Math.round(((cx - MARGIN.left) / plotWidth) * 1400)}ms` }}
                  >
                    <circle cx={cx} cy={cy} r="11" fill={color} opacity="0.16" />
                    <circle
                      className="core"
                      cx={cx}
                      cy={cy}
                      r="5.5"
                      fill={color}
                      stroke={theme.colors.bg.card}
                      strokeWidth="2"
                      style={items.length <= MAX_GLOWING ? { filter: `drop-shadow(0 0 5px ${color})` } : undefined}
                    />
                  </g>
                </g>
              )
            })}
          </svg>
        )}
      </div>
    </ReportCard>
  )
}
