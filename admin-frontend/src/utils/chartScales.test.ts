import { describe, expect, it } from 'vitest'
import {
  alignedCumulative,
  cumulative,
  heatColor,
  niceMax,
  showsMonthLabel,
  smoothPath,
  type Point,
} from './chartScales'

describe('niceMax', () => {
  it('rounds up to a number an axis can carry', () => {
    expect(niceMax(4850)).toBe(5000)
    expect(niceMax(1201)).toBe(1500)
    expect(niceMax(9)).toBe(10)
    expect(niceMax(2000)).toBe(2000)
  })

  it('gives an empty chart an axis all the same', () => {
    expect(niceMax(0)).toBe(1)
  })
})

describe('smoothPath', () => {
  /** Every y the path mentions, control points included. */
  const ys = (path: string) => [...path.matchAll(/,(-?[\d.]+)/g)].map((m) => Number(m[1]))

  it('passes through every point', () => {
    const points: Point[] = [
      [0, 10],
      [10, 5],
      [20, 5],
      [30, 0],
    ]
    const path = smoothPath(points)
    expect(path.startsWith('M0,10')).toBe(true)
    expect(path).toContain(' 10,5')
    expect(path.endsWith(' 30,0')).toBe(true)
  })

  it('never leaves the range of its points, so a running total cannot dip', () => {
    const path = smoothPath([
      [0, 0],
      [10, 0],
      [20, 80],
      [30, 80],
      [40, 100],
    ])
    expect(Math.min(...ys(path))).toBeGreaterThanOrEqual(0)
    expect(Math.max(...ys(path))).toBeLessThanOrEqual(100)
  })

  it('copes with one point and with none', () => {
    expect(smoothPath([[3, 4]])).toBe('M3,4')
    expect(smoothPath([])).toBe('')
  })
})

describe('cumulative series', () => {
  it('adds up', () => {
    expect(cumulative([1, 0, 2])).toEqual([1, 1, 3])
  })

  it('lays an equally long period straight over', () => {
    expect(alignedCumulative([5, 5, 5], 3)).toEqual([5, 10, 15])
  })

  it('folds the opening stub of a longer one into the first point', () => {
    expect(alignedCumulative([1, 5, 5, 5], 3)).toEqual([6, 11, 16])
  })

  it('lets the total of a shorter one stand', () => {
    expect(alignedCumulative([5, 5], 4)).toEqual([5, 10, 10, 10])
    expect(alignedCumulative([], 2)).toEqual([0, 0])
  })
})

describe('showsMonthLabel', () => {
  const labelled = (count: number, width: number) =>
    Array.from({ length: count }, (_, i) => i).filter((i) => showsMonthLabel(i, count, width))

  it('labels every month where there is room', () => {
    expect(labelled(12, 900)).toHaveLength(12)
  })

  it('thins out on a phone and over two years, and keeps the newest', () => {
    expect(labelled(12, 340)).toEqual([1, 3, 5, 7, 9, 11])
    expect(labelled(24, 340)).toEqual([3, 7, 11, 15, 19, 23])
    expect(labelled(24, 900).slice(-1)[0]).toBe(23)
  })
})

describe('heatColor', () => {
  it('sets an empty cell apart from the faintest one', () => {
    expect(heatColor(0)).toBe('rgba(148,163,184,0.07)')
    expect(heatColor(0.01)).toMatch(/^rgb\(/)
  })

  it('ends on the brightest stop', () => {
    expect(heatColor(1)).toBe('rgb(165,243,252)')
  })
})
