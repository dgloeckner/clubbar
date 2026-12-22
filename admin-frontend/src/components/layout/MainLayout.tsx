/**
 * Main Layout Component
 * Provides the shell — sidebar, drawer or phone bar — and the content area
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { theme } from '../../styles/design-system'
import { useAuth } from '../../context/AuthContext'
import { useLoading } from '../../context/LoadingContext'
import { useInstanceConfig } from '../../context/InstanceConfigContext'
import { useBreakpoint } from '../../hooks/useBreakpoint'
import { LoadingIndicator } from '../common/LoadingIndicator'
import { usePendingRegistrationCount } from '../../hooks/usePendingRegistrationCount'
import { BottomTabBar } from './BottomTabBar'
import { Sidebar } from './Sidebar'
import { SidebarDrawer } from './SidebarDrawer'
import { SIDEBAR_WIDTH, useShellMode } from './shellMode'
import { SchedulerBanner } from './SchedulerBanner'
import { LogoutIcon, MenuIcon } from '../icons'

interface MainLayoutProps {
  children: React.ReactNode
}

export function MainLayout({ children }: MainLayoutProps) {
  const { t } = useTranslation()
  const navigate = useNavigate()
  const location = useLocation()
  const { displayName, logout, roles } = useAuth()
  const { isLoading } = useLoading()
  const { instanceName } = useInstanceConfig()
  const breakpoint = useBreakpoint()
  const shellMode = useShellMode()
  const pendingRegistrations = usePendingRegistrationCount(roles)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const burgerRef = useRef<HTMLButtonElement>(null)
  const closeDrawer = useCallback(() => setDrawerOpen(false), [])

  // The drawer closes on navigation, and when the window grows into the fixed
  // sidebar or shrinks onto a phone.
  useEffect(() => {
    setDrawerOpen(false)
  }, [location.pathname, shellMode])

  const handleLogout = async () => {
    await logout()
    navigate('/login')
  }

  // A sub-route keeps its parent lit: /members/excluded is a tab of Members,
  // and an unlit sidebar there would read as having left the section.
  const isActive = (path: string): boolean => location.pathname === path || location.pathname.startsWith(`${path}/`)

  // Sections the caller's roles cannot open are removed, not disabled
  // (ADR-0044, #516). The filtering lives in `sidebarBlocks`/`mobile*Sections`,
  // over the one nav table both navigations render (`navSections.tsx`).
  const isMobile = shellMode === 'phone'
  const isSmallMobile = breakpoint === 'smallMobile'
  const version = import.meta.env.VITE_APP_VERSION || 'dev'

  const sidebar = (
    <Sidebar
      roles={roles}
      displayName={displayName}
      instanceName={instanceName}
      version={version}
      pendingRegistrations={pendingRegistrations}
      isActive={isActive}
      onLogout={handleLogout}
      onNavigate={shellMode === 'drawer' ? closeDrawer : undefined}
      width={shellMode === 'drawer' ? 248 : SIDEBAR_WIDTH}
    />
  )

  /*
    The shell (#1097). From 1100px the sidebar is the only pinned element: no
    header bar, no footer bar, and the page scrolls beside it. 769–1099px shows
    a 48px bar with the burger instead, and the same sidebar opens as a drawer.
    Up to 768px the phone header and the bottom tab bar stay as they were.
  */
  return (
    <div
      data-testid="app-shell"
      data-shell-mode={shellMode}
      style={{
        display: 'flex',
        flexDirection: shellMode === 'fixed' ? 'row' : 'column',
        height: '100vh',
        background: theme.colors.bg.primary,
        overflowX: 'hidden',
        maxWidth: '100vw',
      }}
    >
      <LoadingIndicator show={isLoading} />

      {shellMode === 'fixed' && <aside style={{ flexShrink: 0, height: '100vh' }}>{sidebar}</aside>}

      {shellMode === 'drawer' && (
        <>
          <div
            data-testid="shell-bar"
            style={{
              flexShrink: 0,
              height: '48px',
              boxSizing: 'border-box',
              display: 'flex',
              alignItems: 'center',
              gap: '12px',
              padding: '0 14px',
              background: theme.colors.bg.secondary,
              borderBottom: `1px solid ${theme.colors.border.light}`,
            }}
          >
            <button
              ref={burgerRef}
              type="button"
              data-testid="shell-burger"
              aria-label={t('nav.openMenu')}
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              style={{
                width: 36,
                height: 36,
                display: 'grid',
                placeItems: 'center',
                background: 'transparent',
                border: 'none',
                borderRadius: theme.borderRadius.md,
                color: theme.colors.text.primary,
                cursor: 'pointer',
              }}
            >
              <MenuIcon size={22} />
            </button>
            <span
              data-testid="shell-bar-name"
              style={{ fontWeight: theme.typography.fontWeight.semibold, color: theme.colors.text.primary }}
            >
              {instanceName}
            </span>
          </div>
          <SidebarDrawer open={drawerOpen} onClose={closeDrawer} returnFocusRef={burgerRef}>
            {sidebar}
          </SidebarDrawer>
        </>
      )}

      {/* Phone header — unchanged by #1097; the phone work is #1103 */}
      {isMobile && (
        <header
          style={{
            flexShrink: 0,
            background: theme.colors.bg.secondary,
            borderBottom: `1px solid ${theme.colors.border.light}`,
            padding: `${theme.spacing.sm} ${theme.spacing.sm}`,
            display: 'flex',
            flexDirection: 'column',
            gap: theme.spacing.md,
            alignItems: 'center',
          }}
        >
          {/* Logo + Nav */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: theme.spacing.xl,
              width: '100%',
              justifyContent: 'space-between',
            }}
          >
            <Link
              to="/"
              data-testid="header-logo-link"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: theme.spacing.md,
                textDecoration: 'none',
              }}
            >
              <img
                src="/logo.svg"
                alt="Club Bar Logo"
                data-testid="header-logo"
                style={{
                  width: '60px',
                  height: '60px',
                }}
              />
              <div>
                <h1
                  data-testid="header-brand-name"
                  style={{
                    margin: 0,
                    fontSize: theme.typography.fontSize.lg,
                    fontWeight: theme.typography.fontWeight.semibold,
                    color: theme.colors.text.primary,
                  }}
                >
                  {instanceName}
                </h1>
                <p
                  data-testid="header-brand-subtitle"
                  style={{
                    margin: 0,
                    fontSize: theme.typography.fontSize.xs,
                    color: theme.colors.text.secondary,
                  }}
                >
                  Admin
                </p>
              </div>
            </Link>

            {/* User Badge on mobile - show logout icon next to logo */}
            <button
              data-testid="header-logout-button-mobile"
              onClick={handleLogout}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: isSmallMobile ? '0' : theme.spacing.sm,
                padding: isSmallMobile ? '8px' : `${theme.spacing.sm} ${theme.spacing.md}`,
                background: theme.badges.danger.bg,
                border: `1px solid ${theme.badges.danger.border}`,
                borderRadius: theme.borderRadius.md,
                fontSize: theme.typography.fontSize.sm,
                color: theme.colors.semantic.danger,
                cursor: 'pointer',
                transition: `all ${theme.transitions.default}`,
              }}
            >
              <LogoutIcon size={20} />
              {!isSmallMobile && <span>{t('nav.logout')}</span>}
            </button>
          </div>
        </header>
      )}

      {/*
        Main Content.

        Two elements, not one, and the split is the whole point (#379): the
        scrolling element is full width, and the 1400px cap lives on an inner
        wrapper. When `<main>` was itself the capped, centred scroller, the
        scrollbar it produced was drawn at *its* right edge — floating a couple
        of hundred pixels inside a wide window, under a full-width header, which
        reads as a bar that has come loose. The scrollbar belongs at the edge of
        the window.

        The wrapper also owns the page gutter (#375). Half the tabs used to add
        `padding: '20px'` of their own on top of this one and half did not, so
        the same title started at two different x-positions depending on which
        tab you were on. One gutter, defined here, for every page.
      */}
      <main
        style={{
          flex: 1,
          minWidth: 0,
          overflowY: 'auto',
          overflowX: 'hidden',
          width: '100%',
        }}
      >
        <div
          data-testid="page-content"
          style={{
            padding: isMobile ? `${theme.spacing.md} ${theme.spacing.sm}` : theme.spacing.xl,
            paddingBottom: isMobile ? '72px' : undefined,
            maxWidth: '1400px',
            margin: '0 auto',
            width: '100%',
            boxSizing: 'border-box',
          }}
        >
          {/*
            The scheduler gate (#405). Inside the scrolling column since #1097,
            so it scrolls away with the page instead of being pinned above it.
            Renders nothing at all once verified, which is permanent.
          */}
          <SchedulerBanner />
          {children}
        </div>
      </main>

      {isMobile && <BottomTabBar pendingRegistrations={pendingRegistrations} />}
    </div>
  )
}
