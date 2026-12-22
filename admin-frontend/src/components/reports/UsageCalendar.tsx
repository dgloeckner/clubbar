/** A box per day of the last twelve months, the days of use lit (UC-A50, J). */

import { useLayoutEffect, useMemo, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReportsOverview } from '../../api/generated/model'
import { heatColor } from '../../utils/chartScales'
import { usageCalendar } from '../../utils/reportViews'
import { withAlpha } from '../../styles/design-system'
import { TipRow, TipTitle } from './ChartTooltip'
import { useChartTooltip } from './chartTooltipContext'
import { ReportCard } from './ReportCard'
import { chartColors } from './reportTheme'
import { useElementWidth } from './useElementWidth'
import { useReportLabels } from './useReportLabels'

const LEFT = 26
const TOP = 18
const GAP = 3

export function UsageCalendar({ overview }: { overview: ReportsOverview }) {
  const { t } = useTranslation()
  const labels = useReportLabels()
  const tooltip = useChartTooltip()
  const [ref, width] = useElementWidth()
  const scroller = useRef<HTMLDivElement>(null)
  const calendar = useMemo(() => usageCalendar(overview), [overview])
  const { weeks, days, months, used, best, favourite } = calendar

  // A year of weeks does not fit a phone at a size a finger can hit: there the
  // calendar keeps its cells and scrolls sideways, opened on the newest weeks.
  const scrolls = width < LEFT + weeks * 10
  const drawn = scrolls ? LEFT + weeks * 14 : width
  const cell = Math.max(7, Math.min(20, Math.floor((drawn - LEFT) / weeks) - GAP))
  const step = cell + GAP
  const height = TOP + 7 * step + 2
  // The first render has no width and so nothing drawn to scroll to.
  const measured = width > 0
  const max = Math.max(1, ...used.map((day) => day.revenue_cents))

  useLayoutEffect(() => {
    if (measured && scrolls && scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth
  }, [measured, scrolls, drawn])

  return (
    <ReportCard
      testId="report-calendar"
      title={t('reports.calendar.title')}
      hint={t('reports.calendar.hint')}
      footer={
        <>
          <span>
            <b>{t('reports.dayCount', { count: used.length, formatted: labels.count(used.length) })}</b>
          </span>
          {favourite && (
            <span>
              {t('reports.calendar.favourite')} <b>{labels.weekdayLong(favourite.weekday)}</b> ({labels.count(favourite.count)}×)
            </span>
          )}
          {best && (
            <span>
              {t('reports.calendar.best')} <b>{labels.date(best.date)}</b> · <b>{labels.price(best.revenue_cents)}</b>
            </span>
          )}
        </>
      }
    >
      <div className="rpt-chart" ref={ref}>
        <div ref={scroller} data-testid="report-calendar-scroll" style={{ overflowX: scrolls ? 'auto' : 'visible' }}>
          {width > 0 && (
            <svg
              viewBox={`0 0 ${drawn} ${height}`}
              height={height}
              style={{ width: drawn, maxWidth: 'none' }}
              role="img"
              aria-label={t('reports.calendar.aria', { count: used.length })}
            >
              {[0, 2, 4, 6].map((weekday) => (
                <text key={weekday} className="rpt-axis" x="0" y={TOP + weekday * step + cell - 1}>
                  {labels.weekdayShort(weekday)}
                </text>
              ))}
              {months.map((month) => (
                <text key={month.date} className="rpt-axis" x={LEFT + month.week * step} y="10">
                  {labels.monthShort(month.date)}
                </text>
              ))}
              {days.map((day) => {
                const lit = day.transaction_count > 0
                // Even the quietest day of use is plainly lit.
                const color = heatColor(lit ? 0.45 + 0.55 * (day.revenue_cents / max) : 0)
                return (
                  <rect
                    key={day.date}
                    className="rpt-day"
                    data-testid={lit ? 'report-calendar-day' : undefined}
                    data-date={day.date}
                    x={LEFT + day.week * step}
                    y={TOP + day.weekday * step}
                    width={cell}
                    height={cell}
                    rx={Math.min(4, cell / 3)}
                    fill={color}
                    style={{
                      animationDelay: `${day.week * 14}ms`,
                      filter: lit ? `drop-shadow(0 0 4px ${withAlpha(chartColors.glow, 0.7)})` : undefined,
                    }}
                    {...tooltip(() => (
                      <>
                        <TipTitle>{labels.fullDate(day.date)}</TipTitle>
                        {lit ? (
                          <>
                            <TipRow label={t('reports.kpi.bookings')} value={labels.count(day.transaction_count)} />
                            <TipRow label={t('reports.kpi.revenue')} value={labels.price(day.revenue_cents)} color={color} />
                          </>
                        ) : (
                          <TipRow label={t('reports.noBookings')} value="–" />
                        )}
                      </>
                    ))}
                  />
                )
              })}
            </svg>
          )}
        </div>
      </div>
    </ReportCard>
  )
}
