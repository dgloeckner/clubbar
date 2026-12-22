/**
 * Scales and paths for the hand-built charts of the reports page (UC-A50).
 */

export type Point = readonly [x: number, y: number]

/** The smallest round number an axis can end on without cutting `value` off. */
export function niceMax(value: number): number {
  if (value <= 0) return 1
  const power = Math.pow(10, Math.floor(Math.log10(value)))
  const step = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].find((m) => m * power >= value)
  return (step ?? 10) * power
}

/**
 * A smooth line through the points that never dips below or overshoots one:
 * a monotone cubic, so a cumulative total cannot appear to fall.
 */
export function smoothPath(points: readonly Point[]): string {
  if (points.length === 0) return ''
  const start = `M${points[0][0]},${points[0][1]}`
  if (points.length === 1) return start

  const last = points.length - 1
  const slopes = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]))
  const tangents = points.map((_, i) => {
    if (i === 0) return slopes[0]
    if (i === last) return slopes[last - 1]
    const [before, after] = [slopes[i - 1], slopes[i]]
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after)
  })

  return points.slice(1).reduce((path, [x, y], i) => {
    const [x0, y0] = points[i]
    const third = (x - x0) / 3
    return `${path}C${x0 + third},${y0 + tangents[i] * third} ${x - third},${y - tangents[i + 1] * third} ${x},${y}`
  }, start)
}

/** Running totals: `[1, 2, 3]` becomes `[1, 3, 6]`. */
export function cumulative(values: readonly number[]): number[] {
  let sum = 0
  return values.map((value) => (sum += value))
}

/**
 * The running total of the period before, laid over a period of `length` points.
 *
 * Both periods have the same number of days, but calendar months differ, so the
 * earlier one can touch one month more or one fewer. One more: its opening
 * stub is a few days, and joins the first point, so the last point is still the
 * whole total. One fewer: it was finished by then, and its total stands.
 */
export function alignedCumulative(previous: readonly number[], length: number): number[] {
  const totals = cumulative(previous)
  if (totals.length >= length) return totals.slice(totals.length - length)

  const final = totals[totals.length - 1] ?? 0
  return [...totals, ...Array<number>(length - totals.length).fill(final)]
}

/**
 * Whether month `index` of `count` has room for its label. Labels thin out
 * with the width; the newest month always keeps its own.
 */
export function showsMonthLabel(index: number, count: number, width: number): boolean {
  const step = Math.ceil(count / (width < 520 ? 6 : 12))
  return (count - 1 - index) % step === 0
}

const HEAT_STOPS = [
  [20, 40, 74],
  [29, 78, 216],
  [59, 130, 246],
  [34, 211, 238],
  [165, 243, 252],
] as const

export const HEAT_GRADIENT = `linear-gradient(90deg, ${HEAT_STOPS.map((rgb) => `rgb(${rgb.join(',')})`).join(', ')})`

/** The colour of a cell at `share` of the busiest one: 0 is empty, 1 the peak. */
export function heatColor(share: number): string {
  if (share <= 0) return 'rgba(148,163,184,0.07)'
  const position = Math.min(0.9999, Math.pow(share, 0.75)) * (HEAT_STOPS.length - 1)
  const index = Math.floor(position)
  const mix = position - index
  const channels = HEAT_STOPS[index].map((from, k) => Math.round(from + (HEAT_STOPS[index + 1][k] - from) * mix))
  return `rgb(${channels.join(',')})`
}
