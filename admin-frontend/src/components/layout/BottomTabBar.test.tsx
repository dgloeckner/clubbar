// @vitest-environment jsdom

/**
 * The phone's tab bar (#1103): the primary tabs keep their ids, and "Mehr" is
 * always there — sign-out lives behind it, so a session with nothing else
 * behind it still needs the button.
 */

import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { BottomTabBar } from './BottomTabBar'
import type { AdminRole } from '../../api/generated/model/adminRole'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

let roles: AdminRole[] = ['admin']
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ roles }),
}))

afterEach(() => {
  cleanup()
  roles = ['admin']
})

function renderBar(onLogout = vi.fn()) {
  render(
    <MemoryRouter initialEntries={['/settlements']}>
      <BottomTabBar pendingRegistrations={2} onLogout={onLogout} />
    </MemoryRouter>
  )
  return { onLogout }
}

describe('BottomTabBar', () => {
  it('keeps the five primary tabs and Mehr', () => {
    renderBar()

    const ids = Array.from(screen.getByTestId('bottom-tab-bar').querySelectorAll('[data-testid^="tab-"]')).map((el) =>
      el.getAttribute('data-testid')
    )
    expect(ids).toEqual(['tab-dashboard', 'tab-members', 'tab-registrations', 'tab-products', 'tab-journal', 'tab-more'])
  })

  it('opens the sheet from Mehr and closes it again', () => {
    renderBar()
    const more = screen.getByTestId('tab-more')
    expect(more.getAttribute('aria-expanded')).toBe('false')

    fireEvent.click(more)
    expect(screen.getByTestId('more-sheet')).toBeTruthy()
    expect(more.getAttribute('aria-expanded')).toBe('true')

    fireEvent.click(more)
    expect(screen.queryByTestId('more-sheet')).toBeNull()
  })

  it('closes the sheet when a tab is tapped', () => {
    renderBar()
    fireEvent.click(screen.getByTestId('tab-more'))

    fireEvent.click(screen.getByTestId('tab-members'))

    expect(screen.queryByTestId('more-sheet')).toBeNull()
  })

  it('shows Mehr to a session with one section, because sign-out is behind it', () => {
    roles = ['getraenkewart']
    const { onLogout } = renderBar()

    fireEvent.click(screen.getByTestId('tab-more'))
    fireEvent.click(screen.getByTestId('more-sheet-logout'))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })
})
