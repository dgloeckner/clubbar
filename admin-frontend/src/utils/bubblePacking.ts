/**
 * Packing the product bubbles of the reports page (UC-A50, view D).
 *
 * No randomness: the same sales give the same picture, on every visit and in
 * every test.
 */

export interface Bubble {
  x: number
  y: number
  r: number
}

const GAP = 4
const EDGE = 2
const MAX_RADIUS = 72
const MIN_RADIUS = 15
/** How much of the box the discs may fill before they stop fitting. */
const MAX_FILL = 0.55
const ITERATIONS = 420

/**
 * One bubble per value, in the order given, its **area** proportional to the
 * value. Small ones are held at a size a finger can hit, and all of them
 * shrink together when there are too many for the box.
 */
export function packBubbles(values: readonly number[], width: number, height: number): Bubble[] {
  if (values.length === 0) return []

  const max = Math.max(...values, 1)
  const largest = Math.min(MAX_RADIUS, width / 5.8)
  const radii = values.map((value) => Math.max(MIN_RADIUS, largest * Math.sqrt(Math.max(0, value) / max)))
  const area = radii.reduce((sum, r) => sum + Math.PI * r * r, 0)
  const shrink = Math.min(1, Math.sqrt((MAX_FILL * width * height) / area))

  // The largest in the middle, the others on a spiral around it.
  const order = values.map((_, i) => i).sort((a, b) => values[b] - values[a] || a - b)
  const bubbles = radii.map((r) => ({ x: width / 2, y: height / 2, r: r * shrink }))
  order.forEach((index, rank) => {
    const angle = rank * 2.4
    const distance = 42 * Math.sqrt(rank)
    bubbles[index].x += Math.cos(angle) * distance
    bubbles[index].y += Math.sin(angle) * distance * 0.6
  })

  for (let i = 0; i < ITERATIONS; i++) {
    for (const bubble of bubbles) {
      bubble.x += (width / 2 - bubble.x) * 0.012
      bubble.y += (height / 2 - bubble.y) * 0.03
    }
    separate(bubbles)
    for (const bubble of bubbles) {
      bubble.x = clamp(bubble.x, bubble.r + EDGE, width - bubble.r - EDGE)
      bubble.y = clamp(bubble.y, bubble.r + EDGE, height - bubble.r - EDGE)
    }
  }

  return bubbles
}

/** Push every overlapping pair apart, half the overlap each. */
function separate(bubbles: Bubble[]): void {
  for (let i = 0; i < bubbles.length; i++) {
    for (let j = i + 1; j < bubbles.length; j++) {
      const [a, b] = [bubbles[i], bubbles[j]]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const distance = Math.hypot(dx, dy) || 0.01
      const overlap = a.r + b.r + GAP - distance
      if (overlap <= 0) continue
      const pushX = (dx / distance) * (overlap / 2)
      const pushY = (dy / distance) * (overlap / 2)
      a.x -= pushX
      a.y -= pushY
      b.x += pushX
      b.y += pushY
    }
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}
