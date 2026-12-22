// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemberDataQualityPanel } from './MemberDataQualityPanel'
import type { MemberDataCompleteness } from '../../api/generated/model'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string, o?: { count?: number }) => (o?.count !== undefined ? `${key}:${o.count}` : key) }),
}))

afterEach(cleanup)

const SOME = {
  total: 64, incomplete: 28, without_card_uid: 22, without_mandate: 10, without_email: 0, without_date_of_birth: 0,
} as unknown as MemberDataCompleteness

describe('MemberDataQualityPanel (#1101)', () => {
  it('is absent when no active member lacks anything', () => {
    render(
      <MemberDataQualityPanel
        completeness={{ ...SOME, incomplete: 0 } as MemberDataCompleteness}
        onShowGap={vi.fn()}
        onShowAllIncomplete={vi.fn()}
        isMobile={false}
      />
    )
    expect(screen.queryByTestId('members-data-quality')).toBeNull()
  })

  it('is one line with a quick filter per gap that applies the gap filters', () => {
    const onShowGap = vi.fn()
    render(
      <MemberDataQualityPanel completeness={SOME} onShowGap={onShowGap} onShowAllIncomplete={vi.fn()} activeGap="sepa" isMobile={false} />
    )

    expect(screen.getByTestId('members-data-quality-headline').textContent).toBe('members.completeness.lineHeadline:28')
    expect(screen.getByTestId('members-data-quality-count-card_uid').textContent).toBe('22')
    expect(screen.queryByTestId('members-data-quality-show-email')).toBeNull()
    expect(screen.getByTestId('members-data-quality-show-sepa').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByTestId('members-data-quality-show-card_uid').getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(screen.getByTestId('members-data-quality-show-card_uid'))
    expect(onShowGap).toHaveBeenCalledWith({ cardUid: 'without' })
  })
})
