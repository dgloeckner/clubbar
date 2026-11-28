/**
 * Reports Page
 * Advanced reporting dashboard for revenue, consumption, transactions,
 * and terminal activity.
 * Implements UC-A50, UC-A52
 */

import { useEffect, useMemo, useState, useCallback, useRef } from 'react'
import { useTranslation } from 'react-i18next'
import { plainT } from '../i18n/plainT'
import { PageHeader } from '../components/layout/PageHeader'
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts'
import { getReports } from '../api/generated/reports/reports'
import type { GetReportGroupBy } from '../api/generated/model'
import { toIsoDate } from '../utils/dates'
import { reportDimensionLabel } from '../utils/reportDimensions'
import { useAuth } from '../context/AuthContext'
import { reportTabsFor, firstReportTab } from '../utils/adminRoles'

// ─── Local Types (UI-facing, mapped from generated API types) ─────────────────

type ReportType = 'revenue' | 'consumption' | 'transactions'
type GroupBy = GetReportGroupBy

interface ReportParams {
  date_from?: string
  date_to?: string
  group_by?: GroupBy
}

interface ReportRow {
  /** Null when the group has no name — see `utils/reportDimensions`. */
  dimension: string | null
  /** The product/category/member the row groups on; null for date groupings. */
  dimension_id: string | null
  revenue_cents: number
  count: number
  percentage: number
}

interface ReportMetadata {
  total_revenue_cents: number
  unique_member_count: number
  total_count: number
  avg_transaction_cents: number
  date_from: string
  date_to: string
  group_by: GroupBy
  report_type: ReportType
}

interface ReportResponse {
  metadata: ReportMetadata
  rows: ReportRow[]
}

interface TerminalActivityParams {
  date_from: string
  date_to: string
}

interface TerminalSession {
  date: string
  start_time: string | null
  end_time: string | null
  transaction_count: number
  revenue_cents: number
}

interface HourlyBucket {
  hour: number
  transaction_count: number
}

interface TerminalSummary {
  terminal_id: string
  terminal_name: string
  transaction_count: number
  // Not computed by the backend's terminal-activity aggregation — always 0.
  revenue_cents: number
}

interface TerminalActivityResponse {
  sessions: TerminalSession[]
  hourly_distribution: HourlyBucket[]
  terminal_summaries: TerminalSummary[]
  metadata: {
    date_from: string
    date_to: string
    total_transactions: number
    total_revenue_cents: number
  }
}

// ─── API Wrappers (map generated client responses to local types) ─────────────

async function getReport(reportType: ReportType, params: ReportParams = {}, signal?: AbortSignal): Promise<ReportResponse> {
  const raw = await getReports().getReport(reportType, params, { signal })
  return {
    metadata: {
      total_revenue_cents: raw.summary?.total_revenue_cents ?? 0,
      unique_member_count: raw.summary?.unique_member_count ?? 0,
      total_count: raw.summary?.transaction_count ?? 0,
      avg_transaction_cents: raw.summary?.avg_transaction_cents ?? 0,
      date_from: raw.metadata?.filters?.date_from ?? params.date_from ?? '',
      date_to: raw.metadata?.filters?.date_to ?? params.date_to ?? '',
      group_by: raw.metadata?.filters?.group_by ?? params.group_by ?? 'month',
      report_type: reportType,
    },
    rows: (raw.data ?? []).map((row) => ({
      // `?? null`, never `?? ''`: an unnamed group is labelled at render time,
      // in the reader's language, and an empty string would erase the fact.
      dimension: row.dimension ?? null,
      dimension_id: row.dimension_id ?? null,
      revenue_cents: row.revenue_cents ?? 0,
      count: row.count ?? 0,
      percentage: row.percent_of_total ?? 0,
    })),
  }
}

async function getTerminalActivity(params: TerminalActivityParams, signal?: AbortSignal): Promise<TerminalActivityResponse> {
  const raw = await getReports().getTerminalActivity(params, { signal })
  const sessions = raw.sessions ?? []
  return {
    sessions: sessions.map((s) => ({
      date: s.date ?? '',
      start_time: s.start_time ?? null,
      end_time: s.end_time ?? null,
      transaction_count: s.transaction_count ?? 0,
      revenue_cents: s.revenue_cents ?? 0,
    })),
    hourly_distribution: (raw.hourly_distribution ?? []).map((b) => ({
      hour: b.hour ?? 0,
      transaction_count: b.transaction_count ?? 0,
    })),
    terminal_summaries: (raw.terminals ?? []).map((t) => ({
      terminal_id: t.id ?? '',
      terminal_name: t.name ?? '',
      transaction_count: t.transaction_count ?? 0,
      // Not computed by the backend's terminal-activity aggregation — always 0.
      revenue_cents: 0,
    })),
    // The backend doesn't echo metadata for this endpoint — derive it from the sessions.
    metadata: {
      date_from: params.date_from,
      date_to: params.date_to,
      total_transactions: sessions.reduce((sum, s) => sum + (s.transaction_count ?? 0), 0),
      total_revenue_cents: sessions.reduce((sum, s) => sum + (s.revenue_cents ?? 0), 0),
    },
  }
}

import { theme } from '../styles/design-system'
import { useFormatters } from '../hooks/useFormatters'
import { useBreakpoint } from '../hooks/useBreakpoint'
import { useLatestRequest } from '../hooks/useLatestRequest'
import {
  tableElementStyles,
  headerRowStyle,
  headerCellBaseStyle,
  tableColors,
  tableSpacing,
} from '../styles/tableTokens'
import { DateField } from '../components/forms/DateField'

/** Fixed width for the toolbar date fields, which have no intrinsic size. */
const DATE_FILTER_WIDTH = 170

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Seed range for the report filters: the last 30 local calendar days.
 *
 * Built with `toIsoDate`, not `toISOString()` — the latter converts to UTC
 * first, so a German admin opening this page before 02:00 local would get
 * `date_to = yesterday` and silently lose today's transactions (#95).
 */
function defaultDateRange(): { date_from: string; date_to: string } {
  const to = new Date()
  const from = new Date()
  from.setDate(from.getDate() - 30)
  return {
    date_from: toIsoDate(from),
    date_to: toIsoDate(to),
  }
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface SummaryCardProps {
  label: string
  value: string
  color: string
  testId: string
}

interface SummaryCardMobileProps extends SummaryCardProps {
  isMobile?: boolean
}

function SummaryCard({ label, value, color, testId, isMobile }: SummaryCardMobileProps) {
  return (
    <div
      data-testid={testId}
      style={{
        background: `linear-gradient(135deg, ${theme.colors.bg.gradientStart} 0%, ${theme.colors.bg.input} 100%)`,
        border: `1px solid ${theme.colors.border.light}`,
        borderRadius: theme.borderRadius.xl,
        padding: isMobile ? theme.spacing.md : theme.spacing.xl,
        textAlign: 'center',
      }}
    >
      <div
        style={{
          color: theme.colors.text.secondary,
          fontSize: isMobile ? theme.typography.fontSize.xs : theme.typography.fontSize.sm,
          marginBottom: theme.spacing.sm,
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: isMobile ? '20px' : '28px',
          fontWeight: 700,
          fontFamily: 'JetBrains Mono, monospace',
          color,
          textShadow: `0 2px 10px ${color}44`,
        }}
      >
        {value}
      </div>
    </div>
  )
}

// ─── LimitSelect (custom dropdown matching design system) ─────────────────────

interface FilterSelectOption {
  value: string
  label: string
}

interface FilterSelectProps {
  value: string
  onChange: (value: string) => void
  options: FilterSelectOption[]
  testId: string
  label: string
  minWidth?: number
}

function FilterSelect({ value, onChange, options, testId, label, minWidth = 80 }: FilterSelectProps) {
  const [isOpen, setIsOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  const selectedLabel = options.find((o) => o.value === value)?.label ?? value

  return (
    <div style={{ position: 'relative' }} ref={ref}>
      <label
        style={{
          fontSize: theme.typography.fontSize.xs,
          color: theme.colors.text.secondary,
          marginBottom: '4px',
          display: 'block',
        }}
      >
        {label}
      </label>
      <button
        data-testid={`${testId}-trigger`}
        onClick={() => setIsOpen(!isOpen)}
        type="button"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 8,
          padding: `${theme.spacing.sm} ${theme.spacing.md}`,
          minWidth,
          background: theme.colors.bg.secondary,
          border: `1px solid ${isOpen ? theme.activeTint.primaryBorder : theme.colors.border.light}`,
          borderRadius: theme.borderRadius.md,
          color: theme.colors.text.primary,
          fontSize: theme.typography.fontSize.sm,
          cursor: 'pointer',
          transition: 'all 0.15s',
          fontFamily: 'inherit',
        }}
      >
        <span>{selectedLabel}</span>
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            color: theme.colors.text.muted,
            transform: isOpen ? 'rotate(180deg)' : '',
            transition: 'transform 0.2s',
            flexShrink: 0,
          }}
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>

      {isOpen && (
        <div
          data-testid={`${testId}-dropdown`}
          style={{
            position: 'absolute',
            top: '100%',
            left: 0,
            marginTop: 4,
            background: theme.colors.bg.card,
            border: `1px solid ${theme.colors.border.light}`,
            borderRadius: theme.borderRadius.md,
            boxShadow: theme.shadows.dropdown,
            zIndex: 1000,
            minWidth: '100%',
          }}
        >
          <div style={{ padding: 4 }}>
            {options.map((opt) => (
              <button
                key={opt.value}
                data-testid={`${testId}-option-${opt.value}`}
                onClick={() => {
                  onChange(opt.value)
                  setIsOpen(false)
                }}
                type="button"
                style={{
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  padding: '8px 12px',
                  background: value === opt.value ? theme.activeTint.primary : 'transparent',
                  border: 'none',
                  borderRadius: 8,
                  color: value === opt.value ? theme.colors.semantic.primary : theme.colors.text.primary,
                  fontSize: theme.typography.fontSize.sm,
                  cursor: 'pointer',
                  textAlign: 'left',
                  transition: 'all 0.15s',
                  fontFamily: 'inherit',
                  whiteSpace: 'nowrap',
                }}
              >
                <span
                  style={{
                    color: value === opt.value ? theme.colors.semantic.primary : theme.colors.text.muted,
                    fontWeight: 500,
                    fontSize: 8,
                  }}
                >
                  ●
                </span>
                <span>{opt.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

// ─── Main Component ───────────────────────────────────────────────────────────

type TabId = 'revenue' | 'consumption' | 'terminal-activity'

export function ReportsPage() {
  const { t } = useTranslation()
  const formatters = useFormatters()
  const breakpoint = useBreakpoint()
  const isMobile = breakpoint === 'smallMobile' || breakpoint === 'mobile'

  // One per tab: each tab owns its own in-flight request, so switching tabs or
  // re-applying a filter can only ever discard the tab's own stale answer.
  const reportRequest = useLatestRequest()
  const terminalRequest = useLatestRequest()

  // Which tabs this office may open (#519 follow-up). Hiding a tab is not
  // enforcement — the server refuses `/reports/terminal-activity` for anyone
  // outside the treasury on its own — but it is what keeps a Getränkewart from
  // being shown a door that answers 403.
  const { roles } = useAuth()
  const visibleTabs = useMemo(() => reportTabsFor(roles) as TabId[], [roles])

  const [activeTab, setActiveTab] = useState<TabId>('revenue')

  // The correction when the roles arrive after first paint, or when a role
  // change takes the open tab away: leaving it selected would render a panel
  // whose request the server refuses.
  useEffect(() => {
    if (visibleTabs.length === 0) return
    if (!visibleTabs.includes(activeTab)) {
      setActiveTab((firstReportTab(roles) as TabId) ?? 'revenue')
    }
  }, [visibleTabs, activeTab, roles])

  // ── Date range shared across most tabs ──
  const defaultRange = defaultDateRange()
  const [dateFrom, setDateFrom] = useState(defaultRange.date_from)
  const [dateTo, setDateTo] = useState(defaultRange.date_to)

  // ── Standard report (tabs 1-3) state ──
  const [groupBy, setGroupBy] = useState<GroupBy>('month')
  const [reportData, setReportData] = useState<ReportResponse | null>(null)
  const [reportLoading, setReportLoading] = useState(false)
  const [reportError, setReportError] = useState<string | null>(null)

  // ── Terminal activity (tab 4) state ──
  const [terminalData, setTerminalData] = useState<TerminalActivityResponse | null>(null)
  const [terminalLoading, setTerminalLoading] = useState(false)
  const [terminalError, setTerminalError] = useState<string | null>(null)

  // ─── Load data ───────────────────────────────────────────────────────────

  // Switching revenue -> consumption fires a second getReport; without the
  // signal a slow revenue response would overwrite the consumption tab.
  const loadReport = useCallback(async () => {
    if (activeTab !== 'revenue' && activeTab !== 'consumption') return
    const signal = reportRequest.next()
    setReportLoading(true)
    setReportError(null)
    try {
      const params: ReportParams = { date_from: dateFrom, date_to: dateTo, group_by: groupBy }
      const data = await getReport(activeTab as ReportType, params, signal)
      if (signal.aborted) return
      setReportData(data)
    } catch (err) {
      if (signal.aborted) return
      setReportError(err instanceof Error ? err.message : t('errors.generic'))
    } finally {
      if (!signal.aborted) setReportLoading(false)
    }
  }, [activeTab, dateFrom, dateTo, groupBy, reportRequest, t])

  const loadTerminalActivity = useCallback(async () => {
    const signal = terminalRequest.next()
    setTerminalLoading(true)
    setTerminalError(null)
    try {
      const params: TerminalActivityParams = { date_from: dateFrom, date_to: dateTo }
      const data = await getTerminalActivity(params, signal)
      if (signal.aborted) return
      setTerminalData(data)
    } catch (err) {
      if (signal.aborted) return
      setTerminalError(err instanceof Error ? err.message : t('errors.generic'))
    } finally {
      if (!signal.aborted) setTerminalLoading(false)
    }
  }, [dateFrom, dateTo, terminalRequest, t])

  // Load data when tab changes. Leaving a tab abandons its request, so a slow
  // answer cannot land on the tab the admin switched to.
  useEffect(() => {
    if (activeTab === 'revenue' || activeTab === 'consumption') {
      loadReport()
      return () => reportRequest.abort()
    }
    if (activeTab === 'terminal-activity' && visibleTabs.includes('terminal-activity')) {
      loadTerminalActivity()
      return () => terminalRequest.abort()
    }
  }, [activeTab]) // eslint-disable-line react-hooks/exhaustive-deps

  // ─── Event handlers ───────────────────────────────────────────────────────

  const handleApplyFilter = () => {
    if (activeTab === 'revenue' || activeTab === 'consumption') {
      loadReport()
    } else if (activeTab === 'terminal-activity') {
      loadTerminalActivity()
    }
  }

  // ─── Tab styles ───────────────────────────────────────────────────────────

  const tabStyle = (id: TabId): React.CSSProperties => ({
    padding: `${theme.spacing.sm} ${isMobile ? theme.spacing.sm : theme.spacing.lg}`,
    border: 'none',
    borderBottom: activeTab === id ? `2px solid ${theme.colors.semantic.primary}` : '2px solid transparent',
    background: 'transparent',
    color: activeTab === id ? theme.colors.semantic.primary : theme.colors.text.secondary,
    fontWeight: activeTab === id ? 600 : 400,
    fontSize: isMobile ? theme.typography.fontSize.xs : theme.typography.fontSize.sm,
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    transition: `all ${theme.transitions.default}`,
  })

  const labelStyle: React.CSSProperties = {
    fontSize: theme.typography.fontSize.xs,
    color: theme.colors.text.secondary,
    marginBottom: '4px',
    display: 'block',
  }

  const filterGroupStyle: React.CSSProperties = {
    display: 'flex',
    flexDirection: isMobile ? 'column' : 'row',
    flexWrap: isMobile ? undefined : 'wrap',
    gap: theme.spacing.md,
    alignItems: isMobile ? 'stretch' : 'flex-end',
    marginBottom: theme.spacing.xl,
    padding: isMobile ? theme.spacing.md : theme.spacing.lg,
    background: theme.colors.bg.card,
    border: `1px solid ${theme.colors.border.light}`,
    borderRadius: theme.borderRadius.lg,
  }

  const applyBtnStyle: React.CSSProperties = {
    padding: `${theme.spacing.sm} ${theme.spacing.lg}`,
    background: theme.colors.semantic.primary,
    border: 'none',
    borderRadius: theme.borderRadius.md,
    color: 'white',
    fontWeight: 600,
    fontSize: theme.typography.fontSize.sm,
    cursor: 'pointer',
    ...(isMobile ? { width: '100%' } : {}),
  }

  const errorStyle: React.CSSProperties = {
    padding: theme.spacing.md,
    background: theme.badges.danger.bg,
    border: `1px solid ${theme.badges.danger.border}`,
    borderRadius: theme.borderRadius.md,
    color: theme.colors.semantic.danger,
    marginBottom: theme.spacing.lg,
  }

  const cardStyle: React.CSSProperties = {
    background: theme.colors.bg.card,
    border: `1px solid ${theme.colors.border.light}`,
    borderRadius: theme.borderRadius.lg,
    padding: isMobile ? theme.spacing.md : theme.spacing.xl,
    marginBottom: theme.spacing.xl,
  }

  // ─── Render: Standard Report Tabs (1-3) ──────────────────────────────────

  const renderStandardReport = () => {
    const locale = formatters.intlLocale
    const isConsumption = activeTab === 'consumption'
    // The grouping the *response* was built for, not the picker's current
    // value: the two differ while a reload is in flight, and a row must never
    // be named as a product because the picker has already moved on.
    const rowLabel = (row: ReportRow) =>
      reportDimensionLabel(row, reportData?.metadata.group_by ?? groupBy, plainT(t))
    const chartData =
      reportData?.rows.map((row) => ({
        label: rowLabel(row),
        revenue: row.revenue_cents / 100,
        count: row.count,
      })) ?? []

    return (
      <>
        {/* Filters */}
        <div style={filterGroupStyle}>
          {/* Date row: side-by-side on mobile, inline on desktop */}
          <div style={isMobile ? { display: 'flex', gap: theme.spacing.sm } : { display: 'contents' }}>
            <div style={isMobile ? { flex: 1, minWidth: 0 } : { width: DATE_FILTER_WIDTH }}>
              <label style={labelStyle}>{t('reports.dateFrom')}</label>
              <DateField
                testId="report-filter-date-from"
                variant="filter"
                clearable
                ariaLabel={t('reports.dateFrom')}
                value={dateFrom}
                onChange={setDateFrom}
              />
            </div>
            <div style={isMobile ? { flex: 1, minWidth: 0 } : { width: DATE_FILTER_WIDTH }}>
              <label style={labelStyle}>{t('reports.dateTo')}</label>
              <DateField
                testId="report-filter-date-to"
                variant="filter"
                clearable
                ariaLabel={t('reports.dateTo')}
                value={dateTo}
                onChange={setDateTo}
              />
            </div>
          </div>
          <FilterSelect
            value={groupBy}
            onChange={(v) => setGroupBy(v as GroupBy)}
            testId="report-filter-group-by"
            label={t('reports.groupBy')}
            minWidth={120}
            options={[
              { value: 'category', label: t('reports.groupByCategory') },
              { value: 'product', label: t('reports.groupByProduct') },
              { value: 'member', label: t('reports.groupByMember') },
              { value: 'day', label: t('reports.groupByDay') },
              { value: 'week', label: t('reports.groupByWeek') },
              { value: 'month', label: t('reports.groupByMonth') },
              { value: 'year', label: t('reports.groupByYear') },
            ]}
          />
          <button
            data-testid="report-apply-filter"
            onClick={handleApplyFilter}
            style={applyBtnStyle}
          >
            {t('reports.applyFilter')}
          </button>
        </div>

        {/* Error */}
        {reportError && <div style={errorStyle}>{reportError}</div>}

        {/* Loading */}
        {reportLoading && (
          <div style={{ textAlign: 'center', color: theme.colors.text.secondary, padding: theme.spacing.xl }}>
            {t('common.loading')}
          </div>
        )}

        {!reportLoading && reportData && (
          <>
            {/* Summary Cards */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: isMobile ? 'repeat(2, 1fr)' : 'repeat(4, 1fr)',
                gap: theme.spacing.lg,
                marginBottom: theme.spacing.xl,
              }}
            >
              <SummaryCard
                testId="report-summary-revenue"
                label={t('reports.summaryRevenue')}
                value={formatters.formatPrice(reportData.metadata.total_revenue_cents)}
                color={theme.colors.semantic.success}
                isMobile={isMobile}
              />
              <SummaryCard
                testId="report-summary-unique-members"
                label={t('reports.summaryUniqueMembers')}
                value={reportData.metadata.unique_member_count.toLocaleString(locale)}
                color={theme.colors.semantic.primary}
                isMobile={isMobile}
              />
              <SummaryCard
                testId="report-summary-count"
                label={t('reports.summaryCount')}
                value={reportData.metadata.total_count.toLocaleString(locale)}
                color={theme.colors.semantic.violet}
                isMobile={isMobile}
              />
              <SummaryCard
                testId="report-summary-avg"
                label={t('reports.summaryAvg')}
                value={formatters.formatPrice(reportData.metadata.avg_transaction_cents)}
                color={theme.colors.semantic.amber}
                isMobile={isMobile}
              />
            </div>

            {/* Chart */}
            <div data-testid="report-chart" style={cardStyle}>
              <h3 style={{ margin: 0, marginBottom: theme.spacing.lg }}>
                {isConsumption ? t('reports.chartTitleConsumption') : t('reports.chartTitle')}
              </h3>
              {chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={isMobile ? 160 : 220}>
                  <BarChart data={chartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={theme.colors.border.light} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: theme.colors.text.muted, fontSize: 10 }}
                      axisLine={{ stroke: theme.colors.border.light }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: theme.colors.text.muted, fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={isConsumption ? (v: number) => String(v) : (v: number) => formatters.formatPrice(v * 100)}
                      width={isConsumption ? 40 : 80}
                    />
                    <Tooltip
                      contentStyle={{
                        background: theme.colors.bg.secondary,
                        border: `1px solid ${theme.colors.border.light}`,
                        borderRadius: theme.borderRadius.md,
                        color: theme.colors.text.primary,
                      }}
                      // Parameters are left to recharts to type: 3.10 widened
                      // them to ValueType/NameType (string | number | array),
                      // and annotating them `number` made the prop reject the
                      // callback outright. The series this chart draws are
                      // numeric, so a non-number is the fallback's business.
                      formatter={(value, name) => {
                        const amount = typeof value === 'number' ? value : undefined
                        if (name === 'revenue' && amount != null)
                          return [formatters.formatPrice(amount * 100), t('reports.summaryRevenue')]
                        if (name === 'count' && amount != null)
                          return [amount, t('reports.summaryCount')]
                        return [value ?? 0, name ?? '']
                      }}
                    />
                    <Bar dataKey={isConsumption ? 'count' : 'revenue'} fill={theme.colors.semantic.primary} radius={[4, 4, 0, 0]} maxBarSize={40} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ textAlign: 'center', color: theme.colors.text.muted, padding: theme.spacing.xl }}>
                  {t('reports.noData')}
                </div>
              )}
            </div>

            {/* Data Table */}
            <div data-testid="report-table" style={cardStyle}>
              <h3 style={{ margin: 0, marginBottom: theme.spacing.lg }}>{t('reports.tableTitle')}</h3>
              {reportData.rows.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={tableElementStyles}>
                    <thead>
                      <tr style={headerRowStyle}>
                        <th style={headerCellBaseStyle}>{t('reports.colDimension')}</th>
                        <th style={{ ...headerCellBaseStyle, textAlign: 'right' }}>{t('reports.colRevenue')}</th>
                        <th style={{ ...headerCellBaseStyle, textAlign: 'right' }}>{t('reports.colCount')}</th>
                        <th style={{ ...headerCellBaseStyle, textAlign: 'right' }}>{t('reports.colPercentage')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {reportData.rows.map((row, index) => (
                        <tr
                          key={`${row.dimension_id ?? row.dimension ?? ''}-${index}`}
                          data-testid={`report-row-${index}`}
                          style={{
                            borderBottom: `1px solid ${tableColors.rowActiveBorder}`,
                            color: tableColors.cellText,
                          }}
                        >
                          <td
                            data-testid={`report-row-${index}-dimension`}
                            style={{ padding: tableSpacing.cellPadding, fontWeight: 500 }}
                          >
                            {rowLabel(row)}
                          </td>
                          <td
                            style={{
                              padding: tableSpacing.cellPadding,
                              textAlign: 'right',
                              fontFamily: 'JetBrains Mono, monospace',
                            }}
                          >
                            {formatters.formatPrice(row.revenue_cents)}
                          </td>
                          <td style={{ padding: tableSpacing.cellPadding, textAlign: 'right' }}>
                            {row.count.toLocaleString(locale)}
                          </td>
                          <td style={{ padding: tableSpacing.cellPadding, textAlign: 'right' }}>
                            {row.percentage.toFixed(1)}%
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ textAlign: 'center', color: theme.colors.text.muted, padding: theme.spacing.lg }}>
                  {t('reports.noData')}
                </div>
              )}
            </div>
          </>
        )}
      </>
    )
  }

  // ─── Render: Terminal Activity (tab 4) ───────────────────────────────────

  const renderTerminalActivity = () => {
    const locale = formatters.intlLocale
    const hourlyChartData =
      terminalData?.hourly_distribution.map((b) => ({
        hour: `${String(b.hour).padStart(2, '0')}:00`,
        count: b.transaction_count,
      })) ?? []

    return (
      <>
        {/* Filters */}
        <div style={filterGroupStyle}>
          {/* Date row: side-by-side on mobile, inline on desktop */}
          <div style={isMobile ? { display: 'flex', gap: theme.spacing.sm } : { display: 'contents' }}>
            <div style={isMobile ? { flex: 1, minWidth: 0 } : { width: DATE_FILTER_WIDTH }}>
              <label style={labelStyle}>{t('reports.dateFrom')}</label>
              <DateField
                testId="report-filter-date-from"
                variant="filter"
                clearable
                ariaLabel={t('reports.dateFrom')}
                value={dateFrom}
                onChange={setDateFrom}
              />
            </div>
            <div style={isMobile ? { flex: 1, minWidth: 0 } : { width: DATE_FILTER_WIDTH }}>
              <label style={labelStyle}>{t('reports.dateTo')}</label>
              <DateField
                testId="report-filter-date-to"
                variant="filter"
                clearable
                ariaLabel={t('reports.dateTo')}
                value={dateTo}
                onChange={setDateTo}
              />
            </div>
          </div>
          <button
            data-testid="report-apply-filter"
            onClick={handleApplyFilter}
            style={applyBtnStyle}
          >
            {t('reports.applyFilter')}
          </button>
        </div>

        {/* Error */}
        {terminalError && <div style={errorStyle}>{terminalError}</div>}

        {/* Loading */}
        {terminalLoading && (
          <div style={{ textAlign: 'center', color: theme.colors.text.secondary, padding: theme.spacing.xl }}>
            {t('common.loading')}
          </div>
        )}

        {!terminalLoading && terminalData && (
          <>
            {/* Sessions Table */}
            <div data-testid="terminal-sessions" style={cardStyle}>
              <h3 style={{ margin: 0, marginBottom: theme.spacing.lg }}>{t('reports.sessionsTitle')}</h3>
              {terminalData.sessions.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={tableElementStyles}>
                    <thead>
                      <tr style={headerRowStyle}>
                        <th style={headerCellBaseStyle}>{t('reports.colDate')}</th>
                        <th style={headerCellBaseStyle}>{t('reports.colStart')}</th>
                        <th style={headerCellBaseStyle}>{t('reports.colEnd')}</th>
                        <th style={{ ...headerCellBaseStyle, textAlign: 'right' }}>{t('reports.colTransactions')}</th>
                        <th style={{ ...headerCellBaseStyle, textAlign: 'right' }}>{t('reports.colRevenue')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {terminalData.sessions.map((session, index) => (
                        <tr
                          key={`session-${index}`}
                          data-testid={`report-row-${index}`}
                          style={{
                            borderBottom: `1px solid ${tableColors.rowActiveBorder}`,
                            color: tableColors.cellText,
                          }}
                        >
                          <td style={{ padding: tableSpacing.cellPadding }}>{session.date}</td>
                          <td style={{ padding: tableSpacing.cellPadding }}>{session.start_time ?? '—'}</td>
                          <td style={{ padding: tableSpacing.cellPadding }}>{session.end_time ?? '—'}</td>
                          <td style={{ padding: tableSpacing.cellPadding, textAlign: 'right' }}>
                            {session.transaction_count.toLocaleString(locale)}
                          </td>
                          <td
                            style={{
                              padding: tableSpacing.cellPadding,
                              textAlign: 'right',
                              fontFamily: 'JetBrains Mono, monospace',
                            }}
                          >
                            {formatters.formatPrice(session.revenue_cents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ textAlign: 'center', color: theme.colors.text.muted, padding: theme.spacing.lg }}>
                  {t('reports.noData')}
                </div>
              )}
            </div>

            {/* Hourly Distribution Chart */}
            <div data-testid="terminal-hourly-chart" style={cardStyle}>
              <h3 style={{ margin: 0, marginBottom: theme.spacing.lg }}>{t('reports.hourlyDistribution')}</h3>
              {hourlyChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height={200}>
                  <BarChart data={hourlyChartData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke={theme.colors.border.light} />
                    <XAxis
                      dataKey="hour"
                      tick={{ fill: theme.colors.text.muted, fontSize: 9 }}
                      axisLine={{ stroke: theme.colors.border.light }}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: theme.colors.text.muted, fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      contentStyle={{
                        background: theme.colors.bg.secondary,
                        border: `1px solid ${theme.colors.border.light}`,
                        borderRadius: theme.borderRadius.md,
                        color: theme.colors.text.primary,
                      }}
                    />
                    <Bar dataKey="count" fill={theme.colors.semantic.violet} radius={[4, 4, 0, 0]} maxBarSize={20} />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div style={{ textAlign: 'center', color: theme.colors.text.muted, padding: theme.spacing.xl }}>
                  {t('reports.noData')}
                </div>
              )}
            </div>

            {/* Terminal Summary */}
            <div data-testid="terminal-list" style={cardStyle}>
              <h3 style={{ margin: 0, marginBottom: theme.spacing.lg }}>{t('reports.terminalSummary')}</h3>
              {terminalData.terminal_summaries.length > 0 ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={tableElementStyles}>
                    <thead>
                      <tr style={headerRowStyle}>
                        <th style={headerCellBaseStyle}>{t('reports.colTerminalName')}</th>
                        <th style={{ ...headerCellBaseStyle, textAlign: 'right' }}>{t('reports.colTransactions')}</th>
                        <th style={{ ...headerCellBaseStyle, textAlign: 'right' }}>{t('reports.colRevenue')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {terminalData.terminal_summaries.map((ts, index) => (
                        <tr
                          key={ts.terminal_id}
                          data-testid={`report-row-${index}`}
                          style={{
                            borderBottom: `1px solid ${tableColors.rowActiveBorder}`,
                            color: tableColors.cellText,
                          }}
                        >
                          <td style={{ padding: tableSpacing.cellPadding, fontWeight: 500 }}>
                            {ts.terminal_name}
                          </td>
                          <td style={{ padding: tableSpacing.cellPadding, textAlign: 'right' }}>
                            {ts.transaction_count.toLocaleString(locale)}
                          </td>
                          <td
                            style={{
                              padding: tableSpacing.cellPadding,
                              textAlign: 'right',
                              fontFamily: 'JetBrains Mono, monospace',
                            }}
                          >
                            {formatters.formatPrice(ts.revenue_cents)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div style={{ textAlign: 'center', color: theme.colors.text.muted, padding: theme.spacing.lg }}>
                  {t('reports.noData')}
                </div>
              )}
            </div>
          </>
        )}
      </>
    )
  }

  // ─── Main render ──────────────────────────────────────────────────────────

  return (
    <div data-testid="reports-page">
      <PageHeader title={t('reports.title')} />

      {/* Tab Bar */}
      <div
        data-testid="report-tabs"
        style={{
          display: 'flex',
          borderBottom: `1px solid ${theme.colors.border.light}`,
          marginBottom: theme.spacing.xl,
          overflowX: 'auto',
          scrollbarWidth: 'none',
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          ...(isMobile ? { WebkitOverflowScrolling: 'touch' as any } : {}),
        }}
      >
        {visibleTabs.includes('revenue') && (
          <button
            data-testid="report-tab-revenue"
            onClick={() => setActiveTab('revenue')}
            style={tabStyle('revenue')}
          >
            {t('reports.tabRevenue')}
          </button>
        )}
        {visibleTabs.includes('consumption') && (
          <button
            data-testid="report-tab-consumption"
            onClick={() => setActiveTab('consumption')}
            style={tabStyle('consumption')}
          >
            {t('reports.tabConsumption')}
          </button>
        )}
        {visibleTabs.includes('terminal-activity') && (
          <button
            data-testid="report-tab-terminal-activity"
            onClick={() => setActiveTab('terminal-activity')}
            style={tabStyle('terminal-activity')}
          >
            {t('reports.tabTerminalActivity')}
          </button>
        )}
      </div>

      {/* Tab Content */}
      {(activeTab === 'revenue' || activeTab === 'consumption') && renderStandardReport()}
      {activeTab === 'terminal-activity' &&
        visibleTabs.includes('terminal-activity') &&
        renderTerminalActivity()}
    </div>
  )
}
