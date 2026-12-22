// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { FilterBar } from './FilterBar'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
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
})
