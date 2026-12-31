/**
 * TerminalsTab Component
 * Terminal devices list with toggle for active/inactive status and action buttons
 */

import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { theme, formatDateTime } from '../../styles/design-system'
import { Toggle } from '../common/Toggle'
import { Badge } from '../common/Badge'
import { Tooltip } from '../common/Tooltip'
import { TerminalLifecycleBadge, type TokenLifecycleBadgeState } from './TerminalLifecycleBadge'
import { TerminalAnomalyPanel } from './TerminalAnomalyPanel'
import { TerminalVersionCell } from './TerminalVersionCell'
import { useBreakpoint } from '../../hooks/useBreakpoint'
import type { Terminal as GeneratedTerminal } from '../../api/generated/model'

// Required fields that are always present in the API response
type Terminal = GeneratedTerminal & { id: string; name: string; is_active: boolean }

export interface TerminalsTabProps {
  terminals: Terminal[]
  loading: boolean
  onCreateTerminal: () => void
  onEditTerminal: (terminal: Terminal) => void
  onRotateToken: (id: string) => void
  onRevokeAccess: (id: string) => void
  onDeactivateTerminal: (id: string) => void
  onReactivateTerminal: (id: string) => void
  /** Fired after an anomaly is acknowledged, so the caller can refresh its counts (ADR-0041 §4). */
  onAnomalyAcknowledged?: () => void
}

function EditIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
      <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
    </svg>
  )
}

function RotateTokenIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <path d="M21 2l-2 2m-7.61 7.61a5.5 5.5 0 1 1-7.778 7.778 5.5 5.5 0 0 1 7.777-7.777zm0 0L15.5 7.5m0 0l3 3L22 7l-3-3m-3.5 3.5L19 4" />
    </svg>
  )
}

function RevokeIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
      <circle cx="12" cy="12" r="10" />
      <line x1="4.93" y1="4.93" x2="19.07" y2="19.07" />
    </svg>
  )
}

/**
 * Terminal tokens expire (#106). A terminal whose token has run out stops
 * syncing until an admin rotates it, so the table has to say so before that
 * happens — an expiry date alone is something nobody reads until the bar is
 * already offline.
 *
 * The thresholds are the server's, not this table's (#395): the tier is the
 * `lifecycle_state` the response carries, on the same 90/30/7 days as the IBAN
 * encryption key, computed as the response is built — there is no cron on
 * shared hosting (ADR-0031).
 */
type TokenExpiryState = 'none' | 'valid' | TokenLifecycleBadgeState

function tokenExpiryState(terminal: Terminal): TokenExpiryState {
  if (!terminal.token_expires_at) return 'none'

  switch (terminal.lifecycle_state) {
    case 'info':
    case 'warning':
    case 'critical':
    case 'expired':
      return terminal.lifecycle_state
    default:
      return 'valid'
  }
}

const actionButtonStyle: React.CSSProperties = {
  width: '32px',
  height: '32px',
  borderRadius: '8px',
  border: 'none',
  background: 'transparent',
  color: theme.colors.text.secondary,
  cursor: 'pointer',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  transition: `all ${theme.transitions.default}`,
}

function TokenExpiry({ terminal }: { terminal: Terminal }) {
  const { t } = useTranslation()
  const state = tokenExpiryState(terminal)
  const testId = `settings-terminal-token-expiry-${terminal.id}`

  // The state is published as an attribute as well as a badge: the badge text
  // is translated, so tests and tooling need something stable to read.
  if (state === 'none') {
    // No token outstanding — access was revoked, or none was ever issued.
    return (
      <span data-testid={testId} data-token-expiry-state={state} style={{ color: theme.colors.text.muted }}>
        {t('settings.tokenNone')}
      </span>
    )
  }

  const daysLeft = terminal.days_until_expiry

  return (
    <span
      data-testid={testId}
      data-token-expiry-state={state}
      style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: theme.spacing.sm }}
    >
      {state !== 'valid' && (
        <TerminalLifecycleBadge lifecycle={state} testId={`settings-terminal-token-expiry-badge-${terminal.id}`} />
      )}
      {formatDateTime(terminal.token_expires_at!)}
      {/* How long is left, beside the date it is computed from. The date is
          what gets written into a calendar; the count is what gets read. */}
      {daysLeft !== null && daysLeft !== undefined && daysLeft >= 0 && (
        <span
          data-testid={`settings-terminal-token-days-left-${terminal.id}`}
          style={{ color: DAYS_LEFT_COLOR[state] ?? theme.colors.text.muted, fontSize: theme.typography.fontSize.xs }}
        >
          ({t('settings.credentials.daysLeft', { count: daysLeft })})
        </span>
      )}
      <PendingRotationMarker terminal={terminal} />
    </span>
  )
}

/** A healthy token's count is a footnote; from the first warning tier on it takes the tier's colour. */
const DAYS_LEFT_COLOR: Partial<Record<TokenExpiryState, string>> = {
  valid: theme.colors.text.muted,
  info: theme.colors.text.secondary,
  warning: theme.colors.semantic.warning,
  critical: theme.colors.semantic.danger,
  expired: theme.colors.semantic.danger,
}

/**
 * A rotation that has been started and not finished (#395, UC-A54).
 *
 * Rotation is *overlap* rotation: the new token is staged alongside the one in
 * the field, and the terminal promotes it the first time it is used. Until
 * somebody walks over and types it in, both work — and without this marker
 * nothing on screen says a token is still waiting in a drawer. It used to be
 * shown on a second list of the same terminals under Keys; there is one list
 * now, and this is the one thing that list knew that this table did not.
 */
function PendingRotationMarker({ terminal }: { terminal: Terminal }) {
  const { t } = useTranslation()

  if (terminal.has_pending_token !== true) return null

  return (
    <Tooltip content={t('settings.tokenPendingHint')}>
      <span>
        <Badge
          label={t('settings.tokenPending')}
          variant="info"
          showDot={false}
          testId={`settings-terminal-token-pending-${terminal.id}`}
        />
      </span>
    </Tooltip>
  )
}

/**
 * A terminal whose credential looks like it is on more than one device
 * (ADR-0041).
 *
 * Sits next to the token-expiry badge because it answers the same question from
 * the other direction: not "is this credential about to lapse" but "is somebody
 * else already using it". Nothing has been blocked — the detector only ever
 * alerts — so this is a marker, not a status change, and the terminal reads as
 * active because it still is.
 *
 * Silent for a terminal with nothing open, which is almost all of them almost
 * all of the time.
 *
 * Clickable: before this it was purely informational, so an open anomaly
 * could only be cleared by calling the API directly — a banner nobody can
 * dismiss is a banner that gets ignored (ADR-0041 §4). `onSelect` opens
 * {@link TerminalAnomalyPanel} with the detail behind the count.
 */
function AnomalyMarker({ terminal, onSelect }: { terminal: Terminal; onSelect: (terminal: Terminal) => void }) {
  const { t } = useTranslation()

  if (!terminal.has_open_anomaly) return null

  return (
    <Tooltip content={t('settings.terminalAnomalyHint')}>
      <button
        type="button"
        onClick={() => onSelect(terminal)}
        data-testid={`settings-terminal-anomaly-${terminal.id}`}
        data-anomaly-count={terminal.open_anomaly_count ?? 0}
        style={{ background: 'none', border: 'none', padding: 0, margin: 0, cursor: 'pointer' }}
      >
        <Badge label={t('settings.terminalAnomaly')} variant="danger" />
      </button>
    </Tooltip>
  )
}

export function TerminalsTab({
  terminals,
  loading,
  onCreateTerminal,
  onEditTerminal,
  onRotateToken,
  onRevokeAccess,
  onDeactivateTerminal,
  onReactivateTerminal,
  onAnomalyAcknowledged,
}: TerminalsTabProps) {
  const { t } = useTranslation()
  const breakpoint = useBreakpoint()
  const isMobile = breakpoint === 'smallMobile' || breakpoint === 'mobile'
  const [anomalyTerminal, setAnomalyTerminal] = useState<Terminal | null>(null)

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: theme.spacing.xl }}>
        {t('common.loading')}
      </div>
    )
  }

  return (
    <div>
      {/* Section Header with Count Badge */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginBottom: theme.spacing.lg,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: theme.spacing.md }}>
          <h2 style={{ margin: 0, fontSize: theme.typography.fontSize.lg }}>{t('settings.terminals')}</h2>
          <Badge label={`${terminals.length}`} variant="info" showDot={false} testId="settings-terminals-count-badge" />
        </div>

        {/* Create Terminal Button */}
        <button
          data-testid="settings-terminal-create-button"
          onClick={onCreateTerminal}
          style={{
            padding: `${theme.spacing.md} ${theme.spacing.lg}`,
            background: theme.colors.semantic.primary,
            color: 'white',
            border: 'none',
            borderRadius: theme.borderRadius.md,
            fontSize: theme.typography.fontSize.sm,
            fontWeight: theme.typography.fontWeight.semibold,
            cursor: 'pointer',
            transition: `all ${theme.transitions.default}`,
          }}
          onMouseEnter={(e) => {
            e.currentTarget.style.background = 'rgb(37, 99, 235)'
          }}
          onMouseLeave={(e) => {
            e.currentTarget.style.background = theme.colors.semantic.primary
          }}
        >
          + {t('settings.createTerminal')}
        </button>
      </div>

      {terminals.length === 0 ? (
        <div style={{ textAlign: 'center', padding: theme.spacing.xl, color: theme.colors.text.secondary }}>
          {t('settings.noTerminals')}
        </div>
      ) : isMobile ? (
        /* Mobile Card View */
        <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {terminals.map((terminal) => (
            <div
              key={terminal.id}
              data-testid={`settings-terminal-row-${terminal.id}`}
              data-has-pending-token={terminal.has_pending_token === true}
              style={{
                background: theme.mobileCard.bg,
                border: `1px solid ${theme.mobileCard.border}`,
                borderRadius: '10px',
                padding: '14px',
                opacity: terminal.is_active ? 1 : 0.5,
                transition: `opacity ${theme.transitions.default}`,
              }}
            >
              {/* Top row: Toggle + Name + Device ID */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px' }}>
                <Tooltip content={t('settings.deactivateToggleHint')} position="right">
                  <Toggle
                    isEnabled={terminal.is_active}
                    onChange={(enabled) => {
                      if (enabled) {
                        onReactivateTerminal(terminal.id)
                      } else {
                        onDeactivateTerminal(terminal.id)
                      }
                    }}
                    testId={`settings-terminal-toggle-${terminal.id}`}
                  />
                </Tooltip>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}
                  >
                    <div
                      data-testid={`settings-terminal-name-${terminal.id}`}
                      style={{ fontWeight: 600, fontSize: '14px', color: theme.colors.text.primary }}
                    >
                      {terminal.name}
                    </div>
                    <AnomalyMarker terminal={terminal} onSelect={setAnomalyTerminal} />
                  </div>
                  <code
                    data-testid={`settings-terminal-device-id-${terminal.id}`}
                    style={{
                      fontSize: '11px',
                      color: theme.colors.text.muted,
                      background: theme.colors.bg.tertiary,
                      padding: '1px 6px',
                      borderRadius: '4px',
                    }}
                  >
                    {terminal.device_id}
                  </code>
                </div>
              </div>

              {/* Info row: Last Sync + Last Transaction — label stacked above value so a
                  long date never has to wrap mid-value inside a narrow column. */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  columnGap: '12px',
                  rowGap: '8px',
                  marginBottom: '10px',
                  fontSize: '12px',
                  color: theme.colors.text.secondary,
                }}
              >
                <div>
                  <div style={{ color: theme.colors.text.muted, marginBottom: '2px' }}>{t('settings.lastSync')}</div>
                  <div data-testid={`settings-terminal-last-sync-${terminal.id}`}>
                    {terminal.last_sync_at ? formatDateTime(terminal.last_sync_at) : t('dates.never')}
                  </div>
                </div>
                <div>
                  <div style={{ color: theme.colors.text.muted, marginBottom: '2px' }}>{t('settings.lastTransaction')}</div>
                  <div data-testid={`settings-terminal-last-transaction-${terminal.id}`}>
                    {terminal.last_transaction_at ? formatDateTime(terminal.last_transaction_at) : t('dates.never')}
                  </div>
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ color: theme.colors.text.muted, marginBottom: '2px' }}>{t('settings.tokenExpires')}</div>
                  <TokenExpiry terminal={terminal} />
                </div>
                <div style={{ gridColumn: '1 / -1' }}>
                  <div style={{ color: theme.colors.text.muted, marginBottom: '2px' }}>{t('settings.terminalVersion')}</div>
                  <TerminalVersionCell terminal={terminal} testId={`settings-terminal-version-${terminal.id}`} />
                </div>
              </div>

              {/* Actions row */}
              <div style={{ display: 'flex', gap: '6px', justifyContent: 'flex-end' }}>
                <button
                  data-testid={`settings-terminal-edit-button-${terminal.id}`}
                  onClick={() => onEditTerminal(terminal)}
                  style={{
                    ...actionButtonStyle,
                    background: theme.badges.info.bg,
                    color: theme.colors.semantic.primary,
                  }}
                >
                  <EditIcon />
                </button>
                <button
                  data-testid={`settings-terminal-rotate-token-button-${terminal.id}`}
                  onClick={() => onRotateToken(terminal.id)}
                  style={{
                    ...actionButtonStyle,
                    background: 'rgba(249, 115, 22, 0.1)',
                    color: 'rgb(249, 115, 22)',
                  }}
                >
                  <RotateTokenIcon />
                </button>
                <button
                  data-testid={`settings-terminal-revoke-button-${terminal.id}`}
                  onClick={() => onRevokeAccess(terminal.id)}
                  style={{
                    ...actionButtonStyle,
                    background: theme.badges.danger.bg,
                    color: 'rgb(239, 68, 68)',
                  }}
                >
                  <RevokeIcon />
                </button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* Desktop Table View */
        <div
          style={{
            overflowX: 'auto',
            border: `1px solid ${theme.colors.border.light}`,
            borderRadius: theme.borderRadius.md,
          }}
        >
          <table
            data-testid="settings-terminals-table"
            style={{
              width: '100%',
              borderCollapse: 'collapse',
              fontSize: theme.typography.fontSize.sm,
            }}
          >
            <thead>
              <tr style={{ background: theme.colors.bg.tertiary }}>
                <th
                  style={{
                    padding: theme.spacing.md,
                    textAlign: 'left',
                    borderBottom: `1px solid ${theme.colors.border.light}`,
                    fontWeight: theme.typography.fontWeight.semibold,
                  }}
                >
                  {t('settings.terminalName')}
                </th>
                <th
                  style={{
                    padding: theme.spacing.md,
                    textAlign: 'left',
                    borderBottom: `1px solid ${theme.colors.border.light}`,
                    fontWeight: theme.typography.fontWeight.semibold,
                  }}
                >
                  {t('settings.lastSync')}
                </th>
                <th
                  style={{
                    padding: theme.spacing.md,
                    textAlign: 'left',
                    borderBottom: `1px solid ${theme.colors.border.light}`,
                    fontWeight: theme.typography.fontWeight.semibold,
                  }}
                >
                  {t('settings.lastTransaction')}
                </th>
                <th
                  style={{
                    padding: theme.spacing.md,
                    textAlign: 'left',
                    borderBottom: `1px solid ${theme.colors.border.light}`,
                    fontWeight: theme.typography.fontWeight.semibold,
                  }}
                >
                  {t('settings.tokenExpires')}
                </th>
                <th
                  style={{
                    padding: theme.spacing.md,
                    textAlign: 'left',
                    borderBottom: `1px solid ${theme.colors.border.light}`,
                    fontWeight: theme.typography.fontWeight.semibold,
                  }}
                >
                  {t('settings.terminalVersion')}
                </th>
                <th
                  style={{
                    padding: theme.spacing.md,
                    textAlign: 'center',
                    borderBottom: `1px solid ${theme.colors.border.light}`,
                    fontWeight: theme.typography.fontWeight.semibold,
                  }}
                >
                  {t('common.actions')}
                </th>
              </tr>
            </thead>
            <tbody>
              {terminals.map((terminal) => (
                <tr
                  key={terminal.id}
                  data-testid={`settings-terminal-row-${terminal.id}`}
              data-has-pending-token={terminal.has_pending_token === true}
                  style={{
                    borderBottom: `1px solid ${theme.colors.border.light}`,
                    opacity: terminal.is_active ? 1 : 0.5,
                    transition: `opacity ${theme.transitions.default}`,
                  }}
                >
                  {/* Terminal: toggle, name, and the device id under it — a
                      column of its own for the id pushed the actions out of
                      view on a tablet. */}
                  <td style={{ padding: theme.spacing.md }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: theme.spacing.md }}>
                      <Tooltip content={t('settings.deactivateToggleHint')} position="right">
                        <Toggle
                          isEnabled={terminal.is_active}
                          onChange={(enabled) => {
                            if (enabled) {
                              onReactivateTerminal(terminal.id)
                            } else {
                              onDeactivateTerminal(terminal.id)
                            }
                          }}
                          testId={`settings-terminal-toggle-${terminal.id}`}
                        />
                      </Tooltip>
                      <div style={{ minWidth: '120px', overflowWrap: 'break-word' }}>
                        <div data-testid={`settings-terminal-name-${terminal.id}`}>{terminal.name}</div>
                        <code
                          data-testid={`settings-terminal-device-id-${terminal.id}`}
                          title={t('settings.deviceId')}
                          style={{ fontSize: theme.typography.fontSize.xs, color: theme.colors.text.secondary }}
                        >
                          {terminal.device_id}
                        </code>
                      </div>
                      <AnomalyMarker terminal={terminal} onSelect={setAnomalyTerminal} />
                    </div>
                  </td>

                  {/* Last Sync */}
                  <td
                    style={{
                      padding: theme.spacing.md,
                      color: theme.colors.text.secondary,
                      fontSize: theme.typography.fontSize.xs,
                    }}
                    data-testid={`settings-terminal-last-sync-${terminal.id}`}
                  >
                    {terminal.last_sync_at ? formatDateTime(terminal.last_sync_at) : t('dates.never')}
                  </td>

                  {/* Last Transaction */}
                  <td
                    style={{
                      padding: theme.spacing.md,
                      color: theme.colors.text.secondary,
                      fontSize: theme.typography.fontSize.xs,
                    }}
                    data-testid={`settings-terminal-last-transaction-${terminal.id}`}
                  >
                    {terminal.last_transaction_at ? formatDateTime(terminal.last_transaction_at) : t('dates.never')}
                  </td>

                  {/* Token expiry (#106) */}
                  <td
                    style={{
                      padding: theme.spacing.md,
                      color: theme.colors.text.secondary,
                      fontSize: theme.typography.fontSize.xs,
                    }}
                  >
                    <TokenExpiry terminal={terminal} />
                  </td>

                  {/* What the terminal reports running (ADR-0054) */}
                  <td
                    style={{
                      padding: theme.spacing.md,
                      color: theme.colors.text.secondary,
                      fontSize: theme.typography.fontSize.xs,
                    }}
                  >
                    <TerminalVersionCell terminal={terminal} testId={`settings-terminal-version-${terminal.id}`} />
                  </td>

                  {/* Actions */}
                  <td style={{ padding: theme.spacing.md, textAlign: 'center' }}>
                    <div style={{ display: 'flex', gap: theme.spacing.sm, justifyContent: 'center', alignItems: 'center' }}>
                      {/* Edit Button */}
                      <Tooltip content={t('common.edit')} position="top">
                        <button
                          data-testid={`settings-terminal-edit-button-${terminal.id}`}
                          onClick={() => onEditTerminal(terminal)}
                          style={actionButtonStyle}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = theme.activeTint.primaryStrong
                            e.currentTarget.style.color = theme.colors.semantic.primary
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'transparent'
                            e.currentTarget.style.color = theme.colors.text.secondary
                          }}
                        >
                          <EditIcon />
                        </button>
                      </Tooltip>

                      {/* Rotate Token Button */}
                      <Tooltip content={t('settings.rotateToken')} position="top">
                        <button
                          data-testid={`settings-terminal-rotate-token-button-${terminal.id}`}
                          onClick={() => onRotateToken(terminal.id)}
                          style={actionButtonStyle}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = 'rgba(249, 115, 22, 0.2)'
                            e.currentTarget.style.color = 'rgb(249, 115, 22)'
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'transparent'
                            e.currentTarget.style.color = theme.colors.text.secondary
                          }}
                        >
                          <RotateTokenIcon />
                        </button>
                      </Tooltip>

                      {/* Revoke Access Button */}
                      <Tooltip content={t('settings.revokeAccessHint')} position="top">
                        <button
                          data-testid={`settings-terminal-revoke-button-${terminal.id}`}
                          onClick={() => onRevokeAccess(terminal.id)}
                          style={actionButtonStyle}
                          onMouseEnter={(e) => {
                            e.currentTarget.style.background = theme.badges.danger.strong
                            e.currentTarget.style.color = 'rgb(239, 68, 68)'
                          }}
                          onMouseLeave={(e) => {
                            e.currentTarget.style.background = 'transparent'
                            e.currentTarget.style.color = theme.colors.text.secondary
                          }}
                        >
                          <RevokeIcon />
                        </button>
                      </Tooltip>

                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <TerminalAnomalyPanel
        isOpen={anomalyTerminal !== null}
        terminalId={anomalyTerminal?.id ?? ''}
        terminalName={anomalyTerminal?.name ?? ''}
        onClose={() => setAnomalyTerminal(null)}
        onAcknowledged={() => onAnomalyAcknowledged?.()}
      />
    </div>
  )
}
