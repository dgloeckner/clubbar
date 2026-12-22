/**
 * MemberDataQualityPanel — the roster's answer to "which members are missing
 * something, and does it matter?" (#629).
 *
 * The Members page already had four filter pill groups that could *find* these
 * members. What it never had was the story: a pill labelled "Ohne Karte" does
 * not say how many there are, and it certainly does not say that those members
 * cannot buy a drink. The filters are the tool; this is the reason to pick it
 * up. Each row therefore states three things — the gap, how many, and what it
 * costs — and its button applies the filter that lists exactly those members.
 *
 * Counts cover **active** members only, which is why every button also pins
 * the status filter to `active`: a number and a list that disagree would teach
 * an admin to distrust both.
 *
 * Since #1101 it is **one line**: how many members lack something, then one
 * quick filter per gap ("22 ohne Karte"). The consequence of each gap moved to
 * the quick filter's tooltip. When nothing is missing the line is absent — the
 * "Fehlt" column is empty for everyone, which says the same thing.
 */

import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import { MEMBER_GAPS, type MemberGap, type MemberGapFilters } from '../../utils/memberCompleteness'
import type { MemberDataCompleteness } from '../../api/generated/model'

export interface MemberDataQualityPanelProps {
  /** Null while loading, or after a failed load — the panel renders nothing. */
  completeness: MemberDataCompleteness | null
  onShowGap: (filters: MemberGapFilters) => void
  /** Applies `data_status=incomplete`: every member with any gap at all. */
  onShowAllIncomplete: () => void
  /** Which quick filter the list is currently set to, if any (shown pressed). */
  activeGap?: MemberGap | 'all' | null
  isMobile: boolean
}

export function MemberDataQualityPanel({
  completeness,
  onShowGap,
  onShowAllIncomplete,
  activeGap = null,
  isMobile,
}: MemberDataQualityPanelProps) {
  const { t } = useTranslation()

  // Nothing to say yet, or nothing to say at all.
  if (!completeness) return null
  const incomplete = completeness.incomplete ?? 0
  const total = completeness.total ?? 0
  if (incomplete === 0) return null

  const rows = MEMBER_GAPS.map((definition) => ({
    ...definition,
    count: completeness[definition.countKey] ?? 0,
  })).filter((row) => row.count > 0)

  return (
    <div
      data-testid="members-data-quality"
      data-state="incomplete"
      style={{
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        gap: isMobile ? '6px 8px' : '6px 10px',
        minHeight: 36,
        padding: '5px 12px',
        marginBottom: theme.spacing.sm,
        borderRadius: theme.borderRadius.md,
        background: theme.badges.warning.bg,
        border: `1px solid ${theme.badges.warning.border}`,
        color: theme.badges.warning.text,
        fontSize: '13px',
      }}
    >
      <span aria-hidden="true">⚠</span>
      <span data-testid="members-data-quality-headline" title={t('members.completeness.headline', { count: incomplete, total })}>
        {/* A phone has room for "Es fehlt:" and the chips on one line (#1103);
            the full sentence is the title. */}
        {isMobile ? t('members.completeness.lineHeadlineShort') : t('members.completeness.lineHeadline', { count: incomplete })}
      </span>
      {rows.map((row) => {
        const pressed = activeGap === row.gap
        return (
          <button
            key={row.gap}
            type="button"
            data-testid={`members-data-quality-show-${row.gap}`}
            aria-pressed={pressed}
            title={t(row.consequenceKey)}
            onClick={() => onShowGap(row.filters)}
            style={chipStyle(pressed)}
          >
            <b data-testid={`members-data-quality-count-${row.gap}`} style={{ fontFamily: theme.typography.fontFamily.mono }}>
              {row.count}
            </b>
            {t(isMobile ? row.labelKey : QUICK_FILTER_LABEL[row.gap])}
          </button>
        )
      })}
      <button
        type="button"
        data-testid="members-data-quality-show-all"
        aria-pressed={activeGap === 'all'}
        onClick={onShowAllIncomplete}
        style={{ ...chipStyle(activeGap === 'all'), borderStyle: 'dashed' }}
      >
        {isMobile ? t('common.all') : t('members.completeness.showAll')}
      </button>
    </div>
  )
}

/** "ohne Karte" — the gap as a filter, not as a column label. */
const QUICK_FILTER_LABEL: Record<MemberGap, string> = {
  card_uid: 'members.completeness.quickCardUid',
  sepa: 'members.completeness.quickSepa',
  email: 'members.completeness.quickEmail',
  date_of_birth: 'members.completeness.quickDateOfBirth',
}

function chipStyle(pressed: boolean) {
  return {
    display: 'inline-flex',
    alignItems: 'center',
    gap: 6,
    height: 24,
    padding: '0 10px',
    borderRadius: theme.borderRadius.full,
    border: `1px solid ${theme.badges.warning.border}`,
    background: pressed ? 'rgba(249, 115, 22, 0.25)' : 'transparent',
    color: theme.colors.semantic.warningLight,
    font: 'inherit',
    fontSize: '12.5px',
    fontWeight: 500,
    cursor: 'pointer',
    whiteSpace: 'nowrap' as const,
  }
}
