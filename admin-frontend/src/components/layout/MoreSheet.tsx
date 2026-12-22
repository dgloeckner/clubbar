/**
 * The phone's "Mehr" sheet (#1103, decision 18).
 *
 * The whole navigation, grouped the way the sidebar groups it — the blocks are
 * `sidebarBlocks(roles)`, so the phone cannot disagree with the sidebar about
 * which sections exist, which a session may open, or which heading stands over
 * them. Below a rule come the two things the phone header gave up: the profile
 * and sign-out.
 *
 * It rises above the tab bar, which stays visible and usable. It closes when an
 * entry is followed, on a tap on the dimmed page and on Escape; focus moves
 * into it on open and back to "Mehr" on close. Closed, it is not rendered.
 *
 * Test ids: a section the tab bar has no tab for keeps the `tab-<id>` it had in
 * the old popup. A section that also has a tab is `more-sheet-<id>` here, so
 * `tab-<id>` still names one element.
 */

import type { RefObject } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import type { AdminRole } from '../../api/generated/model/adminRole'
import { permitsPath } from '../../utils/adminRoles'
import { PROFILE_SECTION, sidebarBlocks, type NavSection } from './navSections'
import { useTrappedFocus } from './useTrappedFocus'
import { LogoutIcon } from '../icons'

/** The tab bar's height; the sheet and its scrim end where the bar begins. */
export const TAB_BAR_HEIGHT = 56

export interface MoreSheetProps {
  open: boolean
  onClose: () => void
  /** "Mehr", which gets focus back when the sheet closes. */
  returnFocusRef: RefObject<HTMLElement | null>
  roles: AdminRole[] | undefined
  pendingRegistrations: number
  isActive: (path: string) => boolean
  onLogout: () => void
}

const rowStyle = (active: boolean): React.CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: '12px',
  minHeight: '44px',
  width: '100%',
  boxSizing: 'border-box',
  padding: '0 12px',
  border: 'none',
  borderRadius: theme.borderRadius.md,
  background: active ? theme.activeTint.primaryStrong : 'transparent',
  color: active ? theme.colors.semantic.primary : theme.colors.text.primary,
  fontFamily: 'inherit',
  fontSize: '15px',
  fontWeight: 500,
  textAlign: 'left',
  textDecoration: 'none',
  cursor: 'pointer',
})

export function MoreSheet({
  open,
  onClose,
  returnFocusRef,
  roles,
  pendingRegistrations,
  isActive,
  onLogout,
}: MoreSheetProps) {
  const { t } = useTranslation()
  const panelRef = useTrappedFocus(open, onClose, returnFocusRef)

  if (!open) return null

  const bottom = `calc(${TAB_BAR_HEIGHT}px + env(safe-area-inset-bottom))`

  const entry = (section: NavSection) => {
    const active = isActive(section.path)
    const Icon = section.icon
    const count = section.badge === 'pendingRegistrations' ? pendingRegistrations : 0
    return (
      <Link
        key={section.path}
        to={section.path}
        data-testid={section.mobile === 'primary' ? `more-sheet-${section.id}` : `tab-${section.id}`}
        aria-current={active ? 'page' : undefined}
        onClick={onClose}
        style={rowStyle(active)}
      >
        <Icon size={20} />
        <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {t(section.labelKey)}
        </span>
        {count > 0 && (
          <span
            data-testid={`more-sheet-${section.id}-count`}
            style={{
              minWidth: 22,
              height: 22,
              boxSizing: 'border-box',
              padding: '0 6px',
              borderRadius: 11,
              background: theme.badges.danger.text,
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 700,
              lineHeight: '22px',
              textAlign: 'center',
            }}
          >
            {count > 99 ? '99+' : count}
          </span>
        )}
      </Link>
    )
  }

  return (
    <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom, zIndex: 999 }}>
      <div
        data-testid="more-sheet-scrim"
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: theme.overlay.scrim }}
      />
      <div
        ref={panelRef}
        data-testid="more-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.mainNavigation')}
        tabIndex={-1}
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          maxHeight: 'calc(100% - 50px)',
          overflowY: 'auto',
          boxSizing: 'border-box',
          padding: '8px 10px 10px',
          background: theme.colors.bg.secondary,
          borderTop: `1px solid ${theme.colors.border.light}`,
          borderRadius: '16px 16px 0 0',
          boxShadow: theme.shadows.sheet,
          outline: 'none',
        }}
      >
        <div
          aria-hidden="true"
          style={{
            width: 36,
            height: 4,
            margin: '0 auto 6px',
            borderRadius: 2,
            background: theme.colors.border.light,
          }}
        />
        <nav aria-label={t('nav.mainNavigation')}>
          {sidebarBlocks(roles).map((block) => (
            <div key={block.group?.key ?? 'head'}>
              {block.group && (
                <div
                  data-testid={`more-sheet-group-${block.group.id}`}
                  style={{
                    padding: '10px 12px 4px',
                    fontSize: '11px',
                    fontWeight: 600,
                    letterSpacing: '0.09em',
                    textTransform: 'uppercase',
                    color: theme.colors.text.muted,
                  }}
                >
                  {t(block.group.labelKey)}
                </div>
              )}
              {block.sections.map(entry)}
            </div>
          ))}
        </nav>
        <div style={{ margin: '8px 4px', borderTop: `1px solid ${theme.colors.border.light}` }} />
        {permitsPath(roles ?? [], PROFILE_SECTION.path) && entry(PROFILE_SECTION)}
        <button type="button" data-testid="more-sheet-logout" onClick={onLogout} style={rowStyle(false)}>
          <LogoutIcon size={20} />
          <span>{t('nav.logout')}</span>
        </button>
      </div>
    </div>
  )
}
