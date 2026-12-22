// @vitest-environment jsdom

/**
 * The phone's member card (#1103): both actions visible as 44px icon buttons
 * inside the card, the switch with a 44px target, no button row beneath.
 */

import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemberCard } from './MemberCard'
import type { MemberListItem } from '../../api/generated/model'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, options?: Record<string, unknown>) => (options?.name ? `${key}:${options.name}` : key),
  }),
}))

afterEach(cleanup)

const member = {
  id: 'm1',
  first_name: 'Pia',
  last_name: 'Schneider',
  is_active: true,
  balance_cents: -700,
  created_at: '2026-12-22T10:00:00Z',
  card_uid: null,
  email: 'pia@example.org',
} as unknown as MemberListItem

function renderCard(overrides: Partial<MemberListItem> = {}) {
  const handlers = { onToggleStatus: vi.fn(), onEdit: vi.fn(), onAnonymize: vi.fn() }
  render(
    <MemberCard
      member={{ ...member, ...overrides }}
      balanceText="-7,00 €"
      balanceColor="green"
      memberSince="22.12.2026"
      {...handlers}
    />
  )
  return handlers
}

describe('MemberCard', () => {
  it('shows name, balance and member-since', () => {
    renderCard()

    const card = screen.getByTestId('member-card-m1')
    expect(card.textContent).toContain('Pia Schneider')
    expect(screen.getByTestId('member-card-balance-m1').textContent).toBe('-7,00 €')
    expect(card.textContent).toContain('members.memberSince 22.12.2026')
  })

  it('keeps both actions visible as named 44px icon buttons', () => {
    const handlers = renderCard()

    const edit = screen.getByTestId('member-edit-m1')
    const anonymize = screen.getByTestId('member-anonymize-m1')
    for (const button of [edit, anonymize]) {
      expect(button.style.width).toBe('44px')
      expect(button.style.height).toBe('44px')
      // Icon only: the name is the accessible name, not text in the card.
      expect(button.textContent).toBe('')
    }
    expect(edit.getAttribute('aria-label')).toBe('members.editMemberNamed:Pia Schneider')
    expect(anonymize.getAttribute('aria-label')).toBe('members.anonymizeMemberNamed:Pia Schneider')

    fireEvent.click(edit)
    fireEvent.click(anonymize)
    expect(handlers.onEdit).toHaveBeenCalledTimes(1)
    expect(handlers.onAnonymize).toHaveBeenCalledTimes(1)
  })

  it('gives the status switch a 44px target', () => {
    const handlers = renderCard()

    const toggle = screen.getByTestId('members-status-toggle-m1')
    expect(toggle.style.height).toBe('44px')
    expect(toggle.style.width).toBe('44px')
    expect(toggle.getAttribute('aria-checked')).toBe('true')

    fireEvent.click(toggle)
    expect(handlers.onToggleStatus).toHaveBeenCalledTimes(1)
  })

  it('names what the member is missing', () => {
    renderCard()

    expect(screen.getByTestId('members-table-cell-data-gap-card_uid-m1')).toBeTruthy()
  })
})
