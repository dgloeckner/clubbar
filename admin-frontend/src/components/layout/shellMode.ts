/**
 * Which navigation the shell shows at a window width (#1097).
 *
 * - `fixed`  — from {@link SIDEBAR_FIXED_MIN_WIDTH}: the sidebar is pinned on
 *   the left and is the only pinned thing on the page.
 * - `drawer` — 769px up to that: a 48px bar with a burger, which opens the same
 *   sidebar as a drawer.
 * - `phone`  — up to 768px: the bottom tab bar (`BottomTabBar`).
 *
 * 1100px is where the members table, the widest list in the panel, still fits
 * beside a 212px sidebar without a horizontal scrollbar: 1100 − 212 leaves
 * 888px, 840px after the page gutter. Below that the sidebar costs the table
 * more than a burger costs the admin.
 */

import { useEffect, useState } from 'react'

export type ShellMode = 'phone' | 'drawer' | 'fixed'

/** The narrowest window that gets the fixed sidebar. */
export const SIDEBAR_FIXED_MIN_WIDTH = 1100

/** The widest window that is still a phone — the same 768px `useBreakpoint` uses. */
export const PHONE_MAX_WIDTH = 768

/** The fixed sidebar's width. */
export const SIDEBAR_WIDTH = 212

export function shellModeFor(width: number): ShellMode {
  if (width <= PHONE_MAX_WIDTH) return 'phone'
  if (width < SIDEBAR_FIXED_MIN_WIDTH) return 'drawer'
  return 'fixed'
}

export function useShellMode(): ShellMode {
  const [mode, setMode] = useState<ShellMode>(() =>
    typeof window === 'undefined' ? 'fixed' : shellModeFor(window.innerWidth)
  )

  useEffect(() => {
    const onResize = () => setMode(shellModeFor(window.innerWidth))
    onResize()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  return mode
}
