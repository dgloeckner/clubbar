/**
 * Table Design Tokens
 *
 * Extracted from ProductsPage inline styles
 * Single source of truth for all table styling
 * Usage: Import and apply to table components
 */

// Colors
export const tableColors = {
  // Header row
  headerBg: 'rgba(15, 29, 50, 0.6)',
  headerBorder: '1px solid rgba(71, 85, 105, 0.3)',
  headerText: '#cbd5e1',
  headerFontSize: '12px',
  headerFontWeight: '600',
  headerLetterSpacing: '0.05em',

  // Body row - active (is_active = true)
  rowActiveBg: 'rgba(30, 58, 138, 0.2)',
  rowActiveHoverBg: 'rgba(59, 130, 246, 0.15)',
  rowActiveBorder: '1px solid rgba(71, 85, 105, 0.2)',
  rowActiveOpacity: 1,

  // Body row - inactive (is_active = false)
  rowInactiveBg: 'rgba(30, 58, 138, 0.1)',
  rowInactiveBorder: '1px solid rgba(71, 85, 105, 0.2)',
  rowInactiveOpacity: 0.5,

  // Cell text
  cellText: '#e2e8f0',
  cellSecondaryText: '#a1aec6',

  // Borders
  border: '1px solid rgba(71, 85, 105, 0.2)',

  // Badge/chip styling
  badgeBg: 'rgba(71, 85, 105, 0.3)',
  badgeText: '#a1aec6',
  badgeRadius: '16px',
  badgeFontSize: '13px',
  badgeFontWeight: '500',

  // Action button - primary (edit)
  buttonPrimaryBg: 'rgba(59, 130, 246, 0.15)',
  buttonPrimaryBorder: 'rgba(59, 130, 246, 0.3)',
  buttonPrimaryHoverBg: 'rgba(59, 130, 246, 0.25)',
  buttonPrimaryHoverBorder: 'rgba(59, 130, 246, 0.5)',
  buttonPrimaryText: '#3b82f6',

  // Action button - danger (delete)
  buttonDangerBg: 'rgba(239, 68, 68, 0.15)',
  buttonDangerBorder: 'rgba(239, 68, 68, 0.3)',
  buttonDangerHoverBg: 'rgba(239, 68, 68, 0.25)',
  buttonDangerHoverBorder: 'rgba(239, 68, 68, 0.5)',
  buttonDangerText: '#ef4444',

  // Button border styling
  buttonBorderRadius: '8px',
  buttonBorderWidth: '1px',
}

// Spacing
export const tableSpacing = {
  // #1099: a single-line row is 44px. The cell height (44px; collapsed borders
  // add nothing) is set once in the global table rule in main.tsx; this padding
  // leaves room for a 32px row action inside it.
  cellPadding: '5px 12px',
  cellPaddingVertical: '5px',
  cellPaddingHorizontal: '12px',
  rowHeight: '44px',

  actionButtonSize: '32px',
  actionButtonGap: '4px',
  iconGap: '12px',

  badgePaddingVertical: '6px',
  badgePaddingHorizontal: '12px',

  tableWrapperRadius: '16px',
}

// Transitions
export const tableTransitions = {
  standard: '150ms',
  slow: '200ms',
}

// Table wrapper styling
export const tableWrapperStyles = {
  overflowX: 'auto' as const,
  overflowY: 'hidden' as const,
  borderRadius: tableSpacing.tableWrapperRadius,
}

// Table element styling
export const tableElementStyles = {
  width: '100%',
  borderCollapse: 'collapse' as const,
  backgroundColor: 'transparent',
  tableLayout: 'fixed' as const,
}

// Header cell common style object
export const headerCellBaseStyle = {
  padding: '10px 12px',
  // A header aligns the way its column does (#1099). The browser default for
  // <th> is centre, which put plain headers centred over left-aligned data;
  // amount columns set 'right' explicitly.
  textAlign: 'left' as const,
  whiteSpace: 'nowrap' as const,
  verticalAlign: 'middle' as const,
  fontWeight: tableColors.headerFontWeight,
  color: tableColors.headerText,
  fontSize: tableColors.headerFontSize,
  letterSpacing: tableColors.headerLetterSpacing,
  textTransform: 'uppercase' as const,
}

// Header row style object
export const headerRowStyle = {
  backgroundColor: tableColors.headerBg,
  borderBottom: tableColors.headerBorder,
}

// Utility function to get row styling based on active state
export function getRowStyle(isActive: boolean) {
  return {
    borderBottom: isActive ? tableColors.rowActiveBorder : tableColors.rowInactiveBorder,
    backgroundColor: isActive ? tableColors.rowActiveBg : tableColors.rowInactiveBg,
    opacity: isActive ? tableColors.rowActiveOpacity : tableColors.rowInactiveOpacity,
    transition: `background-color ${tableTransitions.standard}`,
  }
}

/**
 * A row action (#1099): a 32px icon button without a frame, the same on every
 * list. The colour says what it does; the hover tint and the focus ring
 * (`.cb-row-action:focus-visible` in main.tsx) say it is a button.
 */
export function getButtonStyle(variant: 'primary' | 'danger' | 'warning' | 'neutral', isHovered: boolean) {
  const color = {
    primary: tableColors.buttonPrimaryText,
    danger: tableColors.buttonDangerText,
    warning: '#f97316',
    neutral: tableColors.cellSecondaryText,
  }[variant]
  const hover = {
    primary: tableColors.buttonPrimaryBg,
    danger: tableColors.buttonDangerBg,
    warning: 'rgba(249, 115, 22, 0.15)',
    neutral: 'rgba(148, 163, 184, 0.12)',
  }[variant]

  return {
    width: tableSpacing.actionButtonSize,
    height: tableSpacing.actionButtonSize,
    padding: '0',
    backgroundColor: isHovered ? hover : 'transparent',
    border: 'none',
    borderRadius: tableColors.buttonBorderRadius,
    color,
    cursor: 'pointer' as const,
    display: 'inline-flex' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    flexShrink: 0,
    transition: `background-color ${tableTransitions.standard}`,
  }
}
