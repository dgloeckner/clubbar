/**
 * One filter bar for every desktop list page (#1102).
 *
 * Search on the left; each filter a select button that shows its current
 * value, is highlighted while set and can be cleared in place; the result count
 * on the right; "Zurücksetzen" only while something is set. One row at 1280px.
 *
 * The state is the page's `useListQuery` filters — the bar owns none of it, so
 * the phone's `MobileFilterRow`, the quick filters and the bar always agree.
 *
 * Test ids, given the bar's `testId` (e.g. `members-filter`):
 * - `<testId>-<filter id>`                 the select button (aria-haspopup="listbox")
 * - `<testId>-<filter id>-option-<value>`  an option in its list
 * - `<testId>-<filter id>-clear`           the in-place clear (only while set)
 * - `<testId>-reset`                       "Zurücksetzen"
 * - `<testId>-count`                       the result count
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'

export interface FilterOption<V extends string = string> {
  value: V
  label: string
}

export interface FilterDef<V extends string = string> {
  id: string
  label: string
  value: V
  /** The "nothing set" value; the button is highlighted when value differs. */
  defaultValue: V
  options: FilterOption<V>[]
  onChange: (value: V) => void
}

export interface FilterBarProps {
  testId: string
  search?: {
    value: string
    onChange: (value: string) => void
    placeholder: string
    testId: string
  }
  filters: FilterDef[]
  /** Already-formatted, e.g. "64 Mitglieder". */
  resultCount?: ReactNode
  /** Clears search and filters. Shown only while `isFiltered`. */
  onReset?: () => void
  isFiltered?: boolean
  /** Extra controls placed after the filters (e.g. a date range). */
  children?: ReactNode
}

export function FilterBar({ testId, search, filters, resultCount, onReset, isFiltered, children }: FilterBarProps) {
  const { t } = useTranslation()

  return (
    <div
      data-testid={testId}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        minHeight: 40,
        marginBottom: theme.spacing.md,
        flexWrap: 'wrap',
      }}
    >
      {search && (
        <div style={{ position: 'relative', flex: '0 1 250px', minWidth: 160 }}>
          <svg
            aria-hidden="true"
            width="14"
            height="14"
            viewBox="0 0 16 16"
            fill="none"
            style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', opacity: 0.45 }}
          >
            <circle cx="7" cy="7" r="5.5" stroke="currentColor" strokeWidth="1.5" />
            <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
          <input
            type="search"
            value={search.value}
            onChange={(e) => search.onChange(e.target.value)}
            placeholder={search.placeholder}
            aria-label={search.placeholder}
            data-testid={search.testId}
            style={{
              width: '100%',
              height: 34,
              padding: '0 10px 0 30px',
              borderRadius: 8,
              border: `1px solid ${theme.colors.border.light}`,
              background: theme.colors.bg.input,
              color: theme.colors.text.primary,
              fontSize: 13,
              outline: 'none',
            }}
          />
        </div>
      )}

      {filters.map((filter) => (
        <FilterSelect key={filter.id} filter={filter} testId={`${testId}-${filter.id}`} />
      ))}

      {children}

      {isFiltered && onReset && (
        <button
          type="button"
          data-testid={`${testId}-reset`}
          onClick={onReset}
          style={{
            height: 34,
            padding: '0 8px',
            border: 'none',
            background: 'transparent',
            color: theme.colors.text.secondary,
            fontSize: 13,
            cursor: 'pointer',
            textDecoration: 'underline',
            textUnderlineOffset: 2,
          }}
        >
          {t('common.resetFilters')}
        </button>
      )}

      <span style={{ flex: 1 }} />
      {resultCount !== undefined && (
        <span data-testid={`${testId}-count`} style={{ color: theme.colors.text.secondary, fontSize: 13, whiteSpace: 'nowrap' }}>
          {resultCount}
        </span>
      )}
    </div>
  )
}

/**
 * A select button: "Status Alle ▾". Opens a listbox; arrow keys move, Enter or
 * Space picks, Escape closes and returns focus. Its accessible name carries
 * the current value, so a screen reader announces "Status: Aktiv".
 */
export function FilterSelect({ filter, testId }: { filter: FilterDef; testId: string }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const current = filter.options.find((option) => option.value === filter.value)
  const isSet = filter.value !== filter.defaultValue

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDown)
    return () => document.removeEventListener('mousedown', onDown)
  }, [open])

  useEffect(() => {
    if (open) listRef.current?.focus()
  }, [open])

  const openList = () => {
    setCursor(Math.max(0, filter.options.findIndex((option) => option.value === filter.value)))
    setOpen(true)
  }
  const close = () => {
    setOpen(false)
    buttonRef.current?.focus()
  }
  const pick = (index: number) => {
    const option = filter.options[index]
    if (option) filter.onChange(option.value)
    close()
  }

  return (
    <div ref={wrapRef} style={{ position: 'relative', display: 'inline-flex' }}>
      <button
        ref={buttonRef}
        type="button"
        data-testid={testId}
        data-value={filter.value}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${filter.label}: ${current?.label ?? filter.value}`}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            openList()
          }
        }}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          height: 34,
          padding: isSet ? '0 6px 0 10px' : '0 10px',
          borderRadius: 8,
          border: `1px solid ${isSet ? theme.activeTint.primaryBorder : theme.colors.border.light}`,
          background: isSet ? theme.activeTint.primary : 'transparent',
          color: isSet ? theme.colors.text.primary : theme.colors.text.secondary,
          fontSize: 13,
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        <span>{filter.label}</span>
        <b style={{ fontWeight: 600, color: isSet ? theme.colors.semantic.primary : theme.colors.text.primary }}>
          {current?.label ?? filter.value}
        </b>
        <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      {isSet && (
        <button
          type="button"
          data-testid={`${testId}-clear`}
          aria-label={t('common.clearFilterNamed', { name: filter.label })}
          title={t('common.clearFilterNamed', { name: filter.label })}
          onClick={() => filter.onChange(filter.defaultValue)}
          style={{
            position: 'absolute',
            right: -8,
            top: -8,
            width: 18,
            height: 18,
            borderRadius: '50%',
            border: `1px solid ${theme.colors.border.light}`,
            background: theme.colors.bg.secondary,
            color: theme.colors.text.secondary,
            fontSize: 11,
            lineHeight: '16px',
            padding: 0,
            cursor: 'pointer',
          }}
        >
          ×
        </button>
      )}
      {open && (
        <ul
          ref={listRef}
          id={listId}
          role="listbox"
          tabIndex={-1}
          aria-label={filter.label}
          aria-activedescendant={`${listId}-${cursor}`}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault()
              setCursor((c) => Math.min(filter.options.length - 1, c + 1))
            } else if (e.key === 'ArrowUp') {
              e.preventDefault()
              setCursor((c) => Math.max(0, c - 1))
            } else if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              pick(cursor)
            } else if (e.key === 'Escape' || e.key === 'Tab') {
              e.preventDefault()
              close()
            }
          }}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            zIndex: 20,
            minWidth: '100%',
            margin: 0,
            padding: 4,
            listStyle: 'none',
            background: theme.colors.bg.card,
            border: `1px solid ${theme.colors.border.light}`,
            borderRadius: 8,
            boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
            outline: 'none',
          }}
        >
          {filter.options.map((option, index) => {
            const selected = option.value === filter.value
            return (
              <li
                key={option.value}
                id={`${listId}-${index}`}
                role="option"
                aria-selected={selected}
                data-testid={`${testId}-option-${option.value}`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => pick(index)}
                onMouseEnter={() => setCursor(index)}
                style={{
                  padding: '7px 10px',
                  borderRadius: 6,
                  fontSize: 13,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  color: selected ? theme.colors.semantic.primary : theme.colors.text.primary,
                  fontWeight: selected ? 600 : 400,
                  background: index === cursor ? theme.activeTint.neutralHover : 'transparent',
                }}
              >
                {option.label}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
