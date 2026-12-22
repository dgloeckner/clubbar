/**
 * The panel's sections, once, for every navigation surface (#782 follow-up).
 *
 * There are two navigations — `Sidebar` (fixed from 1100px, a drawer from 769px)
 * and `BottomTabBar` with its `MoreSheet` at the foot of a phone — and until this table existed each
 * kept its own literal
 * list. That is a silent failure mode rather than a duplication annoyance: the
 * self-registration inbox was added to the header list alone, so `/registrations`
 * was classified in `SECTION_ROLES`, routed, permitted, and simply **not
 * reachable on a phone at all**. Nothing failed; the entry was just nowhere.
 *
 * So the list lives here and the two surfaces render it. A section added below
 * appears on both, and `navSections.test.ts` asserts the property that the old
 * arrangement could not have: every classified section is reachable on every
 * surface that navigates.
 *
 * Three fields carry the differences the surfaces genuinely have:
 *
 * - `desktop` — `/profile` is false. The sidebar reaches it through the admin's
 *   name at its foot, so a nav entry would be a second door to the same page.
 * - `group` — the sidebar's heading the entry sits under (#1097). Dashboard and
 *   the profile stand alone; every other section names one, and
 *   `navSections.test.ts` fails when a section is added without one.
 * - `mobile` — `'primary'` is a tab in the bar, `'more'` is reached through the
 *   "Mehr" sheet only. The bar has room for a handful of icons; the sheet
 *   (`MoreSheet`, #1103) lists every section, grouped as the sidebar groups
 *   them — it renders `sidebarBlocks`, not a list of its own — and ends with
 *   the profile and sign-out.
 * - `shortLabelKey` — the bottom bar renders labels at 9px in a shared row, so
 *   the long German compounds get an abbreviation rather than an ellipsis in
 *   the middle of a word.
 *
 * Roles are applied by the surfaces through `permitsPath`, not stored here:
 * `SECTION_ROLES` is the one table that answers who may open what (ADR-0044),
 * and a second copy of that answer is exactly what this file exists to prevent.
 */

import type { ComponentType } from 'react'
import { NavCountBadge } from './NavCountBadge'
import { permitsPath } from '../../utils/adminRoles'
import type { AdminRole } from '../../api/generated/model/adminRole'
import type { IconProps } from '../icons/types'
import {
  AuditLogIcon,
  DatabaseIcon,
  MailIcon,
  HomeIcon,
  UsersIcon,
  UserPlusIcon,
  PackageIcon,
  BookIcon,
  ReceiptIcon,
  ChartIcon,
  SettingsIcon,
  UserIcon,
} from '../icons'

/** The sidebar's headings, in render order. */
export type NavGroup = 'masterData' | 'cash' | 'system'

export const NAV_GROUPS: { key: NavGroup; labelKey: string; id: string }[] = [
  { key: 'masterData', labelKey: 'nav.groups.masterData', id: 'master-data' },
  { key: 'cash', labelKey: 'nav.groups.cash', id: 'cash' },
  { key: 'system', labelKey: 'nav.groups.system', id: 'system' },
]

/** Where the bottom tab bar puts a section: a tab of its own, or behind More. */
export type MobilePlacement = 'primary' | 'more'

export interface NavSection {
  /** The section root. Sub-routes inherit it, here as in `SECTION_ROLES`. */
  path: string
  /** Translation key for the full label. */
  labelKey: string
  /** Translation key the bottom bar's primary row prefers, where one exists. */
  shortLabelKey?: string
  icon: ComponentType<IconProps>
  /** Rendered as `nav-<id>` in the header and `tab-<id>` in the bottom bar. */
  id: string
  /** Whether the header nav lists it — see `/profile` in the docblock. */
  desktop: boolean
  /** The sidebar heading it sits under; `null` stands alone (Dashboard, profile). */
  group: NavGroup | null
  mobile: MobilePlacement
  /**
   * The count worn by the icon. Only the registration inbox has one; the field
   * is a name rather than a number because the count is fetched by a hook and
   * this table is data.
   */
  badge?: 'pendingRegistrations'
}

export const NAV_SECTIONS: NavSection[] = [
  {
    path: '/dashboard',
    labelKey: 'nav.dashboard',
    icon: HomeIcon,
    id: 'dashboard',
    desktop: true,
    group: null,
    mobile: 'primary',
  },
  {
    path: '/members',
    labelKey: 'nav.members',
    icon: UsersIcon,
    id: 'members',
    desktop: true,
    group: 'masterData',
    mobile: 'primary',
  },
  {
    // A primary tab rather than a More entry, and the badge is the reason: the
    // inbox is work waiting on somebody, and a count nobody sees until they
    // open a menu is a count that does not do its job.
    path: '/registrations',
    labelKey: 'nav.registrations',
    shortLabelKey: 'nav.registrationsShort',
    icon: UserPlusIcon,
    id: 'registrations',
    desktop: true,
    group: 'masterData',
    mobile: 'primary',
    badge: 'pendingRegistrations',
  },
  {
    path: '/products',
    labelKey: 'nav.products',
    icon: PackageIcon,
    id: 'products',
    desktop: true,
    group: 'masterData',
    mobile: 'primary',
  },
  {
    path: '/journal',
    labelKey: 'nav.journal',
    shortLabelKey: 'nav.journalShort',
    icon: BookIcon,
    id: 'journal',
    desktop: true,
    group: 'cash',
    mobile: 'primary',
  },
  {
    path: '/settlements',
    labelKey: 'nav.settlements',
    icon: ReceiptIcon,
    id: 'settlements',
    desktop: true,
    group: 'cash',
    mobile: 'more',
  },
  {
    path: '/reports',
    labelKey: 'nav.reports',
    icon: ChartIcon,
    id: 'reports',
    desktop: true,
    group: 'cash',
    mobile: 'more',
  },
  {
    path: '/settings',
    labelKey: 'nav.settings',
    icon: SettingsIcon,
    id: 'settings',
    desktop: true,
    group: 'system',
    mobile: 'more',
  },
  {
    path: '/notifications',
    labelKey: 'nav.notifications',
    icon: MailIcon,
    id: 'notifications',
    desktop: true,
    group: 'system',
    mobile: 'more',
  },
  {
    path: '/backups',
    labelKey: 'nav.backups',
    icon: DatabaseIcon,
    id: 'backups',
    desktop: true,
    group: 'system',
    mobile: 'more',
  },
  {
    path: '/audit-log',
    labelKey: 'nav.auditLog',
    icon: AuditLogIcon,
    id: 'audit-log',
    desktop: true,
    group: 'system',
    mobile: 'more',
  },
  {
    path: '/profile',
    labelKey: 'nav.profile',
    icon: UserIcon,
    id: 'profile',
    desktop: false,
    group: null,
    mobile: 'more',
  },
]

/** The sections `roles` may open, in render order. */
export function permittedSections(roles: AdminRole[] | undefined): NavSection[] {
  return NAV_SECTIONS.filter((section) => permitsPath(roles ?? [], section.path))
}

/** The header nav's entries: everything permitted that the header lists. */
export function desktopSections(roles: AdminRole[] | undefined): NavSection[] {
  return permittedSections(roles).filter((section) => section.desktop)
}

/**
 * The sidebar's entries, in blocks: the ungrouped head first, then one block
 * per heading. A heading with nothing permitted under it is left out entirely —
 * a Getränkewart sees no "System" over an empty space.
 */
export function sidebarBlocks(
  roles: AdminRole[] | undefined
): { group: (typeof NAV_GROUPS)[number] | null; sections: NavSection[] }[] {
  const sections = desktopSections(roles)
  const blocks = [
    { group: null, sections: sections.filter((section) => section.group === null) },
    ...NAV_GROUPS.map((group) => ({
      group,
      sections: sections.filter((section) => section.group === group.key),
    })),
  ]
  return blocks.filter((block) => block.sections.length > 0)
}

/** The bottom bar's tabs. */
export function mobilePrimarySections(roles: AdminRole[] | undefined): NavSection[] {
  return permittedSections(roles).filter((section) => section.mobile === 'primary')
}

/** The sections a phone reaches through "Mehr" only — they have no tab. */
export function mobileMoreSections(roles: AdminRole[] | undefined): NavSection[] {
  return permittedSections(roles).filter((section) => section.mobile === 'more')
}

/**
 * The profile's entry. The sidebar reaches it through the admin's name and the
 * phone's sheet lists it after the groups, so both need it by name rather than
 * through a block.
 */
export const PROFILE_SECTION: NavSection = NAV_SECTIONS.find((section) => section.id === 'profile')!

/**
 * A section's icon, wearing its badge where it has one.
 *
 * Shared so both surfaces show the same count. The badge's test id deliberately
 * does not start with `nav-`: the E2E suite enumerates sections with
 * `[data-testid^="nav-"]`, and a badge nested inside an entry would be counted
 * as a section of its own.
 */
export function renderSectionIcon(
  section: NavSection,
  size: number,
  counts: { pendingRegistrations: number }
): React.ReactNode {
  const Icon = section.icon

  if (section.badge === 'pendingRegistrations') {
    return (
      <NavCountBadge count={counts.pendingRegistrations} testId="registrations-count-badge">
        <Icon size={size} />
      </NavCountBadge>
    )
  }

  return <Icon size={size} />
}
