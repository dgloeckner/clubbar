// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FilterBar } from './FilterBar'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'de' } }),
}))

afterEach(cleanup)

function Harness({ onReset = vi.fn() }: { onReset?: () => void }) {
  const [status, setStatus] = useState('all')
  return (
    <FilterBar
      testId="m-filter"
      filters={[
        {
          id: 'status',
          label: 'Status',
          value: status,
          defaultValue: 'all',
          options: [
            { value: 'all', label: 'Alle' },
            { value: 'active', label: 'Aktiv' },
            { value: 'inactive', label: 'Inaktiv' },
          ],
          onChange: setStatus,
        },
      ]}
      resultCount="64 Mitglieder"
      isFiltered={status !== 'all'}
      onReset={() => {
        setStatus('all')
        onReset()
      }}
    />
  )
}

describe('FilterBar (#1102)', () => {
  it('keeps password managers off the search box', () => {
    render(
      <FilterBar
        testId="m-filter"
        search={{ value: '', onChange: vi.fn(), placeholder: 'Mitglied suchen', testId: 'm-search' }}
        filters={[]}
      />
    )
    const input = screen.getByTestId('m-search')
    expect(input.getAttribute('autocomplete')).toBe('off')
    expect(input.getAttribute('data-lpignore')).toBe('true')
    expect(input.getAttribute('data-1p-ignore')).toBe('true')
  })

  it('shows each filter with its current value in its accessible name', () => {
    render(<Harness />)
    const button = screen.getByTestId('m-filter-status')
    expect(button.getAttribute('aria-label')).toBe('Status: Alle')
    expect(button.getAttribute('aria-haspopup')).toBe('listbox')
    expect(screen.getByTestId('m-filter-count').textContent).toBe('64 Mitglieder')
    expect(screen.queryByTestId('m-filter-reset')).toBeNull()
    expect(screen.queryByTestId('m-filter-status-clear')).toBeNull()
  })

  it('picks an option by click and shows the filter as set, clearable in place', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('m-filter-status'))
    fireEvent.click(screen.getByTestId('m-filter-status-option-active'))

    expect(screen.getByTestId('m-filter-status').getAttribute('aria-label')).toBe('Status: Aktiv')
    expect(screen.getByTestId('m-filter-reset')).toBeTruthy()
    fireEvent.click(screen.getByTestId('m-filter-status-clear'))
    expect(screen.getByTestId('m-filter-status').getAttribute('aria-label')).toBe('Status: Alle')
  })

  it('is keyboard-operable: arrow opens, arrows move, Enter picks, focus returns', () => {
    render(<Harness />)
    const button = screen.getByTestId('m-filter-status')
    button.focus()
    fireEvent.keyDown(button, { key: 'ArrowDown' })
    const list = screen.getByRole('listbox')
    expect(document.activeElement).toBe(list)
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    fireEvent.keyDown(list, { key: 'Enter' })

    expect(screen.queryByRole('listbox')).toBeNull()
    expect(button.getAttribute('aria-label')).toBe('Status: Inaktiv')
    expect(document.activeElement).toBe(button)
  })

  it('closes on Escape without changing the value', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('m-filter-status'))
    fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Escape' })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByTestId('m-filter-status').getAttribute('aria-label')).toBe('Status: Alle')
  })

  it('swaps the chevron for the clear button inside the pill while set', () => {
    render(<Harness />)
    const button = screen.getByTestId('m-filter-status')
    expect(button.getAttribute('data-set')).toBe('false')
    expect(button.querySelector('svg')).toBeTruthy()

    fireEvent.click(button)
    fireEvent.click(screen.getByTestId('m-filter-status-option-inactive'))

    expect(button.getAttribute('data-set')).toBe('true')
    expect(button.querySelector('svg')).toBeNull()
    // In the same pill, not floating beside it.
    expect(screen.getByTestId('m-filter-status-clear').parentElement).toBe(button.parentElement)
  })

  it('"Zurücksetzen" clears everything and disappears', () => {
    const onReset = vi.fn()
    render(<Harness onReset={onReset} />)
    fireEvent.click(screen.getByTestId('m-filter-status'))
    fireEvent.click(screen.getByTestId('m-filter-status-option-active'))
    fireEvent.click(screen.getByTestId('m-filter-reset'))

    expect(onReset).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('m-filter-reset')).toBeNull()
    expect(screen.getByTestId('m-filter-status').getAttribute('data-value')).toBe('all')
  })
})

function RangeHarness() {
  const [period, setPeriod] = useState('3m')
  const [dates, setDates] = useState({ from: '2026-09-23', to: '2026-12-22' })
  return (
    <FilterBar
      testId="j-filter"
      filters={[
        {
          id: 'period',
          label: 'Zeitraum',
          value: period,
          defaultValue: '3m',
          options: [
            { value: '3m', label: '3 Monate' },
            { value: 'all', label: 'Alle' },
            { value: 'custom', label: 'Eigener Zeitraum' },
          ],
          onChange: setPeriod,
          range: { customValue: 'custom', from: dates.from, to: dates.to, onChange: (from, to) => setDates({ from, to }) },
        },
      ]}
    />
  )
}

describe('FilterBar date range (#1102, decision 15)', () => {
  it('a fixed span closes the list and shows no date fields', () => {
    render(<RangeHarness />)
    fireEvent.click(screen.getByTestId('j-filter-period'))
    expect(screen.queryByTestId('j-filter-period-range')).toBeNull()
    fireEvent.click(screen.getByTestId('j-filter-period-option-all'))

    expect(screen.queryByRole('listbox')).toBeNull()
    expect(screen.getByTestId('j-filter-period').getAttribute('aria-label')).toBe('Zeitraum: Alle')
  })

  it('"Eigener Zeitraum" keeps the list open, shows two Date Fields and names the dates', () => {
    render(<RangeHarness />)
    fireEvent.click(screen.getByTestId('j-filter-period'))
    fireEvent.click(screen.getByTestId('j-filter-period-option-custom'))

    expect(screen.getByRole('listbox')).toBeTruthy()
    expect((screen.getByTestId('j-filter-period-from-value') as HTMLInputElement).value).toBe('2026-09-23')
    expect((screen.getByTestId('j-filter-period-to-value') as HTMLInputElement).value).toBe('2026-12-22')
    expect(screen.getByTestId('j-filter-period').getAttribute('aria-label')).toBe('Zeitraum: 23.09.2026 – 22.12.2026')

    fireEvent.change(screen.getByTestId('j-filter-period-from'), { target: { value: '01.12.2026' } })
    expect(screen.getByTestId('j-filter-period').getAttribute('aria-label')).toBe('Zeitraum: 01.12.2026 – 22.12.2026')

    // Cleared in place: back to the default span, the fields gone.
    fireEvent.click(screen.getByTestId('j-filter-period-clear'))
    expect(screen.getByTestId('j-filter-period').getAttribute('data-value')).toBe('3m')
    expect(screen.queryByTestId('j-filter-period-range')).toBeNull()
  })
})
