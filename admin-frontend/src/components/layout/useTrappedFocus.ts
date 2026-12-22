/**
 * Focus for a panel that opens over the page — the sidebar drawer (#1097) and
 * the phone's "Mehr" sheet (#1103).
 *
 * On open, focus moves to the panel's first link or button; while open, Tab
 * cycles inside it and Escape closes it; on close, focus goes back to whatever
 * opened it. The page behind is dimmed and not what the keyboard should wander
 * into.
 */

import { useEffect, useRef, type RefObject } from 'react'

const FOCUSABLE = 'a[href], button:not([disabled])'

export function useTrappedFocus(
  open: boolean,
  onClose: () => void,
  returnFocusRef: RefObject<HTMLElement | null>
): RefObject<HTMLDivElement | null> {
  const panelRef = useRef<HTMLDivElement>(null)
  const wasOpen = useRef(false)

  useEffect(() => {
    if (open) {
      wasOpen.current = true
      const first = panelRef.current?.querySelector<HTMLElement>(FOCUSABLE)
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
      if (e.key === 'Tab' && panelRef.current) {
        const focusable = Array.from(panelRef.current.querySelectorAll<HTMLElement>(FOCUSABLE))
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

  return panelRef
}
