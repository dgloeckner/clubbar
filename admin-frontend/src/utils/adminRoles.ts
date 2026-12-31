/**
 * Which sections of the panel each admin role may open (ADR-0044, #516).
 *
 * The client half of the backend's `RouteRoleMap`, and deliberately a
 * *separate* table rather than a copy of it: the server maps API routes, this
 * maps SPA sections, and one page fans out to several endpoints. Hiding
 * navigation is not enforcement — the server refuses independently on every
 * request — so what this table has to get right is that a role is never shown
 * a door that answers 403 behind it.
 *
 * Two rules, both inherited from the server side:
 *
 * 1. **Default-deny.** A path with no entry is `admin`-only, so a section
 *    added without a classification is invisible to the lesser roles until
 *    somebody grants it in a diff a reviewer sees.
 * 2. **Grants are additive.** Holding several roles is the union of them;
 *    there are no deny rules.
 *
 * `/settings` was `admin`-only for exactly this reason: the page is one screen
 * carrying mail configuration, terminal tokens, encryption keys and admin
 * accounts, all `admin`-only on the server, so opening the section would have
 * shown a Kassenwart six doors that answer 403. Splitting the treasurer's slice
 * out was called a page change rather than a grant change, and ADR-0047 made
 * it due: the club's credit ceiling is the Kassenwart's own setting.
 *
 * That split is {@link SETTINGS_SECTION_ROLES} below. The section is TREASURY now,
 * and the boundary moved one level down rather than disappearing — same two
 * rules, in a table one screen further in.
 */

import { AdminRole } from '../api/generated/model/adminRole'

const ADMIN_ONLY: AdminRole[] = ['admin']
const TREASURY: AdminRole[] = ['admin', 'kassenwart']
const BAR: AdminRole[] = ['admin', 'getraenkewart']
const EVERY_ROLE: AdminRole[] = ['admin', 'kassenwart', 'getraenkewart']

/** Every role this build knows, in the canonical order the API reports them. */
const KNOWN_ROLES: AdminRole[] = EVERY_ROLE

/**
 * Section path → the roles that may open it. Sub-routes inherit their parent
 * (`/members/excluded` is a tab of Members), so only section roots appear.
 */
export const SECTION_ROLES: Record<string, AdminRole[]> = {
  '/dashboard': TREASURY,
  '/members': TREASURY,
  // The self-registration inbox (#782, ADR-0052). Member management arriving by
  // a different door: the same names, birth dates and bank details as
  // `/members`, so the same office, and the Getränkewart is outside it for the
  // same reason. Matches `RouteRoleMap`'s `/api/admin/registrations/*`.
  '/registrations': TREASURY,
  '/products': BAR,
  '/journal': TREASURY,
  '/settlements': TREASURY,
  // Takings and single bookings (UC-A50), matching the route's grant. The
  // Getränkewart's own statistics are a later, separate decision (ADR-0044).
  '/reports': TREASURY,
  '/notifications': TREASURY,
  '/settings': TREASURY,
  // An archive carries the audit log, every admin's TOTP ciphertext and the
  // database password (#693, ADR-0049) — the same custody boundary that decides
  // who holds the private key.
  '/backups': ADMIN_ONLY,
  '/audit-log': ADMIN_ONLY,
  '/profile': EVERY_ROLE,
}

/**
 * Who the scheduler banner is for (#677).
 *
 * Not a section — the banner is layout, and it is above the page on every
 * route rather than behind a nav entry — so it is not in `SECTION_ROLES` and
 * deliberately not keyed on a path. It is here because it is the same
 * question: which offices may see this surface, and therefore which offices
 * fetch for it.
 *
 * `TREASURY`, matching the route's grant. The Kassenwart is the whole point:
 * finalizing a direct debit is refused until a drain run has been observed,
 * and learning that when the button refuses is too late. The Getränkewart is
 * left out on purpose rather than by oversight — the gate never blocks
 * anything they can do, and including them would put a request that can only
 * answer 403 on every page they open.
 */
export const SCHEDULER_BANNER_ROLES: AdminRole[] = TREASURY

/** Whether `held` includes any of `allowed`. Grants are additive, so: any. */
export function holdsAnyRole(held: AdminRole[], allowed: AdminRole[]): boolean {
  return held.some((role) => allowed.includes(role))
}

/**
 * Settings section → the roles that may see it (ADR-0047, #562).
 *
 * The second half of opening `/settings` to the treasury. `SECTION_ROLES` says
 * who reaches the page; this says what they find on it, under the same rules:
 * **default-deny**, so a section added without an entry is invisible until
 * somebody grants it in a diff a reviewer sees, and **additive**, so holding
 * several roles is the union.
 *
 * A *section* is one self-contained panel — the SEPA form, the limits form, the
 * key list. Until the tabs were regrouped by topic each section was a tab of
 * its own and this table was keyed by tab; the keys are the same ones, so the
 * grants did not move when the tabs did. {@link SETTINGS_TABS} is the grouping
 * laid over it, and it grants nothing.
 *
 * The Kassenwart gets Limits alone. SEPA is the near miss worth naming:
 * `GET /sepa-config` is TREASURY, but `PATCH` is `admin`-only, so showing that
 * section means building a read-only mode for it — a non-goal of the epic
 * rather than something half-done here. It is also why the two share a tab
 * without sharing a grant: the treasurer opens Payments and finds Limits.
 *
 * Keys are the `data-testid` suffixes the page renders
 * (`settings-section-<key>`), which is what lets a unit test check that the
 * two lists still describe the same set of sections.
 */
export const SETTINGS_SECTION_ROLES: Record<string, AdminRole[]> = {
  terminals: ADMIN_ONLY,
  instance: ADMIN_ONLY,
  // The poster secret and the switch that depends on it (ADR-0052, UC-A69).
  // `[ADMIN]` on every route behind it; it was a block inside `credentials`
  // before it had a key of its own, so this is the same grant, stated.
  'self-registration': ADMIN_ONLY,
  sepa: ADMIN_ONLY,
  limits: TREASURY,
  mail: ADMIN_ONLY,
  'admin-users': ADMIN_ONLY,
  security: ADMIN_ONLY,
  credentials: ADMIN_ONLY,
}

/**
 * The Settings tabs, in render order, and the sections each one carries.
 *
 * Grouped by what an admin is trying to do rather than by the order the
 * sections were built in: eight tabs in a row had put the self-registration
 * switch under "Keys" and listed the terminals on two different tabs.
 *
 * A tab is a heading, not a grant. It is shown when the caller may see at
 * least one of its sections and it shows only those — so nothing here can
 * widen what {@link SETTINGS_SECTION_ROLES} says. The ids are the URL
 * (`/settings/<id>`) and the `settings-tab-<id>` test ids.
 */
export const SETTINGS_TABS: { id: string; sections: string[] }[] = [
  // First because it is the only tab with live state: the page an admin opens
  // to see whether the till in the kitchen has synced.
  { id: 'terminals', sections: ['terminals'] },
  { id: 'club', sections: ['instance', 'self-registration'] },
  { id: 'payments', sections: ['sepa', 'limits'] },
  { id: 'mail', sections: ['mail'] },
  { id: 'admin-users', sections: ['admin-users'] },
  { id: 'security', sections: ['security', 'credentials'] },
]

/** Whether `held` may see one Settings section — false for one with no entry. */
export function maySeeSettingsSection(held: AdminRole[], section: string): boolean {
  const allowed = SETTINGS_SECTION_ROLES[section]

  return allowed ? held.some((role) => allowed.includes(role)) : false
}

/** The sections of one tab that `held` may see, in the order the tab renders them. */
export function settingsSectionsFor(held: AdminRole[], tab: string): string[] {
  const sections = SETTINGS_TABS.find((entry) => entry.id === tab)?.sections ?? []

  return sections.filter((section) => maySeeSettingsSection(held, section))
}

/** The Settings tabs with something in them for `held`, in render order. */
export function settingsTabsFor(held: AdminRole[]): string[] {
  return SETTINGS_TABS.filter((tab) => settingsSectionsFor(held, tab.id).length > 0).map((tab) => tab.id)
}

/**
 * The tab a caller lands on: the first one they may actually open, rather than
 * a hardcoded default that answers 403 for everybody but `admin`.
 */
export function firstSettingsTab(held: AdminRole[]): string | undefined {
  return settingsTabsFor(held)[0]
}

/** The tab a section sits on — what a link to that section has to name. */
export function settingsTabOf(section: string): string | undefined {
  return SETTINGS_TABS.find((tab) => tab.sections.includes(section))?.id
}

/** The path that opens Settings on the tab carrying `section`. */
export function settingsPathFor(section: string): string {
  const tab = settingsTabOf(section)

  return tab ? `/settings/${tab}` : '/settings'
}

/**
 * Where each role lands when it arrives at `/` or at a page it may not open.
 * Ordered by preference; the first entry the caller may actually open wins.
 */
const LANDING_CANDIDATES = ['/dashboard', '/products', '/profile']

/**
 * The roles in an API payload, keeping only what this build understands.
 *
 * A role name a newer server invented grants nothing here rather than being
 * carried around as a string no comparison matches.
 */
export function parseRoles(value: unknown): AdminRole[] {
  if (!Array.isArray(value)) return []

  return KNOWN_ROLES.filter((role) => value.includes(role))
}

/** The roles allowed on a path — `admin` alone when it has no entry. */
export function rolesForPath(pathname: string): AdminRole[] {
  const section = Object.keys(SECTION_ROLES).find(
    (path) => pathname === path || pathname.startsWith(`${path}/`)
  )

  return section ? SECTION_ROLES[section] : ADMIN_ONLY
}

/**
 * Apply one checkbox click to a role set, keeping it a valid combination.
 *
 * Admin-exclusivity (CONTEXT.md's Role entry): a role set is either `admin`
 * alone, or a non-empty combination of the two lesser roles. Checking `admin`
 * therefore replaces whatever lesser roles were selected, and checking a
 * lesser role drops `admin` if it was set — there is no state a sequence of
 * clicks can reach that mixes the two.
 */
export function toggleRole(current: AdminRole[], role: AdminRole): AdminRole[] {
  if (role === 'admin') {
    return current.includes('admin') ? [] : ['admin']
  }

  const withoutAdmin = current.filter((r) => r !== 'admin')

  return withoutAdmin.includes(role)
    ? withoutAdmin.filter((r) => r !== role)
    : [...withoutAdmin, role]
}

/** Whether two role sets are the same, regardless of order. */
export function sameRoleSet(a: AdminRole[], b: AdminRole[]): boolean {
  if (a.length !== b.length) return false

  const sorted = (roles: AdminRole[]) => [...roles].sort()

  return sorted(a).every((role, i) => role === sorted(b)[i])
}

/** Whether an account holding `held` may open `pathname`. */
export function permitsPath(held: AdminRole[], pathname: string): boolean {
  return holdsAnyRole(held, rolesForPath(pathname))
}

/**
 * The page to open for a caller holding `held`.
 *
 * An account holding no role reaches nothing, so there is no page to send it
 * to: it gets the first candidate, whose guard names the refusal. Bouncing it
 * through further redirects would only hide why nothing works.
 */
export function landingPath(held: AdminRole[]): string {
  return LANDING_CANDIDATES.find((path) => permitsPath(held, path)) ?? LANDING_CANDIDATES[0]
}
