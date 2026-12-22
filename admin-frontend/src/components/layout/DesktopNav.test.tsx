// @vitest-environment jsdom

/**
 * A navigation link states its own name when it shows no text (#1096).
 *
 * At tablet widths the header renders each entry as an icon alone. Those links
 * carried a `title` and nothing else. A `title` is a tooltip: assistive
 * technology falls back to it only as a last resort, it never appears on
 * touch, and nothing about it says "this is what the link is called". An
 * `aria-label` does.
 */

import { render, screen, cleanup } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'

import { DesktopNav, type DesktopNavItem } from './DesktopNav'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

const items: DesktopNavItem[] = [
  { label: 'Mitglieder', path: '/members', icon: <svg aria-hidden="true" />, testId: 'nav-members' },
  { label: 'Audit-Log', path: '/audit-log', icon: <svg aria-hidden="true" />, testId: 'nav-audit-log' },
]

function renderNav(iconOnly: boolean) {
  render(
    <MemoryRouter initialEntries={['/members']}>
      <DesktopNav items={items} iconOnly={iconOnly} isActive={(path) => path === '/members'} />
    </MemoryRouter>,
  )
}

describe('DesktopNav link names', () => {
  it('names every icon-only link after its section', () => {
    renderNav(true)

    expect(screen.getByTestId('nav-members').getAttribute('aria-label')).toBe('Mitglieder')
    expect(screen.getByTestId('nav-audit-log').getAttribute('aria-label')).toBe('Audit-Log')
    expect(screen.getByRole('link', { name: 'Mitglieder' })).toBe(screen.getByTestId('nav-members'))
  })

  it('leaves a labelled link to be named by its own text', () => {
    renderNav(false)

    expect(screen.getByTestId('nav-members').hasAttribute('aria-label')).toBe(false)
    expect(screen.getByRole('link', { name: 'Mitglieder' })).toBe(screen.getByTestId('nav-members'))
  })
})
