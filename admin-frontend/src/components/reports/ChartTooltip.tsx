/**
 * The one tooltip the charts of the reports page share (UC-A50).
 *
 * Rendered into `document.body`: the page is a query container, and `position:
 * fixed` inside one is fixed to the container rather than to the window.
 */

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { ChartTooltipContext, type ChartTooltipApi } from './chartTooltipContext'

interface TipState {
  x: number
  y: number
  content: ReactNode
  visible: boolean
}

const EDGE = 8

export function ChartTooltipProvider({ children }: { children: ReactNode }) {
  const [tip, setTip] = useState<TipState>({ x: 0, y: 0, content: null, visible: false })
  const box = useRef<HTMLDivElement>(null)

  const api = useMemo<ChartTooltipApi>(
    () => ({
      show: (event, content) => setTip({ x: event.clientX, y: event.clientY, content, visible: true }),
      hide: () => setTip((previous) => (previous.visible ? { ...previous, visible: false } : previous)),
    }),
    []
  )

  // In the capture phase, so a tap on another mark hides the old text before
  // that mark shows its own.
  useEffect(() => {
    window.addEventListener('pointerdown', api.hide, true)
    window.addEventListener('scroll', api.hide, true)
    return () => {
      window.removeEventListener('pointerdown', api.hide, true)
      window.removeEventListener('scroll', api.hide, true)
    }
  }, [api])

  // Beside and above the pointer, and on its other side where the window ends.
  useLayoutEffect(() => {
    const element = box.current
    if (!element || !tip.visible) return
    const { offsetWidth: width, offsetHeight: height } = element
    const right = tip.x + 16
    const above = tip.y - height - 12
    const left = right + width > window.innerWidth - EDGE ? tip.x - width - 16 : right
    element.style.left = `${Math.max(EDGE, left)}px`
    element.style.top = `${above < EDGE ? tip.y + 18 : above}px`
  }, [tip])

  return (
    <ChartTooltipContext.Provider value={api}>
      {children}
      {createPortal(
        <div ref={box} data-testid="report-tooltip" className={`rpt-tip${tip.visible ? ' on' : ''}`} aria-hidden="true">
          {tip.content}
        </div>,
        document.body
      )}
    </ChartTooltipContext.Provider>
  )
}

export function TipTitle({ children }: { children: ReactNode }) {
  return <div className="title">{children}</div>
}

export function TipRow({ label, value, color }: { label: ReactNode; value: ReactNode; color?: string }) {
  return (
    <div className="row">
      <span>
        {color && <i style={{ background: color }} />}
        {label}
      </span>
      <b>{value}</b>
    </div>
  )
}
