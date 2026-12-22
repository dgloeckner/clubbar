// @vitest-environment jsdom

/**
 * The scheduler notice as one line per missing job (#1098), with the role
 * rules of #677 and #693 unchanged.
 */

import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SchedulerStatus } from '../../api/generated/model'

const getSchedulerStatus = vi.fn()
let roles: string[] = ['admin']

vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}))
vi.mock('../../api/generated/scheduler/scheduler', () => ({
  getScheduler: () => ({ getSchedulerStatus }),
}))
vi.mock('../../context/AuthContext', () => ({
  useAuth: () => ({ roles }),
}))

import { SchedulerBanner } from './SchedulerBanner'

const OPERATOR: SchedulerStatus = {
  verified: false,
  setup: { recommended_interval_minutes: 15, cli_command: 'php /x/bin/cron.php', drain_url: 'http://h/api/cron' },
  backup: { configured: true, verified: false, cli_command: 'php /x/bin/backup.php', trigger_url: 'http://h/api/cron/backup' },
} as unknown as SchedulerStatus

beforeEach(() => {
  getSchedulerStatus.mockReset()
  roles = ['admin']
})
afterEach(cleanup)

describe('SchedulerBanner', () => {
  it('shows one collapsed line per missing job, with no instructions', async () => {
    getSchedulerStatus.mockResolvedValue(OPERATOR)
    render(<SchedulerBanner />)

    expect((await screen.findByTestId('scheduler-banner-drain-summary')).textContent).toContain(
      'scheduler.banner.drainSummary'
    )
    expect(screen.getByTestId('scheduler-banner-backup-summary').textContent).toContain('scheduler.banner.backupSummary')
    expect(screen.queryByTestId('scheduler-banner-command')).toBeNull()
    expect(screen.queryByTestId('scheduler-banner-backup-command')).toBeNull()
    expect(screen.getByTestId('scheduler-banner-drain-toggle').getAttribute('aria-expanded')).toBe('false')
  })

  it('shows and hides the instructions with one click', async () => {
    getSchedulerStatus.mockResolvedValue(OPERATOR)
    render(<SchedulerBanner />)

    const toggle = await screen.findByTestId('scheduler-banner-drain-toggle')
    fireEvent.click(toggle)
    expect(toggle.getAttribute('aria-expanded')).toBe('true')
    expect(screen.getByTestId('scheduler-banner-command').textContent).toBe('php /x/bin/cron.php')
    expect(screen.getByTestId('scheduler-banner-drain-summary').textContent).toContain('scheduler.banner.title')
    // The other notice stays as it was.
    expect(screen.queryByTestId('scheduler-banner-backup-command')).toBeNull()

    fireEvent.click(toggle)
    expect(screen.queryByTestId('scheduler-banner-command')).toBeNull()
  })

  it('gives the Kassenwart the redacted body and no command', async () => {
    roles = ['kassenwart']
    getSchedulerStatus.mockResolvedValue({ verified: false, setup: { recommended_interval_minutes: 15 } })
    render(<SchedulerBanner />)

    fireEvent.click(await screen.findByTestId('scheduler-banner-drain-toggle'))
    expect(screen.getByTestId('scheduler-banner-body').textContent).toBe('scheduler.banner.bodyForOffice')
    expect(screen.queryByTestId('scheduler-banner-command')).toBeNull()
    expect(screen.queryByTestId('scheduler-banner-backup')).toBeNull()
  })

  it('renders nothing and asks nothing for the Getränkewart', () => {
    roles = ['getraenkewart']
    render(<SchedulerBanner />)

    expect(getSchedulerStatus).not.toHaveBeenCalled()
    expect(screen.queryByTestId('scheduler-banner')).toBeNull()
  })
})
