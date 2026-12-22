// @vitest-environment jsdom

/**
 * The drawer (#1097): focus in on open and back to the burger on close; closes
 * on Escape and on the scrim; renders nothing when closed.
 */

import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { useRef, useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SidebarDrawer } from './SidebarDrawer'

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))

afterEach(cleanup)

function Harness() {
  const [open, setOpen] = useState(false)
  const burger = useRef<HTMLButtonElement>(null)
  return (
    <>
      <button ref={burger} data-testid="burger" onClick={() => setOpen(true)}>
        menu
      </button>
      <SidebarDrawer open={open} onClose={() => setOpen(false)} returnFocusRef={burger}>
        <a href="/a" data-testid="first">
          a
        </a>
        <a href="/b" data-testid="last">
          b
        </a>
      </SidebarDrawer>
    </>
  )
}

describe('SidebarDrawer', () => {
  it('renders nothing while closed', () => {
    render(<Harness />)
    expect(screen.queryByTestId('sidebar-drawer')).toBeNull()
  })

  it('moves focus in on open and back to the burger on Escape', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('burger'))

    expect(screen.getByTestId('sidebar-drawer')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByTestId('first'))

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByTestId('sidebar-drawer')).toBeNull()
    expect(document.activeElement).toBe(screen.getByTestId('burger'))
  })

  it('closes on a click on the dimmed page', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('burger'))
    fireEvent.click(screen.getByTestId('sidebar-scrim'))

    expect(screen.queryByTestId('sidebar-drawer')).toBeNull()
    expect(document.activeElement).toBe(screen.getByTestId('burger'))
  })

  it('keeps Tab inside the drawer while it is open', () => {
    render(<Harness />)
    fireEvent.click(screen.getByTestId('burger'))
    screen.getByTestId('last').focus()

    fireEvent.keyDown(document, { key: 'Tab' })
    expect(document.activeElement).toBe(screen.getByTestId('first'))
  })
})
