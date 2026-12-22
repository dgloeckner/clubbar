/**
 * The panel's navigation from 769px up (#1097).
 *
 * One component in two placements: pinned on the left from 1100px, and as a
 * drawer behind the burger below that (`SidebarDrawer`). The entries come from
 * `NAV_SECTIONS` through `sidebarBlocks` — grouped, role-filtered, and with a
 * heading left out when nothing under it is permitted. This file names no
 * section of its own; `navSections.test.ts` fails if it does.
 *
 * Everything the old header and footer carried lives here now: the brand at the
 * top, and at the foot the admin's name (the way to `/profile`), a sign-out
 * button that is always visible, and the version. The test ids of those
 * elements are the header's old ones, so page objects keep their locators.
 */

import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import type { AdminRole } from '../../api/generated/model/adminRole'
import { renderSectionIcon, sidebarBlocks } from './navSections'
import { LogoutIcon } from '../icons'

export interface SidebarProps {
  roles: AdminRole[] | undefined
  displayName: string | null | undefined
  instanceName: string
  version: string
  pendingRegistrations: number
  isActive: (path: string) => boolean
  onLogout: () => void
  /** Called when an entry is followed — the drawer closes on it. */
  onNavigate?: () => void
  width: number
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || 'A'
}

export function Sidebar({
  roles,
  displayName,
  instanceName,
  version,
  pendingRegistrations,
  isActive,
  onLogout,
  onNavigate,
  width,
}: SidebarProps) {
  const { t } = useTranslation()
  const name = displayName || 'Admin'
  const counts = { pendingRegistrations }

  return (
    <div
      data-testid="sidebar"
      style={{
        width: `${width}px`,
        height: '100%',
        boxSizing: 'border-box',
        display: 'flex',
        flexDirection: 'column',
        gap: '4px',
        padding: '14px 10px 10px',
        background: theme.colors.bg.secondary,
        borderRight: `1px solid ${theme.colors.border.light}`,
        overflowY: 'auto',
      }}
    >
      <Link
        to="/"
        data-testid="header-logo-link"
        onClick={onNavigate}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '4px 8px 14px',
          textDecoration: 'none',
          color: theme.colors.text.primary,
        }}
      >
        <img src="/logo.svg" alt="Club Bar Logo" data-testid="header-logo" style={{ width: 30, height: 30, flexShrink: 0 }} />
        <span
          data-testid="header-brand-name"
          style={{
            fontSize: '15px',
            fontWeight: theme.typography.fontWeight.semibold,
            overflow: 'hidden',
            textOverflow: 'ellipsis',
            whiteSpace: 'nowrap',
          }}
        >
          {instanceName}
        </span>
      </Link>

      <nav data-testid="desktop-nav" aria-label={t('nav.mainNavigation')} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
        {sidebarBlocks(roles).map((block) => (
          <div key={block.group?.key ?? 'head'} style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
            {block.group && (
              <div
                data-testid={`sidebar-group-${block.group.id}`}
                style={{
                  padding: '14px 10px 6px',
                  fontSize: '10.5px',
                  fontWeight: 600,
                  letterSpacing: '0.09em',
                  textTransform: 'uppercase',
                  color: theme.colors.text.muted,
                }}
              >
                {t(block.group.labelKey)}
              </div>
            )}
            {block.sections.map((section) => {
              const active = isActive(section.path)
              return (
                <Link
                  key={section.path}
                  to={section.path}
                  data-testid={`nav-${section.id}`}
                  aria-current={active ? 'page' : undefined}
                  onClick={onNavigate}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    minHeight: '34px',
                    padding: '0 10px',
                    borderRadius: theme.borderRadius.md,
                    background: active ? theme.activeTint.primaryStrong : 'transparent',
                    color: active ? theme.colors.semantic.primary : theme.colors.text.secondary,
                    fontSize: '13.5px',
                    fontWeight: 500,
                    textDecoration: 'none',
                    transition: `background ${theme.transitions.default}`,
                  }}
                  onMouseEnter={(e) => {
                    if (!active) e.currentTarget.style.background = theme.activeTint.neutralHover
                  }}
                  onMouseLeave={(e) => {
                    if (!active) e.currentTarget.style.background = 'transparent'
                  }}
                >
                  {renderSectionIcon(section, 18, counts)}
                  <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t(section.labelKey)}</span>
                </Link>
              )
            })}
          </div>
        ))}
      </nav>

      <div
        style={{
          marginTop: 'auto',
          borderTop: `1px solid ${theme.colors.border.light}`,
          padding: '12px 4px 2px',
          display: 'flex',
          alignItems: 'center',
          gap: '6px',
        }}
      >
        <Link
          to="/profile"
          data-testid="header-user-badge"
          aria-current={isActive('/profile') ? 'page' : undefined}
          title={t('nav.profile')}
          onClick={onNavigate}
          style={{
            flex: 1,
            minWidth: 0,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            padding: '4px',
            borderRadius: theme.borderRadius.md,
            background: isActive('/profile') ? theme.activeTint.primaryStrong : 'transparent',
            color: theme.colors.text.secondary,
            fontSize: '13px',
            textDecoration: 'none',
          }}
        >
          <span
            aria-hidden="true"
            data-testid="header-user-icon"
            style={{
              width: 28,
              height: 28,
              flexShrink: 0,
              borderRadius: '50%',
              background: theme.activeTint.primaryStrong,
              color: theme.colors.semantic.primary,
              display: 'grid',
              placeItems: 'center',
              fontSize: '11px',
              fontWeight: 600,
            }}
          >
            {initials(name)}
          </span>
          <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</span>
        </Link>
        <button
          type="button"
          data-testid="header-logout-button"
          onClick={onLogout}
          aria-label={t('nav.logout')}
          title={t('nav.logout')}
          style={{
            width: 32,
            height: 32,
            flexShrink: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'transparent',
            border: 'none',
            borderRadius: theme.borderRadius.md,
            color: theme.colors.text.secondary,
            cursor: 'pointer',
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = theme.activeTint.neutralHover
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = 'transparent'
          }}
        >
          <LogoutIcon size={18} />
        </button>
      </div>
      <div data-testid="app-version" style={{ padding: '6px 8px 0', fontSize: '11px', color: theme.colors.text.muted }}>
        {t('nav.version', { version })}
      </div>
    </div>
  )
}
