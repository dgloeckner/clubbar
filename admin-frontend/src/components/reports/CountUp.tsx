import { useEffect, useState } from 'react'

const DURATION_MS = 900

/** A figure that runs up to its value once, and simply stands there under reduced motion. */
export function CountUp({ value, format }: { value: number; format: (value: number) => string }) {
  const [still] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    if (still) return
    let frame = 0
    let start: number | undefined
    const step = (now: number) => {
      start ??= now
      const elapsed = Math.min(1, (now - start) / DURATION_MS)
      setProgress(1 - Math.pow(1 - elapsed, 3))
      if (elapsed < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [still])

  return <>{format(still ? value : Math.round(value * progress))}</>
}
