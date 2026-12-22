import { describe, expect, it } from 'vitest'
import { shellModeFor, SIDEBAR_FIXED_MIN_WIDTH, PHONE_MAX_WIDTH } from './shellMode'

describe('shellModeFor', () => {
  it('keeps the bottom tab bar up to 768px', () => {
    expect(shellModeFor(390)).toBe('phone')
    expect(shellModeFor(PHONE_MAX_WIDTH)).toBe('phone')
  })

  it('shows the burger and drawer from 769px to just below the sidebar breakpoint', () => {
    expect(shellModeFor(769)).toBe('drawer')
    expect(shellModeFor(1024)).toBe('drawer')
    expect(shellModeFor(SIDEBAR_FIXED_MIN_WIDTH - 1)).toBe('drawer')
  })

  it('pins the sidebar from the breakpoint up', () => {
    expect(SIDEBAR_FIXED_MIN_WIDTH).toBe(1100)
    expect(shellModeFor(1100)).toBe('fixed')
    expect(shellModeFor(1280)).toBe('fixed')
    expect(shellModeFor(1920)).toBe('fixed')
  })
})
