// @vitest-environment jsdom
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { RowActionButton } from './RowActionButton'

afterEach(cleanup)

describe('RowActionButton', () => {
  it('is a 32px frameless button with an accessible name and a tooltip', () => {
    const onClick = vi.fn()
    render(<RowActionButton label="Edit Pia" icon={<svg />} onClick={onClick} testId="x" />)
    const button = screen.getByTestId('x')

    expect(button.getAttribute('aria-label')).toBe('Edit Pia')
    expect(button.getAttribute('title')).toBe('Edit Pia')
    expect(button.className).toContain('cb-row-action')
    expect(button.style.width).toBe('32px')
    expect(button.style.height).toBe('32px')
    expect(button.style.borderStyle === '' || button.style.borderStyle === 'none').toBe(true)
    fireEvent.click(button)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('keeps a separate tooltip when one is given', () => {
    render(<RowActionButton label="Anonymize Pia" title="Anonymize" icon={<svg />} onClick={() => {}} testId="y" />)
    expect(screen.getByTestId('y').getAttribute('title')).toBe('Anonymize')
  })
})
