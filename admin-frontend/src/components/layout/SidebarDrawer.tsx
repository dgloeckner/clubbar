/**
 * The sidebar as a drawer, between 769px and 1099px (#1097).
 *
 * Opened by the burger in the 48px bar. It closes on navigation (the caller
 * closes it when the path changes and on an entry's click), on Escape and on a
 * click on the dimmed page beside it. Focus moves into the drawer on open and
 * back to the burger on close. Closed, it is not rendered at all, so nothing is
 * left behind to trap focus or catch a click.
 */

import { useEffect, useRef, type ReactNode, type RefObject } from 'react'
import { useTranslation } from 'react-i18next'

interface SidebarDrawerProps {
  open: boolean
  onClose: () => void
  /** The burger, which gets focus back when the drawer closes. */
  returnFocusRef: RefObject<HTMLElement | null>
  children: ReactNode
}

export function SidebarDrawer({ open, onClose, returnFocusRef, children }: SidebarDrawerProps) {
  const { t } = useTranslation()
  const panelRef = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(false)

  useEffect(() => {
    if (open) {
      wasOpen.current = true
      const first = panelRef.current?.querySelector<HTMLElement>('a[href], button:not([disabled])')
      ;(first ?? panelRef.current)?.focus()
      return
    }
    if (wasOpen.current) {
      wasOpen.current = false
      returnFocusRef.current?.focus()
    }
  }, [open, returnFocusRef])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose()
        return
      }
      // While open, Tab cycles inside the drawer: the page behind is dimmed
      // and not what the keyboard should wander into.
      if (e.key === 'Tab' && panelRef.current) {
        const focusable = Array.from(
          panelRef.current.querySelectorAll<HTMLElement>('a[href], button:not([disabled])')
        )
        if (focusable.length === 0) return
        const first = focusable[0]
        const last = focusable[focusable.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [open, onClose])

  if (!open) return null

  return (
    <div style={{ position: 'fixed', inset: 0, zIndex: 1100 }}>
      <div
        data-testid="sidebar-scrim"
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: 'rgba(3, 8, 16, 0.62)' }}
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
