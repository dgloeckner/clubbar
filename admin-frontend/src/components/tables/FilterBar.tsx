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
 * - `<testId>-<filter id>-from` / `-to`    the Date Fields of a custom range
 * - `<testId>-reset`                       "Zurücksetzen"
 * - `<testId>-count`                       the result count
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { DateField } from '../forms/DateField'
import { useFormatters } from '../../hooks/useFormatters'
import { theme } from '../../styles/design-system'
import { SEARCH_FIELD_PROPS } from '../../utils/searchFieldProps'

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
  /**
   * Makes the filter a date range (decision 15): one of `options` — the one
   * whose value is `customValue` — reveals two Date Fields inside the list
   * instead of closing it. The fixed spans stay ordinary options.
   */
  range?: FilterRange
}

export interface FilterRange {
  /** The option that stands for "Eigener Zeitraum". */
  customValue: string
  /** ISO `YYYY-MM-DD`, or `''`. */
  from: string
  to: string
  onChange: (from: string, to: string) => void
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
        marginBottom: 8,
        // One row at 1280px. Wrapping is only what a narrower window (the
        // burger stage) falls back to instead of clipping a filter.
        flexWrap: 'wrap',
      }}
    >
      {search && (
        // 250px where there is room, down to 160px before anything wraps: the
        // basis is what the row wraps by.
        <div style={{ position: 'relative', flex: '1 1 160px', maxWidth: 250, minWidth: 160 }}>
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
            {...SEARCH_FIELD_PROPS}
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
          }}
        >
          {t('common.resetFilters')}
        </button>
      )}

      {resultCount !== undefined && (
        <span
          data-testid={`${testId}-count`}
          style={{ marginLeft: 'auto', color: theme.colors.text.secondary, fontSize: 13, whiteSpace: 'nowrap' }}
        >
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
 *
 * While set, the pill is highlighted and its chevron gives way to a clear
 * button inside the same pill — "clearable in place" — so a set filter costs
 * no extra width and nothing floats over its neighbour.
 */
export function FilterSelect({ filter, testId }: { filter: FilterDef; testId: string }) {
  const { t } = useTranslation()
  const { formatDate } = useFormatters()
  const [open, setOpen] = useState(false)
  const [cursor, setCursor] = useState(0)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const wrapRef = useRef<HTMLDivElement>(null)
  const listId = useId()
  const { range } = filter
  const current = filter.options.find((option) => option.value === filter.value)
  const isSet = filter.value !== filter.defaultValue
  const isCustom = range !== undefined && filter.value === range.customValue

  // A custom range reads as its dates once it has any; until then as the
  // option's own label ("Eigener Zeitraum").
  const valueLabel =
    isCustom && (range.from || range.to)
      ? `${range.from ? formatDate(range.from) : '…'} – ${range.to ? formatDate(range.to) : '…'}`
      : (current?.label ?? filter.value)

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

  // A long list (audit actions) scrolls; keep the keyboard cursor in sight.
  useEffect(() => {
    if (open) document.getElementById(`${listId}-${cursor}`)?.scrollIntoView?.({ block: 'nearest' })
  }, [open, cursor, listId])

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
    if (!option) return
    if (option.value !== filter.value) filter.onChange(option.value)
    // "Eigener Zeitraum" is not an answer yet — the dates are. The list stays
    // open and shows the two fields.
    if (range && option.value === range.customValue) return
    close()
  }

  return (
    <div
      ref={wrapRef}
      style={{
        position: 'relative',
        display: 'inline-flex',
        alignItems: 'center',
        height: 34,
        boxSizing: 'border-box',
        borderRadius: 8,
        border: `1px solid ${isSet ? theme.activeTint.primaryBorder : theme.colors.border.light}`,
        background: isSet ? theme.activeTint.primary : 'transparent',
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        data-testid={testId}
        data-value={filter.value}
        data-set={isSet ? 'true' : 'false'}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        aria-label={`${filter.label}: ${valueLabel}`}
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
          height: '100%',
          padding: isSet ? '0 4px 0 10px' : '0 10px',
          border: 'none',
          borderRadius: 8,
          background: 'transparent',
          color: isSet ? theme.colors.semantic.primary : theme.colors.text.secondary,
          fontSize: 13,
          fontFamily: 'inherit',
          whiteSpace: 'nowrap',
          cursor: 'pointer',
        }}
      >
        <span>{filter.label}</span>
        <b
          style={{
            fontWeight: 500,
            color: theme.colors.text.primary,
            // A long value (an admin's address, a category name) is cut, not
            // allowed to push the row into a second line.
            maxWidth: VALUE_MAX_WIDTH,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {valueLabel}
        </b>
        {!isSet && (
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="6 9 12 15 18 9" />
          </svg>
        )}
      </button>
      {isSet && (
        <button
          type="button"
          data-testid={`${testId}-clear`}
          aria-label={t('common.clearFilterNamed', { name: filter.label })}
          title={t('common.clearFilterNamed', { name: filter.label })}
          onClick={() => {
            setOpen(false)
            filter.onChange(filter.defaultValue)
          }}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: 24,
            height: 24,
            marginRight: 4,
            padding: 0,
            border: 'none',
            borderRadius: 6,
            background: 'transparent',
            color: theme.colors.semantic.primary,
            cursor: 'pointer',
          }}
        >
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
            <line x1="6" y1="6" x2="18" y2="18" />
            <line x1="18" y1="6" x2="6" y2="18" />
          </svg>
        </button>
      )}
      {open && (
        <div
          onKeyDown={(e) => {
            // The Date Field closes its own calendar on Escape in the capture
            // phase and stops the key there, so one Escape reaching this is
            // meant for the list.
            if (e.key === 'Escape') {
              e.preventDefault()
              close()
            }
          }}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: -1,
            zIndex: 20,
            minWidth: 'calc(100% + 2px)',
            padding: 4,
            boxSizing: 'border-box',
            background: theme.colors.bg.card,
            border: `1px solid ${theme.colors.border.light}`,
            borderRadius: 8,
            boxShadow: theme.shadows.dropdown,
          }}
        >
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
              } else if (e.key === 'Home') {
                e.preventDefault()
                setCursor(0)
              } else if (e.key === 'End') {
                e.preventDefault()
                setCursor(filter.options.length - 1)
              } else if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                pick(cursor)
              } else if (e.key === 'Tab' && !isCustom) {
                // With the date fields showing, Tab walks into them instead.
                e.preventDefault()
                close()
              }
            }}
            style={{ margin: 0, padding: 0, listStyle: 'none', outline: 'none', maxHeight: 320, overflowY: 'auto' }}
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
          {isCustom && (
            <div
              data-testid={`${testId}-range`}
              style={{
                display: 'flex',
                gap: 8,
                marginTop: 4,
                padding: '8px 6px 6px',
                borderTop: `1px solid ${theme.colors.border.light}`,
              }}
            >
              {(['from', 'to'] as const).map((edge) => (
                <label key={edge} style={{ display: 'block', width: RANGE_FIELD_WIDTH, fontSize: 12, color: theme.colors.text.secondary }}>
                  <span style={{ display: 'block', marginBottom: 4 }}>{t(edge === 'from' ? 'common.dateFrom' : 'common.dateTo')}</span>
                  <DateField
                    testId={`${testId}-${edge}`}
                    variant="filter"
                    clearable
                    ariaLabel={`${filter.label}: ${t(edge === 'from' ? 'common.dateFrom' : 'common.dateTo')}`}
                    value={range[edge]}
                    onChange={(iso) => (edge === 'from' ? range.onChange(iso, range.to) : range.onChange(range.from, iso))}
                  />
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

/** Widest a select button's value may get: fits a full date range. */
const VALUE_MAX_WIDTH = 170

/** The Date Field has no intrinsic width (date-field.md, "A toolbar needs a width"). */
const RANGE_FIELD_WIDTH = 160
