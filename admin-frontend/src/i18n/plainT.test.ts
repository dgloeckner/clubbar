import { describe, expect, it, vi } from 'vitest'
import type { TFunction } from 'i18next'
import { plainT } from './plainT'

describe('plainT', () => {
  it('hands the key and the options through to t', () => {
    const t = vi.fn((key: string) => `translated:${key}`) as unknown as TFunction
    expect(plainT(t)('reports.total', { count: 3 })).toBe('translated:reports.total')
    expect(t).toHaveBeenCalledWith('reports.total', { count: 3 })
  })

  it('passes an empty options object, never undefined — i18next 27 refuses undefined', () => {
    const t = vi.fn((key: string) => key) as unknown as TFunction
    plainT(t)('audit.summary')
    expect(t).toHaveBeenCalledWith('audit.summary', {})
  })
})
