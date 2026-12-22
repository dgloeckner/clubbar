/**
 * The roster's three figures as one line beside the tabs (#1101).
 *
 * The same figures the stat cards showed — active members, open items, last
 * settlement — at a fraction of the height; the large cards stay a dashboard
 * element. The test ids are the cards' old ones, so page objects and specs that
 * read the figures keep working.
 *
 * On a phone (`layout="tiles"`, #1103) it is two tiles side by side — active
 * members and open items. The last settlement is not shown there: it is the one
 * figure of the three nobody acts on from a phone, and a third tile would be a
 * second row above the list.
 */

import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'

export interface MemberStatsLineProps {
  active: string
  openItems: string
  lastSettlement: string
  /** `line` beside the tabs (default); `tiles` on a phone. */
  layout?: 'line' | 'tiles'
}

export function MemberStatsLine({ active, openItems, lastSettlement, layout = 'line' }: MemberStatsLineProps) {
  const { t } = useTranslation()

  if (layout === 'tiles') {
    const tiles: Array<[testId: string, labelKey: string, value: string]> = [
      ['stat-card-aktive-mitglieder', 'members.statsLine.activeMembers', active],
      ['stat-card-offene-posten', 'members.statsLine.openItems', openItems],
    ]
    return (
      <div
        data-testid="members-stats-grid"
        style={{ display: 'grid', gridTemplateColumns: '1fr 1.3fr', gap: '8px', marginBottom: '8px' }}
      >
        {tiles.map(([testId, labelKey, value]) => (
          <div
            key={testId}
            data-testid={testId}
            style={{
              minWidth: 0,
              padding: '7px 12px',
              borderRadius: '10px',
              background: theme.mobileCard.bg,
              border: `1px solid ${theme.mobileCard.border}`,
            }}
          >
            <div
              style={{
                fontSize: '12px',
                color: theme.colors.text.secondary,
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {t(labelKey)}
            </div>
            <div
              data-testid={`${testId}-value`}
              style={{
                fontFamily: theme.typography.fontFamily.mono,
                fontSize: '17px',
                fontWeight: 700,
                fontVariantNumeric: 'tabular-nums',
                color: theme.colors.text.primary,
                whiteSpace: 'nowrap',
              }}
            >
              {value}
            </div>
          </div>
        ))}
      </div>
    )
  }

  const items: Array<[testId: string, labelKey: string, value: string]> = [
    ['stat-card-aktive-mitglieder', 'members.statsLine.active', active],
    ['stat-card-offene-posten', 'members.statsLine.openItems', openItems],
    ['stat-card-letztes-abrechnungsdatum', 'members.statsLine.lastSettlement', lastSettlement],
  ]

  return (
    <div
      data-testid="members-stats-grid"
      style={{ display: 'flex', flexWrap: 'wrap', gap: '4px 18px', fontSize: '13px', color: theme.colors.text.secondary }}
    >
      {items.map(([testId, labelKey, value]) => (
        <span key={testId} data-testid={testId} style={{ whiteSpace: 'nowrap' }}>
          {t(labelKey)}
          <b
            data-testid={`${testId}-value`}
            style={{
              marginLeft: 6,
              color: theme.colors.text.primary,
              fontFamily: theme.typography.fontFamily.mono,
              fontWeight: 600,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {value}
          </b>
        </span>
      ))}
    </div>
  )
}
