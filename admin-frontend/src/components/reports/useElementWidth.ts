import { useCallback, useRef, useState } from 'react'

/**
 * The width a chart has to draw in, kept current as the window or the sidebar
 * changes. 0 until the element is measured: draw nothing for that one frame.
 */
export function useElementWidth(): [ref: (element: HTMLElement | null) => void, width: number] {
  const [width, setWidth] = useState(0)
  const observer = useRef<ResizeObserver | null>(null)

  const ref = useCallback((element: HTMLElement | null) => {
    observer.current?.disconnect()
    observer.current = null
    if (!element) return
    setWidth(element.clientWidth)
    observer.current = new ResizeObserver(() => setWidth(element.clientWidth))
    observer.current.observe(element)
  }, [])

  return [ref, width]
}
