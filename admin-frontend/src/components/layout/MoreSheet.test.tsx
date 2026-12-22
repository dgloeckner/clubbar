// @vitest-environment jsdom

/**
 * The phone's "Mehr" sheet (#1103): the sidebar's groups from the one nav
 * table, Profil and Abmelden at the end, and three ways out — an entry, the
 * scrim, Escape.
 */

import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MoreSheet } from './MoreSheet'
import type { AdminRole } from '../../api/generated/model/adminRole'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

function Harness({ roles, onLogout }: { roles: AdminRole[]; onLogout: () => void }) {
  const [open, setOpen] = useState(false)
  const more = useRef<HTMLButtonElement>(null)
  return (
    <MemoryRouter>
      <button ref={more} data-testid="opener" onClick={() => setOpen(true)}>
        more
      </button>
      <MoreSheet
        open={open}
        onClose={() => setOpen(false)}
        returnFocusRef={more}
        roles={roles}
        pendingRegistrations={3}
        isActive={(path) => path === '/members'}
        onLogout={onLogout}
      />
    </MemoryRouter>
  )
}

function openSheet(roles: AdminRole[] = ['admin']) {
  const onLogout = vi.fn()
  render(<Harness roles={roles} onLogout={onLogout} />)
  fireEvent.click(screen.getByTestId('opener'))
  return { onLogout }
}

/** Every entry and heading of the sheet, in document order. */
function sheetIds(): string[] {
  return Array.from(screen.getByTestId('more-sheet').querySelectorAll('[data-testid]'))
    .map((el) => el.getAttribute('data-testid') ?? '')
    .filter((id) => /^(tab-|more-sheet-)/.test(id) && !/-(count|scrim)$/.test(id))
}

describe('MoreSheet', () => {
  it('renders nothing while closed', () => {
    render(<Harness roles={['admin']} onLogout={vi.fn()} />)

    expect(screen.queryByTestId('more-sheet')).toBeNull()
    expect(screen.queryByTestId('more-sheet-scrim')).toBeNull()
  })

  it('lists every section an admin may open under the sidebar groups, then Profil and Abmelden', () => {
    openSheet(['admin'])

    expect(sheetIds()).toEqual([
      'more-sheet-dashboard',
      'more-sheet-group-master-data',
      'more-sheet-members',
      'more-sheet-registrations',
      'more-sheet-products',
      'more-sheet-group-cash',
      'more-sheet-journal',
      'tab-settlements',
      'tab-reports',
      'more-sheet-group-system',
      'tab-settings',
      'tab-notifications',
      'tab-backups',
      'tab-audit-log',
      'tab-profile',
      'more-sheet-logout',
    ])
    expect(screen.getByTestId('tab-settlements').textContent).toContain('nav.settlements')
    expect(screen.getByTestId('more-sheet-group-cash').textContent).toContain('nav.groups.cash')
  })

  it('lists nothing a Getränkewart may not open, and no heading over nothing', () => {
    openSheet(['getraenkewart'])

    expect(sheetIds()).toEqual([
      'more-sheet-group-master-data',
      'more-sheet-products',
      'more-sheet-group-cash',
      'tab-reports',
      'tab-profile',
      'more-sheet-logout',
    ])
  })

  it('marks the current section', () => {
    openSheet()

    expect(screen.getByTestId('more-sheet-members').getAttribute('aria-current')).toBe('page')
    expect(screen.getByTestId('tab-settings').getAttribute('aria-current')).toBeNull()
  })

  it('shows the registration count on its entry', () => {
    openSheet()

    expect(screen.getByTestId('more-sheet-registrations').textContent).toContain('3')
  })

  it('moves focus into the sheet on open', () => {
    openSheet()

    expect(document.activeElement).toBe(screen.getByTestId('more-sheet-dashboard'))
  })

  it('closes on Escape and returns focus to the opener', () => {
    openSheet()

    fireEvent.keyDown(document, { key: 'Escape' })

    expect(screen.queryByTestId('more-sheet')).toBeNull()
    expect(document.activeElement).toBe(screen.getByTestId('opener'))
  })

  it('closes on a tap outside', () => {
    openSheet()

    fireEvent.click(screen.getByTestId('more-sheet-scrim'))

    expect(screen.queryByTestId('more-sheet')).toBeNull()
  })

  it('closes when an entry is followed', () => {
    openSheet()

    fireEvent.click(screen.getByTestId('tab-settlements'))

    expect(screen.queryByTestId('more-sheet')).toBeNull()
  })

  it('signs out from the last row', () => {
    const { onLogout } = openSheet()

    fireEvent.click(screen.getByTestId('more-sheet-logout'))

    expect(onLogout).toHaveBeenCalledTimes(1)
  })

  it('gives every row a 44px touch target', () => {
    openSheet()

    for (const id of sheetIds().filter((id) => !id.includes('-group-'))) {
      expect(screen.getByTestId(id).style.minHeight, id).toBe('44px')
    }
  })
})
