import type { ReactNode } from 'react'

interface ReportCardProps {
  testId: string
  title: string
  hint: string
  children: ReactNode
  /** The line under the chart: its legend, and the figure worth remembering. */
  footer?: ReactNode
}

export function ReportCard({ testId, title, hint, children, footer }: ReportCardProps) {
  return (
    <section className="rpt-card rpt-view" data-testid={testId}>
      <h2>{title}</h2>
      <p>{hint}</p>
      {children}
      {footer && (
        <div className="rpt-foot" data-testid={`${testId}-footer`}>
          {footer}
        </div>
      )}
    </section>
  )
}
