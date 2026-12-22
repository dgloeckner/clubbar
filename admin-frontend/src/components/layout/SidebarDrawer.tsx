/**
 * The sidebar as a drawer, between 769px and 1099px (#1097).
 *
 * Opened by the burger in the 48px bar. It closes on navigation (the caller
 * closes it when the path changes and on an entry's click), on Escape and on a
 * click on the dimmed page beside it. Focus moves into the drawer on open and
 * back to the burger on close. Closed, it is not rendered at all, so nothing is
 * left behind to trap focus or catch a click.
 */

import type { ReactNode, RefObject } from 'react'
import { useTranslation } from 'react-i18next'
import { theme } from '../../styles/design-system'
import { useTrappedFocus } from './useTrappedFocus'

interface SidebarDrawerProps {
  open: boolean
  onClose: () => void
  /** The burger, which gets focus back when the drawer closes. */
  returnFocusRef: RefObject<HTMLElement | null>
  children: ReactNode
}

export function SidebarDrawer({ open, onClose, returnFocusRef, children }: SidebarDrawerProps) {
  const { t } = useTranslation()
  const panelRef = useTrappedFocus(open, onClose, returnFocusRef)

  if (!open) return null

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1100 }}>
      <div
        data-testid="sidebar-scrim"
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: theme.overlay.scrim }}
      />
      <div
        ref={panelRef}
        data-testid="sidebar-drawer"
        role="dialog"
        aria-modal="true"
        aria-label={t('nav.mainNavigation')}
        tabIndex={-1}
        style={{
          position: 'absolute',
          top: 0,
          bottom: 0,
          left: 0,
          boxShadow: '12px 0 32px rgba(0, 0, 0, 0.5)',
          outline: 'none',
        }}
      >
        {children}
      </div>
    </div>
  )
}
