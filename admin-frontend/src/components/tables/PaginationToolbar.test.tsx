// @vitest-environment jsdom

/**
 * The page-size control states the size in effect (#1096).
 *
 * The journal ran at 20 rows while its control read "10": the page's default
 * was not among the sizes the control offered, and a `<select>` asked to show
 * a value it has no option for shows its first one. Whatever a page passes,
 * the size the list is using has to be what the control displays.
 */

import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { PaginationToolbar } from './PaginationToolbar'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

function renderToolbar(pageSize: number, pageSizeOptions?: number[]) {
  render(
    <PaginationToolbar
      currentPage={1}
      totalPages={12}
      totalItems={230}
      pageSize={pageSize}
      pageSizeOptions={pageSizeOptions}
      onPageChange={vi.fn()}
      onPageSizeChange={vi.fn()}
      testId="journal"
    />,
  )
  return screen.getByTestId('journal-page-size-select') as HTMLSelectElement
}

describe('PaginationToolbar page size', () => {
  it('displays a size its default choices do not contain', () => {
    const select = renderToolbar(20)

    expect(select.value).toBe('20')
    expect(select.selectedOptions[0].textContent).toBe('20')
  })

  it('displays a size the page left out of its own choices', () => {
    const select = renderToolbar(20, [10, 25, 50, 100])

    expect(select.value).toBe('20')
  })

  it('keeps the choices as offered when the size is one of them', () => {
    const select = renderToolbar(25)

    expect(Array.from(select.options).map((option) => option.value)).toEqual(['10', '25', '50', '100'])
    expect(select.value).toBe('25')
  })
})

describe('PaginationToolbar layout (#1100)', () => {
  function renderAt(width: number, currentPage = 1) {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: width })
    render(
      <PaginationToolbar
        currentPage={currentPage}
        totalPages={12}
        totalItems={230}
        pageSize={25}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        testId="journal"
      />,
    )
  }

  it('has no first/last double arrows; the first and last page are numbers', () => {
    renderAt(1280, 6)

    expect(screen.queryByTestId('journal-first')).toBeNull()
    expect(screen.queryByTestId('journal-last')).toBeNull()
    expect(screen.getByTestId('journal-page-1')).toBeTruthy()
    expect(screen.getByTestId('journal-page-12')).toBeTruthy()
    expect(screen.getByTestId('journal-prev').getAttribute('aria-label')).toBe('pagination.previousPage')
  })

  it('is pinned to the bottom from 769px up', () => {
    renderAt(1024)
    const bar = screen.getByTestId('journal-toolbar')

    expect(bar.style.position).toBe('sticky')
    expect(bar.style.bottom).toBe('0px')
    expect(screen.getByTestId('journal-info')).toBeTruthy()
  })

  it('stays unpinned at the end of the list on a phone, as "page x of y"', () => {
    renderAt(390, 2)
    const bar = screen.getByTestId('journal-toolbar')

    expect(bar.style.position).toBe('')
    expect(screen.getByTestId('journal-page-info').textContent).toContain('2')
    expect(screen.queryByTestId('journal-page-1')).toBeNull()
    expect(screen.getByTestId('journal-page-size-select')).toBeTruthy()
  })
})
