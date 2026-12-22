import { describe, expect, it } from 'vitest'
import { packBubbles, type Bubble } from './bubblePacking'

const deepestOverlap = (bubbles: Bubble[]) =>
  Math.max(
    0,
    ...bubbles.flatMap((a, i) => bubbles.slice(i + 1).map((b) => a.r + b.r - Math.hypot(b.x - a.x, b.y - a.y)))
  )

describe('packBubbles', () => {
  it('keeps the bubbles of a small club apart and inside the box', () => {
    for (const [width, height] of [
      [560, 300],
      [310, 300],
    ]) {
      const bubbles = packBubbles([30, 15, 13, 10, 9, 8, 6, 5], width, height)
      expect(deepestOverlap(bubbles)).toBeLessThan(1)
      for (const { x, y, r } of bubbles) {
        expect(x - r).toBeGreaterThanOrEqual(0)
        expect(x + r).toBeLessThanOrEqual(width)
        expect(y - r).toBeGreaterThanOrEqual(0)
        expect(y + r).toBeLessThanOrEqual(height)
      }
    }
  })

  it('makes the area, not the radius, follow the value', () => {
    const [large, small] = packBubbles([40, 10], 600, 300)
    expect(large.r / small.r).toBeCloseTo(2)
  })

  it('answers in the order it was asked, whatever the sizes', () => {
    const [small, large] = packBubbles([5, 50], 600, 300)
    expect(large.r).toBeGreaterThan(small.r)
  })

  it('still fits twenty products on a phone', () => {
    const bubbles = packBubbles(Array.from({ length: 20 }, (_, i) => 40 - i), 310, 300)
    expect(deepestOverlap(bubbles)).toBeLessThan(6)
    for (const { x, r } of bubbles) expect(x + r).toBeLessThanOrEqual(310)
  })

  it('draws the same picture twice', () => {
    expect(packBubbles([3, 3, 1], 400, 300)).toEqual(packBubbles([3, 3, 1], 400, 300))
  })

  it('puts a single product in the middle and nothing nowhere', () => {
    expect(packBubbles([4], 400, 300)[0]).toMatchObject({ x: 200, y: 150 })
    expect(packBubbles([], 400, 300)).toEqual([])
  })
})
