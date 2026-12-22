// @vitest-environment jsdom

/**
 * The sidebar (#1097): grouped entries from the one nav table, every label
 * shown, a heading only over something permitted, and the admin's name and a
 * sign-out button at the foot.
 */

import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Sidebar } from './Sidebar'
import type { AdminRole } from '../../api/generated/model/adminRole'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, options?: { version?: string }) => (options?.version ? `${key} ${options.version}` : key) }),
}))

afterEach(cleanup)

function renderSidebar(roles: AdminRole[], onLogout = vi.fn(), onNavigate?: () => void, version = '1.2.3') {
  render(
    <MemoryRouter>
      <Sidebar
        roles={roles}
        displayName="Admin User"
        instanceName="Club Bar"
        version={version}
        pendingRegistrations={3}
        isActive={(path) => path === '/members'}
        onLogout={onLogout}
        onNavigate={onNavigate}
        width={212}
      />
    </MemoryRouter>
  )
  return { onLogout }
}

describe('Sidebar', () => {
  it('lists every permitted section with its label, grouped', () => {
    renderSidebar(['admin'])

    const ids = Array.from(
      screen.getByTestId('desktop-nav').querySelectorAll('[data-testid^="nav-"]')
    ).map((el) => el.getAttribute('data-testid'))
    expect(ids).toEqual([
      'nav-dashboard',
      'nav-members',
      'nav-registrations',
      'nav-products',
      'nav-journal',
      'nav-settlements',
      'nav-reports',
      'nav-settings',
      'nav-notifications',
      'nav-backups',
      'nav-audit-log',
    ])
    expect(screen.getByTestId('nav-audit-log').textContent).toContain('nav.auditLog')
    expect(screen.getByTestId('sidebar-group-master-data').textContent).toContain('nav.groups.masterData')
    expect(screen.getByTestId('sidebar-group-cash')).toBeTruthy()
    expect(screen.getByTestId('sidebar-group-system')).toBeTruthy()
  })

  it('leaves out a heading with nothing permitted under it', () => {
    renderSidebar(['getraenkewart'])

    expect(screen.queryByTestId('sidebar-group-system')).toBeNull()
    expect(screen.queryByTestId('sidebar-group-cash')).toBeNull()
    expect(screen.queryByTestId('nav-dashboard')).toBeNull()
    expect(screen.getByTestId('nav-products')).toBeTruthy()
  })

  it('marks the open section as the current page', () => {
    renderSidebar(['admin'])

    expect(screen.getByTestId('nav-members').getAttribute('aria-current')).toBe('page')
    expect(screen.getByTestId('nav-products').getAttribute('aria-current')).toBeNull()
  })

  it('links the name to the profile and signs out in one click', () => {
    const { onLogout } = renderSidebar(['admin'])

    expect(screen.getByTestId('header-user-badge').getAttribute('href')).toBe('/profile')
    expect(screen.getByTestId('header-user-badge').textContent).toContain('Admin User')
    const logout = screen.getByTestId('header-logout-button')
    expect(logout.getAttribute('aria-label')).toBe('nav.logout')
    fireEvent.click(logout)
    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('shows the short commit of an integration build and keeps the full one', () => {
    renderSidebar(['admin'], vi.fn(), undefined, 'dev-8bb3ea98af6c499d9321c2dbb7b3f2aa00112233')

    const version = screen.getByTestId('app-version')
    expect(version.getAttribute('title')).toBe('dev-8bb3ea98af6c499d9321c2dbb7b3f2aa00112233')
    expect(version.textContent).toBe('nav.version dev-8bb3ea9')
  })

  it('tells the caller when an entry is followed', () => {
    const onNavigate = vi.fn()
    renderSidebar(['admin'], vi.fn(), onNavigate)

    fireEvent.click(screen.getByTestId('nav-products'))
    expect(onNavigate).toHaveBeenCalledTimes(1)
  })
})
