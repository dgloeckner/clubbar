/**
 * Pagination Toolbar Component
 * Combines pagination controls and page size selector.
 *
 * Since #1100 the bar is pinned to the bottom edge of the list area from 769px
 * up (`position: sticky` inside the scrolling page): range and page size on the
 * left, page numbers with one arrow each on the right. There are no first/last
 * double arrows — page 1 and the last page are always among the numbers. On a
 * phone it stays at the end of the list, unpinned: "Seite 1 von 3", two arrows
 * and the page size.
 *
 * Props:
 * - currentPage: Current page number (1-indexed)
 * - totalPages: Total number of pages
 * - totalItems: Total number of items across all pages
 * - pageSize: Items per page
 * - pageSizeOptions: Array of page size options
 * - onPageChange: Callback when page changes
 * - onPageSizeChange: Callback when page size changes
 * - variant: 'default' | 'compact' | 'minimal'
 * - showPageSize: Show page size selector
 * - showInfo: Show item count info
 * - testId: Base test ID for elements
 */

import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import { tableColors } from '../../styles/tableTokens'
import { PAGE_SIZE_OPTIONS, pageSizeChoices } from '../../utils/pagination'
import { useShellMode } from '../layout/shellMode'

interface PaginationToolbarProps {
  currentPage: number
  totalPages: number
  totalItems: number
  pageSize: number
  pageSizeOptions?: number[]
  onPageChange: (page: number) => void
  onPageSizeChange: (size: number) => void
  variant?: 'default' | 'compact' | 'minimal'
  showPageSize?: boolean
  showInfo?: boolean
  testId?: string
}

// Simple icon components as inline SVGs
function ChevronLeftIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 18 9 12 15 6" />
    </svg>
  )
}

function ChevronRightIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 18 15 12 9 6" />
    </svg>
  )
}

export function PaginationToolbar({
  currentPage,
  totalPages,
  totalItems,
  pageSize,
  pageSizeOptions = [...PAGE_SIZE_OPTIONS],
  onPageChange,
  onPageSizeChange,
  variant = 'default',
  showPageSize = true,
  showInfo = true,
  testId = 'pagination',
}: PaginationToolbarProps) {
  const { t } = useTranslation()
  const phone = useShellMode() === 'phone'
  // A phone gets the short form whatever the page asked for.
  const layout = phone ? 'minimal' : variant
  const startItem = (currentPage - 1) * pageSize + 1
  const endItem = Math.min(currentPage * pageSize, totalItems)

  const getPageNumbers = () => {
    const pages: (number | string)[] = []
    const maxVisible = layout === 'compact' ? 3 : 5
    let start = Math.max(1, currentPage - Math.floor(maxVisible / 2))
    const end = Math.min(totalPages, start + maxVisible - 1)
    if (end - start + 1 < maxVisible) start = Math.max(1, end - maxVisible + 1)

    if (start > 1) {
      pages.push(1)
      if (start > 2) pages.push('...')
    }
    for (let i = start; i <= end; i++) pages.push(i)
    if (end < totalPages) {
      if (end < totalPages - 1) pages.push('...')
      pages.push(totalPages)
    }
    return pages
  }

  const btnBase = {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 32,
    height: 32,
    padding: '0 10px',
    border: `1px solid ${theme.colors.border.input}`,
    borderRadius: 8,
    fontSize: 14,
    cursor: 'pointer',
    transition: 'all 0.15s',
    backgroundColor: 'transparent',
    color: tableColors.cellText,
  }

  const PageButton = ({ page, active }: { page: number; active: boolean }) => (
    <button
      data-testid={`${testId}-page-${page}`}
      onClick={() => onPageChange(page)}
      style={{
        ...btnBase,
        background: active ? theme.colors.semantic.primary : 'transparent',
        borderColor: active ? theme.colors.semantic.primary : theme.colors.border.input,
        color: active ? 'white' : tableColors.cellText,
        fontWeight: active ? 600 : 400,
      }}
    >
      {page}
    </button>
  )

  const NavButton = ({
    onClick,
    disabled,
    children,
    title,
    testIdSuffix,
  }: {
    onClick: () => void
    disabled: boolean
    children: React.ReactNode
    title: string
    testIdSuffix: string
  }) => (
    <button
      data-testid={`${testId}-${testIdSuffix}`}
      onClick={onClick}
      disabled={disabled}
      title={title}
      aria-label={title}
      style={{
        ...btnBase,
        minWidth: 32,
        padding: 0,
        color: disabled ? theme.colors.text.muted : tableColors.cellText,
        opacity: disabled ? 0.5 : 1,
        cursor: disabled ? 'not-allowed' : 'pointer',
      }}
    >
      {children}
    </button>
  )

  return (
    <div
      data-testid={`${testId}-toolbar`}
      data-pinned={phone ? undefined : 'true'}
      style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 16,
        ...(phone
          ? { padding: '16px 0' }
          : {
              // Pinned to the bottom of the scrolling page (#1100): the bar is
              // where the eye ends a screenful, not 1500px further down.
              position: 'sticky' as const,
              bottom: 0,
              zIndex: 3,
              minHeight: 48,
              padding: '8px 0',
              marginTop: 8,
              background: theme.colors.bg.primary,
              borderTop: `1px solid ${theme.colors.border.light}`,
            }),
      }}
    >
      {/* Left: Info & Page size */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
        {showInfo && !phone && (
          <span data-testid={`${testId}-info`} style={{ color: tableColors.headerText, fontSize: 14 }}>
            {t('common.showing')} <strong style={{ color: tableColors.cellText }}>{startItem}-{endItem}</strong> {t('common.of')}{' '}
            <strong style={{ color: tableColors.cellText }}>{totalItems}</strong>
          </span>
        )}
        {showPageSize && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ color: theme.colors.text.secondary, fontSize: 13 }}>{t('common.perPage')}:</span>
            <select
              data-testid={`${testId}-page-size-select`}
              value={pageSize}
              onChange={(e) => onPageSizeChange(Number(e.target.value))}
              style={{
                background: theme.colors.bg.input,
                border: `1px solid ${theme.colors.border.input}`,
                borderRadius: 6,
                color: tableColors.cellText,
                fontSize: 13,
                padding: '6px 28px 6px 10px',
                cursor: 'pointer',
                outline: 'none',
                appearance: 'none',
                WebkitAppearance: 'none',
                backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%2394a3b8' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E")`,
                backgroundRepeat: 'no-repeat',
                backgroundPosition: 'right 8px center',
                backgroundSize: '12px',
              }}
            >
              {pageSizeChoices(pageSizeOptions, pageSize).map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Right: Navigation. Wraps on its own — first/prev/five page
          numbers/next/last can add up to more than a narrow phone's width
          even after the outer row has already dropped this cluster to its
          own line. */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
        <NavButton
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          title={t('pagination.previousPage')}
          testIdSuffix="prev"
        >
          <ChevronLeftIcon />
        </NavButton>

        {layout !== 'minimal' &&
          getPageNumbers().map((page, idx) =>
            page === '...' ? (
              <span
                key={`dots-${idx}`}
                data-testid={`${testId}-ellipsis-${idx}`}
                style={{ padding: '0 8px', color: theme.colors.text.muted }}
              >
                …
              </span>
            ) : (
              <PageButton key={page} page={page as number} active={currentPage === page} />
            )
          )}

        {layout === 'minimal' && (
          <span data-testid={`${testId}-page-info`} style={{ padding: '0 12px', color: tableColors.cellText, fontSize: 14 }}>
            {t('common.page')} <strong>{currentPage}</strong> {t('common.of')} <strong>{totalPages}</strong>
          </span>
        )}

        <NavButton
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage >= totalPages}
          title={t('pagination.nextPage')}
          testIdSuffix="next"
        >
          <ChevronRightIcon />
        </NavButton>
      </div>
    </div>
  )
}
