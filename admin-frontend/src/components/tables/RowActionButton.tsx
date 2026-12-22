/**
 * One row action (#1099): a 32px frameless icon button with a tooltip and an
 * accessible name. Every list uses this, so actions look and behave the same
 * everywhere; there is no overflow menu — actions stay visible.
 */

import { useState, type ReactNode } from 'react'
import { getButtonStyle } from '../../styles/tableTokens'

export interface RowActionButtonProps {
  /** Accessible name; also the tooltip unless `title` is given. */
  label: string
  title?: string
  icon: ReactNode
  onClick: () => void
  tone?: 'primary' | 'danger' | 'warning' | 'neutral'
  testId?: string
  disabled?: boolean
}

export function RowActionButton({ label, title, icon, onClick, tone = 'primary', testId, disabled }: RowActionButtonProps) {
  const [hovered, setHovered] = useState(false)
  return (
    <button
      type="button"
      className="cb-row-action"
      data-testid={testId}
      aria-label={label}
      title={title ?? label}
      onClick={onClick}
      disabled={disabled}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      style={{ ...getButtonStyle(tone, hovered && !disabled), opacity: disabled ? 0.4 : 1, cursor: disabled ? 'not-allowed' : 'pointer' }}
    >
      {icon}
    </button>
  )
}

/** The cell's content wrapper: actions in a row, right-aligned, 4px apart. */
export function RowActions({ children }: { children: ReactNode }) {
  return <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', justifyContent: 'flex-end' }}>{children}</div>
}
