/**
 * The scheduler is a prerequisite, not a suggestion (#405).
 *
 * The mail drain is the only thing that sends announcement emails, and until a
 * scheduled run has been observed, finalizing a direct debit is refused by the
 * API. A refusal at the moment the treasurer presses the button is a bad place
 * to learn that — so the same instructions ride along on every page from first
 * login until the first run lands.
 *
 * Read once per mount and never polled: the answer changes at most once in the
 * lifetime of an installation, and a banner that re-fetches on an interval
 * would put a request on every page for a state that is permanent afterwards.
 * A navigation remounts the layout, which is refresh enough.
 *
 * ### Who it renders for, and who is not asked (#677)
 *
 * `SCHEDULER_BANNER_ROLES` decides, and it decides *before the fetch* — a
 * session outside it makes no request at all. Until #677 this component asked
 * unconditionally against an `admin`-only route, which meant the two lesser
 * offices fired a guaranteed 403 on every page they opened, and the one office
 * the warning exists for could not load it: every settlement route is the
 * Kassenwart's, so the Kassenwart is exactly who the gate refuses.
 *
 * The Kassenwart now reads it. Their response is the redacted half — the
 * `verified` flag and the recommended interval, no `setup.cli_command` —
 * because the command names the server's document root and scheduling it is
 * not their job. So the banner has two bodies: the operator's, which is the
 * command to paste, and the office's, which says what is missing and that
 * whoever holds the server has to add it. Same warning, addressed to the
 * person who can act on it.
 *
 * The Getränkewart is left out deliberately: the gate blocks nothing they can
 * do, so the banner would be a warning about a refusal they will never meet.
 *
 * ### Two jobs, one box (#693)
 *
 * An installation needs two scheduled jobs and they are not equals. The drain
 * is a prerequisite — the API refuses a finalize without it. The nightly backup
 * blocks nothing, and that is precisely why it needs saying here: nothing else
 * will ever remind a club about it, and the epic's risk table names "the backup
 * cron is never added" as the thing most likely to go wrong. The installer
 * prints both commands side by side and then tells the operator this panel
 * "shows the same instructions until a run has been seen"; until now that was
 * true of one job.
 *
 * So each missing job gets its own notice, with its own heading, wording and
 * command — the backup one does not borrow the drain's "collections are
 * blocked", because nothing is. Since #1098 each is one line with a control
 * that shows its instructions, so a fresh installation — neither job
 * scheduled, the common case in the hour after an install — costs two lines
 * rather than a third of a phone screen.
 *
 * The backup half is `admin`-only and simply absent for any other office, so
 * the second notice cannot render for a Kassenwart — no role check of its own
 * is needed here, and adding one would put the rule in a second place.
 */

import { useEffect, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getScheduler } from '../../api/generated/scheduler/scheduler'
import type { SchedulerStatus } from '../../api/generated/model'
import { useAuth } from '../../context/AuthContext'
import { useLatestRequest } from '../../hooks/useLatestRequest'
import { holdsAnyRole, SCHEDULER_BANNER_ROLES } from '../../utils/adminRoles'
import { theme } from '../../styles/design-system'

export function SchedulerBanner() {
  const { t } = useTranslation()
  const { roles } = useAuth()
  const [status, setStatus] = useState<SchedulerStatus | null>(null)
  const request = useLatestRequest()

  const mayRead = holdsAnyRole(roles, SCHEDULER_BANNER_ROLES)

  useEffect(() => {
    if (!mayRead) {
      // Not "fetch and hide the result": an office outside the grant would get
      // a 403 whatever we did with it, and a request whose only possible
      // outcome is a refusal does not belong on every page load.
      setStatus(null)
      return
    }

    const signal = request.next()
    getScheduler()
      .getSchedulerStatus({ signal })
      .then((result) => {
        if (signal.aborted) return
        setStatus(result)
      })
      .catch(() => {
        // Silent. This banner reports a configuration gap; it must never
        // become one itself by showing an error of its own on every page.
      })
    return () => request.abort()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mayRead])

  const drainMissing = status?.verified === false
  // `configured` false means backups are deliberately off, which is a
  // legitimate state (ADR-0049 decision 2) and not something to nag about on
  // every page. An absent `backup` key means this reader is not the operator,
  // or the caller assembled no backup half at all.
  const backupMissing = status?.backup?.configured === true && status.backup.verified === false

  // Nothing while unknown, and nothing once both jobs have been seen — which is
  // the state every healthy installation is in forever after its first ticks.
  if (!status || (!drainMissing && !backupMissing)) {
    return null
  }

  const badge = theme.badges.warning
  const minutes = status.setup?.recommended_interval_minutes ?? 15
  // The command is what tells the two bodies apart. Its absence is the
  // server's answer to "who is asking", not a field that failed to load, so
  // it is also the honest signal that this reader cannot run the fix.
  const command = status.setup?.cli_command
  const commandStyle = {
    display: 'block' as const,
    marginTop: theme.spacing.sm,
    padding: `${theme.spacing.xs} ${theme.spacing.sm}`,
    background: theme.colors.bg.input,
    border: `1px solid ${theme.colors.border.light}`,
    borderRadius: theme.borderRadius.sm,
    fontFamily: theme.typography.fontFamily.mono,
    // The point of printing it is that it can be selected and pasted
    // whole; a long document-root path must wrap rather than hide.
    wordBreak: 'break-all' as const,
  }

  /*
    One line per missing job (#1098): a short statement and a control that
    shows today's instructions. Collapsed on every page load — the expanded
    state is deliberately not remembered. The box lives inside the scrolling
    content (MainLayout), so it scrolls away with the page.
  */
  return (
    <div
      data-testid="scheduler-banner"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: theme.spacing.xs,
        marginBottom: theme.spacing.md,
        fontSize: '13px',
      }}
    >
      {drainMissing && (
        <SchedulerNotice
          testId="scheduler-banner-drain"
          summary={t('scheduler.banner.drainSummary')}
          title={t('scheduler.banner.title')}
          border={badge.dot}
          background={badge.bg}
          color={badge.text}
        >
          <div data-testid="scheduler-banner-body">
            {command ? t('scheduler.banner.body', { minutes }) : t('scheduler.banner.bodyForOffice', { minutes })}
          </div>
          {command && (
            <code data-testid="scheduler-banner-command" style={commandStyle}>
              {command}
            </code>
          )}
          {status.setup?.drain_url && (
            <div style={{ marginTop: theme.spacing.xs }}>
              {t('scheduler.banner.urlFallback', { url: status.setup.drain_url })}
            </div>
          )}
        </SchedulerNotice>
      )}
      {backupMissing && (
        <SchedulerNotice
          testId="scheduler-banner-backup"
          summary={t('scheduler.banner.backupSummary')}
          title={t('scheduler.banner.backupTitle')}
          border={badge.dot}
          background={badge.bg}
          color={badge.text}
        >
          <div data-testid="scheduler-banner-backup-body">{t('scheduler.banner.backupBody')}</div>
          {status.backup?.cli_command && (
            <code data-testid="scheduler-banner-backup-command" style={commandStyle}>
              {status.backup.cli_command}
            </code>
          )}
          {status.backup?.trigger_url && (
            <div style={{ marginTop: theme.spacing.xs }}>
              {t('scheduler.banner.backupUrlFallback', { url: status.backup.trigger_url })}
            </div>
          )}
        </SchedulerNotice>
      )}
    </div>
  )
}

interface SchedulerNoticeProps {
  testId: string
  summary: string
  title: string
  border: string
  background: string
  color: string
  children: React.ReactNode
}

/**
 * One missing job: a single line collapsed, the instructions below it when
 * expanded. The heading keeps the warning colour; the instructions are in the
 * normal text colour, because a paragraph in orange is hard to read.
 */
function SchedulerNotice({ testId, summary, title, border, background, color, children }: SchedulerNoticeProps) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const bodyId = useId()

  return (
    <div
      data-testid={testId}
      style={{
        border: `1px solid ${border}`,
        background,
        borderRadius: theme.borderRadius.md,
        padding: `6px ${theme.spacing.md}`,
      }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', gap: '10px', minHeight: '24px', lineHeight: '18px', color }}>
        <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ flexShrink: 0, alignSelf: 'center' }}>
          <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
          <line x1="12" y1="9" x2="12" y2="13" />
          <line x1="12" y1="17" x2="12.01" y2="17" />
        </svg>
        {/* The toggle flows inline after the text, so a narrow screen wraps
            the line once instead of squeezing the text beside a button. */}
        <span data-testid={`${testId}-summary`} style={{ flex: 1, minWidth: 0 }}>
          <span style={{ fontWeight: open ? theme.typography.fontWeight.semibold : undefined, marginRight: '10px' }}>
            {open ? title : summary}
          </span>
          <button
            type="button"
            data-testid={`${testId}-toggle`}
            aria-expanded={open}
            aria-controls={bodyId}
            onClick={() => setOpen((v) => !v)}
            style={{
              display: 'inline',
              background: 'transparent',
              border: 'none',
              padding: 0,
              color: theme.colors.semantic.primary,
              textDecoration: 'underline',
              textUnderlineOffset: '2px',
              font: 'inherit',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {open ? t('scheduler.banner.hideInstructions') : t('scheduler.banner.showInstructions')}
          </button>
        </span>
      </div>
      {open && (
        <div id={bodyId} style={{ color: theme.colors.text.primary, padding: `${theme.spacing.xs} 0 ${theme.spacing.xs} 24px` }}>
          {children}
        </div>
      )}
    </div>
  )
}
