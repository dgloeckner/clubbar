import { createContext, useContext, type PointerEvent, type ReactNode } from 'react'

export interface ChartTooltipApi {
  show: (event: PointerEvent, content: ReactNode) => void
  hide: () => void
}

export const ChartTooltipContext = createContext<ChartTooltipApi>({ show: () => {}, hide: () => {} })

/**
 * The handlers a mark needs to explain itself on hover, and on a tap.
 *
 * A finger leaves the mark the moment it is lifted, so a touch does not hide
 * the tooltip; the next touch or a scroll does (`ChartTooltipProvider`).
 */
export function useChartTooltip() {
  const { show, hide } = useContext(ChartTooltipContext)

  return (content: () => ReactNode, onLeave?: () => void) => ({
    onPointerDown: (event: PointerEvent) => show(event, content()),
    onPointerMove: (event: PointerEvent) => show(event, content()),
    onPointerLeave: (event: PointerEvent) => {
      onLeave?.()
      if (event.pointerType !== 'touch') hide()
    },
  })
}
