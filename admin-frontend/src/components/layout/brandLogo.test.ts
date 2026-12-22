import { describe, expect, it } from 'vitest'
import { brandLogoStyle } from './brandLogo'

describe('brandLogoStyle', () => {
  it('takes exactly the asked-for square in the layout', () => {
    for (const tile of [40, 64]) {
      const s = brandLogoStyle(tile)
      expect(s.width + 2 * s.margin).toBe(tile)
      expect(s.height + 2 * s.margin).toBe(tile)
    }
  })

  it('draws the image larger than its box, so the tile inside the artwork fills it', () => {
    // logo.svg is a 432-unit tile on a 512-unit canvas.
    const s = brandLogoStyle(64)
    expect(s.width).toBeGreaterThan(64)
    expect((s.width * 432) / 512).toBeGreaterThanOrEqual(64)
    expect((s.width * 432) / 512).toBeLessThan(66)
  })
})
