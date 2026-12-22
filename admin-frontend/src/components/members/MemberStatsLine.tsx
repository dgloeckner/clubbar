/**
 * The roster's three figures as one line beside the tabs (#1101).
 *
 * The same figures the stat cards showed — active members, open items, last
 * settlement — at a fraction of the height; the large cards stay a dashboard
 * element. The test ids are the cards' old ones, so page objects and specs that
 * read the figures keep working.
 */

import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'

export interface MemberStatsLineProps {
  active: string
  openItems: string
  lastSettlement: string
}

export function MemberStatsLine({ active, openItems, lastSettlement }: MemberStatsLineProps) {
  const { t } = useTranslation()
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
