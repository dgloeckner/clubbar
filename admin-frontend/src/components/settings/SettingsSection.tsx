/**
 * One section of a Settings tab.
 *
 * A tab carries one or more sections (`SETTINGS_TABS`), and which of them a
 * caller sees is decided per section (`SETTINGS_SECTION_ROLES`). This wrapper
 * is what makes a section a thing the page can point at: `id` is the section's
 * key in that table, published as `settings-section-<id>`, and the unit suite
 * reads the ids off `SettingsPage.tsx` to check that the page and the table
 * still describe the same set.
 *
 * It also draws the rule between two sections sharing a tab. That is done in
 * CSS rather than with a `first` prop, because which section comes first
 * depends on the caller's roles: a Kassenwart's Payments tab starts with
 * Limits, an admin's with the SEPA form.
 *
 * `title` is for a section whose panel has no heading of its own — the forms
 * that were each alone on a tab until the tabs were grouped. A panel that
 * already introduces itself (the self-check, the key list) passes none.
 *
 * Test IDs: `settings-section-<id>`, `settings-section-title-<id>`.
 */

import type { ReactNode } from 'react'
import { theme } from '../../styles/design-system'

export interface SettingsSectionProps {
  /** The section's key in `SETTINGS_SECTION_ROLES`. */
  id: string
  title?: string
  children: ReactNode
}

const SEPARATOR_CSS = `
  .settings-section + .settings-section {
    margin-top: ${theme.spacing.xl};
    padding-top: ${theme.spacing.xl};
    border-top: 1px solid ${theme.colors.border.light};
  }
`

export function SettingsSection({ id, title, children }: SettingsSectionProps) {
  return (
    <section className="settings-section" data-testid={`settings-section-${id}`}>
      <style>{SEPARATOR_CSS}</style>
      {title && (
        <h2
          data-testid={`settings-section-title-${id}`}
          style={{
            margin: `0 0 ${theme.spacing.lg}`,
            fontSize: theme.typography.fontSize.lg,
            color: theme.colors.text.primary,
          }}
        >
          {title}
        </h2>
      )}
      {children}
    </section>
  )
}
