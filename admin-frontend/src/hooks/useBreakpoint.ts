import { useState, useEffect } from 'react'

export type Breakpoint = 'smallMobile' | 'mobile' | 'tablet' | 'desktop'

function breakpointFor(width: number): Breakpoint {
  if (width <= 480) return 'smallMobile'
  if (width <= 768) return 'mobile'
  if (width <= 1500) return 'tablet'
  return 'desktop'
}

export function useBreakpoint(): Breakpoint {
  // Read the window on the first render, not in an effect (#1103): starting
  // as 'desktop' painted the desktop layout on a phone for one frame.
  const [breakpoint, setBreakpoint] = useState<Breakpoint>(() => breakpointFor(window.innerWidth))

  useEffect(() => {
    const handleResize = () => setBreakpoint(breakpointFor(window.innerWidth))

    handleResize() // The window may have changed between render and effect
    window.addEventListener('resize', handleResize)
    return () => window.removeEventListener('resize', handleResize)
  }, [])

  return breakpoint
}
