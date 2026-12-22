/** One bubble per product: its size the units sold, its colour the category (UC-A50, D). */

import { useId, useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import type { ReportsOverview } from '../../api/generated/model'
import { packBubbles } from '../../utils/bubblePacking'
import { CATEGORY_COLORS, OTHER_COLOR, type CategoryLegend } from '../../utils/reportViews'
import { TipRow, TipTitle } from './ChartTooltip'
import { useChartTooltip } from './chartTooltipContext'
import { ReportCard } from './ReportCard'
import { useElementWidth } from './useElementWidth'
import { useReportLabels } from './useReportLabels'

const HEIGHT = 300
/** From this radius on a bubble has room for its name. */
const LABEL_RADIUS = 30
/** …and from this one on for its number alone. */
const COUNT_RADIUS = 14

export function ProductBubbles({ overview, legend }: { overview: ReportsOverview; legend: CategoryLegend }) {
  const { t } = useTranslation()
  const labels = useReportLabels()
  const tooltip = useChartTooltip()
  const [ref, width] = useElementWidth()
  const gradient = useId()
  const { products, categories, summary } = overview

  const bubbles = useMemo(
    () => (width > 0 ? packBubbles(products.top.map((p) => p.transaction_count), width, HEIGHT) : []),
    [products.top, width]
  )
  const categoryNames = new Map(categories.map((c) => [c.category_id, labels.category(c.names)]))
  const hidden = products.total - products.top.length

  const share = (label: string, color: string, row: { transaction_count: number; revenue_cents: number }) => (
    <span key={label}>
      <i className="rpt-swatch" style={{ background: color }} />
      {label} · <b>{labels.count(row.transaction_count)}</b> {t('reports.units')} · <b>{labels.price(row.revenue_cents)}</b>{' '}
      ({labels.percent(summary.revenue_cents > 0 ? row.revenue_cents / summary.revenue_cents : 0)})
    </span>
  )

  return (
    <ReportCard
      testId="report-products"
      title={t('reports.products.title')}
      hint={t('reports.products.hint')}
      footer={
        <>
          {legend.own.map((c) => share(labels.category(c.names), c.color, c))}
          {legend.other && share(t('reports.otherCategories'), OTHER_COLOR, legend.other)}
          {hidden > 0 && <span>{t('reports.products.more', { count: hidden })}</span>}
        </>
      }
    >
      <div className="rpt-chart" ref={ref} style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg viewBox={`0 0 ${width} ${HEIGHT}`} height={HEIGHT} role="img" aria-label={t('reports.products.aria')}>
            <defs>
              {[...CATEGORY_COLORS, OTHER_COLOR].map((color) => (
                <radialGradient key={color} id={`${gradient}${color.slice(1)}`} cx="35%" cy="30%" r="75%">
                  <stop offset="0" stopColor={color} />
                  <stop offset="1" stopColor={color} stopOpacity="0.5" />
                </radialGradient>
              ))}
              <radialGradient id={`${gradient}shine`} cx="34%" cy="26%" r="42%">
                <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </radialGradient>
            </defs>
            {products.top.map((product, i) => {
              const { x, y, r } = bubbles[i]
              const color = legend.colorOf(product.category_id)
              const name = labels.product(product.names)
              const fontSize = labelSize(name, r)
              return (
                <g
                  key={product.product_id ?? i}
                  className="rpt-float"
                  style={{ animationDuration: `${4 + (i % 4)}s`, animationDelay: `${-i * 0.6}s` }}
                >
                  <g
                    className="rpt-bubble"
                    data-testid="report-bubble"
                    data-product={name}
                    style={{ animationDelay: `${i * 70}ms` }}
                    {...tooltip(() => (
                      <>
                        <TipTitle>{[name, labels.volume(product.volume_ml)].filter(Boolean).join(' · ')}</TipTitle>
                        <TipRow
                          label={t('reports.category')}
                          value={categoryNames.get(product.category_id) ?? labels.category(null)}
                          color={color}
                        />
                        <TipRow label={t('reports.units')} value={labels.count(product.transaction_count)} />
                        <TipRow label={t('reports.kpi.revenue')} value={labels.price(product.revenue_cents)} />
                      </>
                    ))}
                  >
                    <circle cx={x} cy={y} r={r} fill={`url(#${gradient}${color.slice(1)})`} stroke={color} strokeOpacity="0.9" />
                    <circle cx={x} cy={y} r={r} fill={`url(#${gradient}shine)`} />
                    {r < LABEL_RADIUS && r >= COUNT_RADIUS && (
                      <text className="rpt-num" x={x} y={y + 4} fontSize="11">
                        {labels.count(product.transaction_count)}
                      </text>
                    )}
                    {r >= LABEL_RADIUS && (
                      <>
                        <text x={x} y={y - 2} fontSize={fontSize} fontWeight="600">
                          {shorten(name, labelWidth(r) / (fontSize * GLYPH))}
                        </text>
                        <text className="rpt-num" x={x} y={y + 15} fontSize="12" fillOpacity="0.9">
                          {labels.count(product.transaction_count)}
                        </text>
                      </>
                    )}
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

/** Average width of a letter, as a share of the font size. */
const GLYPH = 0.56
const labelWidth = (r: number) => r * 1.75

/** The largest size at which the name fits its bubble, within what is readable. */
function labelSize(name: string, r: number): number {
  return Math.max(9.5, Math.min(14, r / 3, labelWidth(r) / (name.length * GLYPH)))
}

/** A name cut to what the bubble's width holds; the tooltip has all of it. */
function shorten(name: string, characters: number): string {
  const room = Math.floor(characters)
  return name.length <= room ? name : `${name.slice(0, Math.max(1, room - 1)).trimEnd()}…`
}
