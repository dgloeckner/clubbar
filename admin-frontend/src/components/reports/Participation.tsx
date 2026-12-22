/** How many members take part: one dot each, and never whose (UC-A50, K). */

import { useTranslation } from 'react-i18next'
import type { ReportsOverview } from '../../api/generated/model'
import { participationDots } from '../../utils/reportViews'
import { CountUp } from './CountUp'
import { ReportCard } from './ReportCard'
import { useReportLabels } from './useReportLabels'

export function Participation({ overview }: { overview: ReportsOverview }) {
  const { t } = useTranslation()
  const labels = useReportLabels()
  const { members, summary } = overview
  const { dots, lit, membersPerDot } = participationDots(members.active, members.total)
  const columns = dots <= 60 ? 10 : dots <= 150 ? 15 : 20
  const change = members.active - members.previous_active
  // Before the records begin nobody bought, so everyone would read as new and
  // as a gain: say there is nothing to compare with instead.
  const compared = overview.comparison.available

  return (
    <ReportCard
      testId="report-participation"
      title={t('reports.participation.title')}
      hint={
        membersPerDot === 1
          ? t('reports.participation.hint')
          : t('reports.participation.hintMany', { members: labels.count(membersPerDot) })
      }
      footer={
        <>
          {compared ? (
            <>
              <span>
                {t('reports.participation.before')} <b>{labels.count(members.previous_active)}</b> (
                {change === 0 ? t('reports.unchanged') : `${change > 0 ? '+' : '−'}${labels.count(Math.abs(change))}`})
              </span>
              <span>
                <b data-testid="report-participation-new">{labels.count(members.new)}</b>{' '}
                {t('reports.participation.new')}
              </span>
            </>
          ) : (
            <span data-testid="report-participation-no-comparison">
              {t('reports.noComparison')} – {labels.noComparison(overview.comparison.records_since)}
            </span>
          )}
          {members.active > 0 && (
            <span className="end">
              Ø <b>{labels.decimal(summary.transaction_count / members.active)}</b> {t('reports.participation.average')}
            </span>
          )}
        </>
      }
    >
      <div className="rpt-part">
        <div>
          <div className="rpt-big" data-testid="report-participation-value">
            <CountUp value={members.active} format={labels.count} />
            <small>{t('reports.ofTotal', { total: labels.count(members.total) })}</small>
          </div>
          <div className="sub">{t('reports.participation.sentence')}</div>
        </div>
        <div
          className="rpt-dots"
          role="img"
          aria-label={t('reports.participation.aria', { active: members.active, total: members.total })}
          style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`, gap: columns === 10 ? 10 : 6 }}
        >
          {Array.from({ length: dots }, (_, i) => (
            <i
              key={i}
              className={`rpt-dot${i < lit ? ' on' : ''}`}
              data-testid={i < lit ? 'report-member-dot-lit' : 'report-member-dot'}
              style={{ animationDelay: `${Math.round((i * 1200) / Math.max(30, dots))}ms` }}
            />
          ))}
        </div>
      </div>
    </ReportCard>
  )
}
