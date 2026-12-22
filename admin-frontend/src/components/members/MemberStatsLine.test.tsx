// @vitest-environment jsdom

import { render, screen, cleanup } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemberStatsLine } from './MemberStatsLine'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

describe('MemberStatsLine', () => {
  it('is one line of three figures on a desktop', () => {
    render(<MemberStatsLine active="64" openItems="1.106,20 €" lastSettlement="22.12.2026" />)

    expect(screen.getByTestId('stat-card-aktive-mitglieder-value').textContent).toBe('64')
    expect(screen.getByTestId('stat-card-offene-posten-value').textContent).toBe('1.106,20 €')
    expect(screen.getByTestId('stat-card-letztes-abrechnungsdatum-value').textContent).toBe('22.12.2026')
  })

  // #1103, decision 19: two tiles side by side, and no last settlement — the
  // one figure of the three nobody acts on from a phone.
  it('is two tiles on a phone, without the last settlement', () => {
    render(<MemberStatsLine layout="tiles" active="64" openItems="1.106,20 €" lastSettlement="22.12.2026" />)

    const grid = screen.getByTestId('members-stats-grid')
    expect(grid.style.display).toBe('grid')
    expect(grid.children).toHaveLength(2)
    expect(screen.getByTestId('stat-card-aktive-mitglieder').textContent).toContain('members.statsLine.activeMembers')
    expect(screen.getByTestId('stat-card-aktive-mitglieder-value').textContent).toBe('64')
    expect(screen.getByTestId('stat-card-offene-posten-value').textContent).toBe('1.106,20 €')
    expect(screen.queryByTestId('stat-card-letztes-abrechnungsdatum')).toBeNull()
  })
})
