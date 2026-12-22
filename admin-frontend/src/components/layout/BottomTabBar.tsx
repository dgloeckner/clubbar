/**
 * The phone's navigation: a row of tabs, and "Mehr" for everything else.
 *
 * The entries come from `NAV_SECTIONS` (see `navSections.tsx`) rather than from
 * a list of its own. That is the fix for #782's blind spot — the registration
 * inbox reached the header nav and never reached this bar, so on a phone the
 * section existed, was permitted and was unreachable.
 *
 * "Mehr" opens `MoreSheet` (#1103): the grouped navigation, the profile and
 * sign-out. It is always shown, whatever the session may open — sign-out left
 * the phone header and lives behind it.
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import { useAuth } from '../../context/AuthContext'
import { mobileMoreSections, mobilePrimarySections, renderSectionIcon, type NavSection } from './navSections'
import { MoreSheet, TAB_BAR_HEIGHT } from './MoreSheet'
import { MoreIcon } from '../icons'

interface BottomTabBarProps {
  /**
   * The registration inbox's badge count, passed down rather than fetched
   * here: `MainLayout` already holds it for the header nav, and the two
   * navigations are never on screen together, so a second `useEffect` would
   * only mean a second identical request on every navigation a phone makes.
   */
  pendingRegistrations: number
  onLogout: () => void
}

export function BottomTabBar({ pendingRegistrations, onLogout }: BottomTabBarProps) {
  const { t } = useTranslation()
  const location = useLocation()
  const { roles } = useAuth()
  const [showMore, setShowMore] = useState(false)
  const moreRef = useRef<HTMLButtonElement>(null)
  const closeMore = useCallback(() => setShowMore(false), [])

  // A sub-route keeps its section lit, as in the sidebar: /members/excluded is
  // a tab of Members.
  const isActive = (path: string) => location.pathname === path || location.pathname.startsWith(`${path}/`)

  const counts = { pendingRegistrations }
  const primaryTabs = mobilePrimarySections(roles)
  const moreItems = mobileMoreSections(roles)

  // The bar is narrow, so the primary row prefers an abbreviation where the
  // section has one; the popup has room for the full label.
  const tabLabel = (section: NavSection) => t(section.shortLabelKey ?? section.labelKey)

  const isMoreActive = moreItems.some((item) => isActive(item.path))

  useEffect(() => {
    setShowMore(false)
  }, [location.pathname])

  const tabStyle = (active: boolean): React.CSSProperties => ({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '2px',
    flex: 1,
    minWidth: 0,
    padding: '8px 2px',
    background: 'transparent',
    border: 'none',
    color: active ? theme.colors.semantic.primary : theme.colors.text.secondary,
    fontSize: '9px',
    fontWeight: active ? 600 : 400,
    textDecoration: 'none',
    cursor: 'pointer',
    transition: `all ${theme.transitions.default}`,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  })

  return (
    <div
      data-testid="bottom-tab-bar"
      style={{
        position: 'fixed',
        bottom: 0,
        left: 0,
        right: 0,
        height: `${TAB_BAR_HEIGHT}px`,
        background: theme.colors.bg.secondary,
        borderTop: `1px solid ${theme.colors.border.light}`,
        display: 'flex',
        alignItems: 'center',
        zIndex: 1000,
        paddingBottom: 'env(safe-area-inset-bottom)',
      }}
    >
      {primaryTabs.map((tab) => (
        <Link
          key={tab.path}
          to={tab.path}
          data-testid={`tab-${tab.id}`}
          aria-current={isActive(tab.path) ? 'page' : undefined}
          onClick={closeMore}
          // While the sheet is open "Mehr" is the lit tab: two lit tabs
          // would read as two places at once.
          style={tabStyle(!showMore && isActive(tab.path))}
        >
          {renderSectionIcon(tab, 22, counts)}
          <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'block' }}>{tabLabel(tab)}</span>
        </Link>
      ))}

      <button
        ref={moreRef}
        type="button"
        data-testid="tab-more"
        aria-haspopup="dialog"
        aria-expanded={showMore}
        onClick={() => setShowMore((shown) => !shown)}
        style={tabStyle(showMore || isMoreActive)}
      >
        <MoreIcon size={22} />
        <span>{t('nav.more')}</span>
      </button>

      <MoreSheet
        open={showMore}
        onClose={closeMore}
        returnFocusRef={moreRef}
        roles={roles}
        pendingRegistrations={pendingRegistrations}
        isActive={isActive}
        onLogout={onLogout}
      />
    </div>
  )
}
