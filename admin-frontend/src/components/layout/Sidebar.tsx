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

import type { CSSProperties, ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import { brandLogoStyle } from './brandLogo'
import type { AdminRole } from '../../api/generated/model/adminRole'
import { renderSectionIcon, sidebarBlocks } from './navSections'
import { LogoutIcon } from '../icons'
import { shortBuildVersion } from '../../utils/buildVersion'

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

/** Wraps — inside a word if it must — and only then cuts, after `lines` lines. */
function wrapUpTo(lines: number): CSSProperties {
  return {
    minWidth: 0,
    overflowWrap: 'anywhere',
    display: '-webkit-box',
    WebkitBoxOrient: 'vertical',
    WebkitLineClamp: lines,
    overflow: 'hidden',
  }
}

/** An address breaks before its `@` rather than wherever the line happens to end. */
function breakableAtSign(name: string): ReactNode {
  const at = name.indexOf('@')
  if (at < 1) return name
  return (
    <>
      {name.slice(0, at)}
      <wbr />
      {name.slice(at)}
    </>
  )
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
        // `overflow-y: auto` alone makes the other axis `auto` too, so one
        // unbreakable word (a build's 40-character commit) let the whole menu
        // scroll sideways, labels and all.
        overflowX: 'hidden',
      }}
    >
      <Link
        to="/"
        data-testid="header-logo-link"
        title={instanceName}
        onClick={onNavigate}
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '10px',
          padding: '4px 6px 14px',
          textDecoration: 'none',
          color: theme.colors.text.primary,
        }}
      >
        <img src="/logo.svg" alt="Club Bar Logo" data-testid="header-logo" style={brandLogoStyle(64)} />
        <span
          data-testid="header-brand-name"
          style={{
            fontSize: '15px',
            fontWeight: theme.typography.fontWeight.semibold,
            lineHeight: 1.25,
            ...wrapUpTo(3),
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

      {/*
        Two rows: the name gets the sidebar's whole width, because an account
        without a display name shows its e-mail address here. Sign-out shares
        the second row with the version.
      */}
      <div style={{ marginTop: 'auto', borderTop: `1px solid ${theme.colors.border.light}`, padding: '10px 4px 0' }}>
        <Link
          to="/profile"
          data-testid="header-user-badge"
          aria-current={isActive('/profile') ? 'page' : undefined}
          title={`${t('nav.profile')}: ${name}`}
          onClick={onNavigate}
          style={{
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
              width: 36,
              height: 36,
              flexShrink: 0,
              borderRadius: '50%',
              background: theme.activeTint.primaryStrong,
              color: theme.colors.semantic.primary,
              display: 'grid',
              placeItems: 'center',
              fontSize: '14px',
              fontWeight: 600,
            }}
          >
            {initials(name)}
          </span>
          <span data-testid="header-user-name" style={{ lineHeight: 1.3, ...wrapUpTo(3) }}>
            {breakableAtSign(name)}
          </span>
        </Link>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
          <span
            data-testid="app-version"
            title={version}
            style={{ paddingLeft: '4px', fontSize: '11px', color: theme.colors.text.muted, ...wrapUpTo(2) }}
          >
            {t('nav.version', { version: shortBuildVersion(version) })}
          </span>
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
      </div>
    </div>
  )
}
