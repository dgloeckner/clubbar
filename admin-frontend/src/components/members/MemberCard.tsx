/**
 * One member on a phone (#1103, decision 19).
 *
 * A single row: the status switch, then name / member-since / what is missing,
 * then the two actions. Both actions stay visible — there is no overflow menu
 * on any list (#1099) — as icon buttons with a 44px touch target inside the
 * card; the full-width button row that used to sit beneath every card cost the
 * list a third of each card's height. The switch gets the same 44px target.
 *
 * The card UID is not printed: a member without one wears the "Karte" chip, and
 * the UID itself is in the form behind the edit button.
 */

import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import { Toggle } from '../common/Toggle'
import { EditIcon } from '../icons'
import { MemberGapChips } from './MemberGapChips'
import { memberGaps } from '../../utils/memberCompleteness'
import type { MemberListItem } from '../../api/generated/model'

export interface MemberCardProps {
  member: MemberListItem
  /** The Deckel, already formatted for the reader. */
  balanceText: string
  balanceColor: string
  /** The join date, already formatted. */
  memberSince: string
  onToggleStatus: () => void
  onEdit: () => void
  onAnonymize: () => void
}

const actionStyle = (background: string, color: string): React.CSSProperties => ({
  width: '44px',
  height: '44px',
  flexShrink: 0,
  display: 'grid',
  placeItems: 'center',
  padding: 0,
  border: 'none',
  borderRadius: '10px',
  background,
  color,
  cursor: 'pointer',
})

export function MemberCard({
  member,
  balanceText,
  balanceColor,
  memberSince,
  onToggleStatus,
  onEdit,
  onAnonymize,
}: MemberCardProps) {
  const { t } = useTranslation()
  const name = `${member.first_name ?? ''} ${member.last_name ?? ''}`.trim()

  return (
    <div
      data-testid={`member-card-${member.id}`}
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '8px 8px 8px 6px',
        background: theme.mobileCard.bg,
        border: `1px solid ${theme.mobileCard.border}`,
        borderRadius: '10px',
      }}
    >
      <Toggle
        isEnabled={member.is_active ?? false}
        onChange={onToggleStatus}
        size="small"
        touchTarget
        testId={`members-status-toggle-${member.id}`}
      />

      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ display: 'flex', alignItems: 'baseline', gap: '8px' }}>
          {/* minWidth: 0 lets a long, unbreakable name shrink and ellipsize
              instead of pushing the balance off the card — flex items default
              to min-width: auto. */}
          <span
            style={{
              flex: 1,
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontWeight: 600,
              fontSize: '14px',
              color: theme.colors.text.primary,
            }}
          >
            {name}
          </span>
          {/* The Deckel rides on the name row: on a phone it is the one figure
              worth reading without opening anything. */}
          <span
            data-testid={`member-card-balance-${member.id}`}
            style={{
              flexShrink: 0,
              whiteSpace: 'nowrap',
              fontFamily: theme.typography.fontFamily.mono,
              fontSize: '13px',
              fontWeight: 700,
              fontVariantNumeric: 'tabular-nums',
              color: balanceColor,
            }}
          >
            {balanceText}
          </span>
        </div>
        <div style={{ marginTop: '2px', fontSize: '12px', color: theme.colors.text.muted }}>
          {t('members.memberSince')} {memberSince}
        </div>
        {/* What this member is missing (#629) — the same four gaps the desktop
            column and the panel above use. Nothing at all when complete. */}
        {memberGaps(member).length > 0 && (
          <div style={{ marginTop: '6px' }}>
            <MemberGapChips member={member} wrap />
          </div>
        )}
      </div>

      <button
        type="button"
        data-testid={`member-edit-${member.id}`}
        onClick={onEdit}
        aria-label={t('members.editMemberNamed', { name })}
        style={actionStyle(theme.badges.info.bg, theme.colors.semantic.primary)}
      >
        <EditIcon size={18} />
      </button>
      <button
        type="button"
        data-testid={`member-anonymize-${member.id}`}
        onClick={onAnonymize}
        aria-label={t('members.anonymizeMemberNamed', { name })}
        style={actionStyle(theme.badges.warning.bg, theme.colors.semantic.warning)}
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
          <line x1="9" y1="9" x2="15" y2="15" />
          <line x1="15" y1="9" x2="9" y2="15" />
        </svg>
      </button>
    </div>
  )
}
